import * as vscode from 'vscode';
import { AIProvider, ExplanationError, Model } from './provider';

type Chat = Pick<
  vscode.LanguageModelChat,
  'id' | 'name' | 'version' | 'sendRequest' | 'maxInputTokens' | 'countTokens'
>;

export interface CopilotAccess {
  discover(): Thenable<readonly Chat[]>;
  granted(chat: Chat): boolean | undefined;
  preference(): string;
}
export function copilotAccess(context: vscode.ExtensionContext): CopilotAccess {
  return {
    discover: () => vscode.lm.selectChatModels({ vendor: 'copilot' }),
    granted: (chat) =>
      context.languageModelAccessInformation.canSendRequest(chat as vscode.LanguageModelChat),
    preference: () => {
      const value = vscode.workspace
        .getConfiguration('hoverlearn')
        .inspect<string>('preferredModel')?.globalValue;
      return typeof value === 'string' ? value.trim() : '';
    },
  };
}

function translate(error: unknown): never {
  if (error instanceof ExplanationError || error instanceof vscode.CancellationError) throw error;
  if (error instanceof vscode.LanguageModelError) {
    switch (error.code) {
      case vscode.LanguageModelError.NoPermissions.name:
        throw new ExplanationError('authorization');
      case vscode.LanguageModelError.Blocked.name:
        throw new ExplanationError('quota');
      case vscode.LanguageModelError.NotFound.name:
        throw new ExplanationError('unavailable');
    }
  }
  throw new ExplanationError('network');
}

async function complete(chat: Chat, prompt: string, token: vscode.CancellationToken) {
  const message = vscode.LanguageModelChatMessage.User(prompt);
  if (
    Buffer.byteLength(prompt) + 128 > chat.maxInputTokens &&
    (await chat.countTokens(message, token)) + 64 > chat.maxInputTokens
  )
    throw new ExplanationError('context');
  if (token.isCancellationRequested) throw new vscode.CancellationError();
  const response = await chat.sendRequest(
    [message],
    { justification: 'Explain a code fragment in a HoverLearn editor hover.' },
    token,
  );
  let output = '';
  for await (const part of response.text) {
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    output += part;
    if (output.length > 2000) throw new ExplanationError('invalid');
  }
  if (!output.trim()) throw new ExplanationError('invalid');
  return output.trim();
}

export class CopilotProvider implements AIProvider {
  readonly id = 'copilot';
  readonly name = 'GitHub Copilot';
  private readonly changes = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changes.event;
  private chat?: Chat;
  constructor(private readonly access: CopilotAccess) {}
  invalidate() {
    this.chat = undefined;
    this.changes.fire();
  }
  current(): Model | undefined {
    const chat = this.chat;
    if (!chat || this.access.granted(chat) !== true) return;
    return {
      id: JSON.stringify([chat.id, chat.version]),
      name: chat.name,
      generate: async (prompt, token) => {
        if (this.chat !== chat || this.access.granted(chat) !== true)
          throw new ExplanationError('authorization');
        try {
          return await complete(chat, prompt, token);
        } catch (err) {
          if (
            err instanceof vscode.LanguageModelError &&
            ['NoPermissions', 'NotFound'].includes(err.code) &&
            this.chat === chat
          )
            this.invalidate();
          translate(err);
        }
      },
    };
  }

  async authorize(token: vscode.CancellationToken) {
    if (token.isCancellationRequested) return;
    const pending = new vscode.CancellationTokenSource();
    let timer: NodeJS.Timeout | undefined;
    let listener: vscode.Disposable | undefined;
    try {
      const stop = new Promise<undefined>((resolve, reject) => {
        listener = token.onCancellationRequested(() => {
          pending.cancel();
          resolve(undefined);
        });
        timer = setTimeout(() => {
          pending.cancel();
          reject(new ExplanationError('timeout'));
        }, 60000);
      });
      return await Promise.race([this.connect(pending.token), stop]);
    } finally {
      clearTimeout(timer);
      listener?.dispose();
      pending.dispose();
    }
  }
  private async connect(token: vscode.CancellationToken) {
    try {
      const models = await this.access.discover();
      const preferred = this.access.preference();
      const chat = preferred ? models.find((m) => m.id === preferred) : models[0];
      if (!chat) throw new ExplanationError('unavailable');
      if (token.isCancellationRequested) return;
      // Only this explicit command path may trigger the first-request consent dialog.
      if (this.access.granted(chat) !== true)
        await complete(
          chat,
          'Respond with OK to confirm access for HoverLearn. No code is attached.',
          token,
        );
      if (token.isCancellationRequested) return;
      if (this.access.granted(chat) !== true) throw new ExplanationError('authorization');
      this.chat = chat;
      this.changes.fire();
      return this.current();
    } catch (error) {
      translate(error);
    }
  }
  dispose() {
    this.chat = undefined;
    this.changes.dispose();
  }
}
