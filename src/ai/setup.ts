import * as vscode from 'vscode';
import { describe } from '../diagnostics';
import { endpoint, Kind, names, Server, validModel } from './http';
import { ExplanationError } from './provider';
import { ProviderHub } from './providers';

export const progress = <T>(
  title: string,
  action: (token: vscode.CancellationToken) => Promise<T>,
) =>
  vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title, cancellable: true },
    (_, token) => action(token),
  );

const guides: Record<Kind, string> = {
  ollama: 'Start Ollama and pull a local chat model first. No API key needed.',
  gemini: 'Use a Google AI Studio API key. Check model pricing and free-tier data use.',
  groq: 'Use a Groq Console API key. Free limits vary by model.',
  openrouter: 'Use an OpenRouter key. Requests go to downstream providers. Check model fees.',
  openai: 'Use an OpenAI API key. API billing is separate from ChatGPT.',
  custom: 'Use a trusted OpenAI-compatible chat API base URL, including its version path.',
};

export async function pickProvider() {
  const choices = (Object.keys(names) as Kind[]).map((kind) => ({
    provider: kind,
    label: names[kind],
    detail: guides[kind],
  }));
  const result = await vscode.window.showQuickPick(
    [
      {
        provider: 'copilot' as const,
        label: 'GitHub Copilot',
        detail: 'Use VS Code language models and your GitHub permissions.',
      },
      ...choices,
    ],
    {
      title: 'HoverLearn · Select AI Provider',
      placeHolder: 'Choose where to send code for explanations',
    },
  );
  return result?.provider;
}

async function chooseModel(provider: ProviderHub, server: Server) {
  let models: string[] = [];
  try {
    models = await progress('HoverLearn · Listing ' + names[server.kind] + ' models', (token) =>
      provider.client.discover(server, token),
    );
  } catch (error) {
    if (
      server.kind !== 'custom' ||
      !(error instanceof ExplanationError) ||
      error.problem !== 'unavailable'
    )
      throw error;
  }
  if (!models.length && server.kind === 'ollama') throw new ExplanationError('unavailable');
  const choices = models.map((model) => ({ label: model, model }));
  if (server.kind !== 'ollama') choices.push({ label: 'Enter a model ID…', model: '' });
  const choice = await vscode.window.showQuickPick(choices, {
    title: 'HoverLearn · ' + names[server.kind],
    placeHolder: 'Choose a chat model. Check pricing first. Some models only support other APIs.',
  });
  if (!choice || choice.model) return choice?.model;
  return vscode.window.showInputBox({
    title: 'HoverLearn · Chat model ID',
    validateInput: (id) =>
      validModel(server, id)
        ? undefined
        : 'Enter a specific model ID without spaces or credentials.',
  });
}

export async function switchModel(provider: ProviderHub, automatic: boolean) {
  await provider.switchModel(async (server) => {
    const model = await chooseModel(provider, server);
    if (!model || model === server.model) return;
    const confirm = await vscode.window.showInformationMessage(
      'Use ' + names[server.kind] + ' with ' + model + '?',
      {
        modal: true,
        detail:
          'This replaces the current model. Requests may incur charges. Automatic hovers are ' +
          (automatic ? 'ON.' : 'off.'),
      },
      'Switch Model',
    );
    return confirm ? model : undefined;
  });
}
export async function configureExternal(provider: ProviderHub, kind: Kind, automatic: boolean) {
  const server: Server = { kind };
  const title = 'HoverLearn · ' + names[kind];
  if (kind === 'custom') {
    server.url = await vscode.window.showInputBox({
      title,
      prompt: guides[kind],
      placeHolder: 'https://example.org/v1',
      validateInput: (url) => {
        try {
          endpoint({ kind, url });
        } catch {
          return 'Use HTTPS or loopback HTTP without credentials, query or fragment.';
        }
      },
    });
    if (!server.url) return;
  }
  if (kind !== 'ollama') {
    server.key = await vscode.window.showInputBox({
      title,
      password: true,
      prompt:
        kind === 'custom'
          ? 'Bearer token for ' + endpoint(server) + ' (leave blank for no authentication)'
          : guides[kind],
      validateInput: (key) =>
        (!key && kind === 'custom') || /^[!-~]{1,4096}$/.test(key)
          ? undefined
          : 'Enter an API key without whitespace.',
    });
    if (server.key === undefined) return;
  }
  const list = await vscode.window.showInformationMessage(
    'List models at ' + endpoint(server) + '?',
    {
      modal: true,
      detail: server.key
        ? 'This sends your API key to this server without source code.'
        : 'This contacts the server without sending source code.',
    },
    'List Models',
  );
  if (!list) return;
  const model = await chooseModel(provider, server);
  if (!model) return;
  const message = [
    'Explanations send selected or hovered code and filtered surrounding code to ' +
      endpoint(server) +
      '. Sensitive data detection is imperfect.',
    kind === 'ollama'
      ? 'Loopback refers to the extension host. Trust the daemon and disable Ollama cloud for local-only use.'
      : guides[kind],
    'Requests may incur charges. Automatic hovers are ' + (automatic ? 'ON.' : 'off.'),
    'Saves this connection in VS Code SecretStorage for trusted windows in this profile, replacing the previous non-Copilot connection.',
  ].join(' ');
  const confirm = await vscode.window.showInformationMessage(
    'Use ' + names[kind] + ' with ' + model + '?',
    { modal: true, detail: message },
    'Connect & Remember',
  );
  if (!confirm) return;
  await provider.select({ ...server, model });
  return provider.current();
}

export async function testConnection(provider: ProviderHub) {
  const model = provider.current();
  if (!model) throw new ExplanationError('authorization');
  const confirm = await vscode.window.showInformationMessage(
    'Test ' + provider.name + ' with ' + model.name + '?',
    {
      modal: true,
      detail: 'This sends one short request without code. It may use quota or incur charges.',
    },
    'Test Connection',
  );
  if (!confirm || provider.current()?.id !== model.id) return;
  await progress('HoverLearn · Testing ' + provider.name, async (token) => {
    const source = new vscode.CancellationTokenSource();
    const listener = token.onCancellationRequested(() => source.cancel());
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        model.generate('Reply OK. No code is attached.', source.token),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new ExplanationError('timeout')), 30000);
          source.token.onCancellationRequested(() => reject(new vscode.CancellationError()));
        }),
      ]);
    } finally {
      clearTimeout(timer);
      source.cancel();
      source.dispose();
      listener.dispose();
    }
  });
  if (provider.current()?.id === model.id)
    void vscode.window.showInformationMessage('HoverLearn · ' + provider.name + ' responded.');
}

export function setupError(name: string, error: unknown) {
  const hint =
    name === names.ollama
      ? ' Check that Ollama is running on the extension host and a local chat model is installed.'
      : '';
  return 'HoverLearn · ' + name + ' · ' + describe(error) + hint;
}
