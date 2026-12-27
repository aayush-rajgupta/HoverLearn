import type { Usage } from '../usage';
import * as vscode from 'vscode';
import { AIProvider, ExplanationError, Model } from './provider';

type Chat = Pick<
  vscode.LanguageModelChat,
  'id' | 'name' | 'version' | 'sendRequest' | 'maxInputTokens' | 'countTokens'
>;

export interface CopilotAccess {
  saved(): string | undefined;
  save(id: string | undefined): Thenable<void>;
  discover(id?: string): Thenable<readonly Chat[]>;
  granted(chat: Chat): boolean | undefined;
  preference(): string;
  pick?(models: readonly Chat[], token: vscode.CancellationToken): Thenable<Chat | undefined>;
}
export function copilotAccess(context: vscode.ExtensionContext): CopilotAccess {
  return {
    saved: () => context.globalState.get<string>('copilot.rememberedModel'),
    save: (id) => context.globalState.update('copilot.rememberedModel', id),
    discover: (id) => vscode.lm.selectChatModels({ vendor: 'copilot', id }),
    pick: async (models, token) => {
      const choice = await vscode.window.showQuickPick(
        models.map((chat) => ({ label: chat.name, description: chat.id, chat })),
        {
          title: 'HoverLearn · GitHub Copilot',
          placeHolder:
            'Choose a model for the authorization request and explanations. Check usage costs first.',
        },
        token,
      );
      return choice?.chat;
    },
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

async function complete(
  chat: Chat,
  prompt: string,
  token: vscode.CancellationToken,
  usage?: Usage,
) {
  const message = vscode.LanguageModelChatMessage.User(prompt);
  if (
    Buffer.byteLength(prompt) + 128 > chat.maxInputTokens &&
    (await chat.countTokens(message, token)) + 64 > chat.maxInputTokens
  )
    throw new ExplanationError('tokens');
  if (token.isCancellationRequested) throw new vscode.CancellationError();
  const finish = usage?.begin('copilot', chat.name, prompt);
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
  finish?.(output);
  if (!output.trim()) throw new ExplanationError('invalid');
  return output.trim();
}

export class CopilotProvider implements AIProvider {
  readonly id = 'copilot';
  readonly name = 'Copilot';
  private readonly changes = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changes.event;
  private chat?: Chat;
  private generation = 0;
  private interactive = false;
  private persistent = false;
  constructor(
    private readonly access: CopilotAccess,
    private readonly usage?: Usage,
  ) {}
  // Reacquire the exact model only after explicit opt-in. Never send a startup probe.
  async restore() {
    if (this.interactive || this.chat) return;
    const id = this.access.saved();
    const preferred = this.access.preference();
    if (!id || (preferred && preferred !== id)) return;
    const generation = ++this.generation;
    try {
      const models = await this.access.discover(id);
      if (generation !== this.generation || this.access.saved() !== id) return;
      const chat = models.find((item) => item.id === id);
      if (!chat) return;
      const permission = this.access.granted(chat);
      if (permission === false) {
        await this.forget();
        return;
      }
      if (permission !== true) return;
      this.persistent = true;
      this.chat = chat;
      this.changes.fire();
    } catch {
      // A provider may still be loading. The next model/access change will retry.
    }
  }

  async forget() {
    this.invalidate();
    await this.access.save(undefined);
  }

  async accessChanged() {
    if (this.interactive) return;
    if (this.chat && this.access.granted(this.chat) === false) {
      await this.forget();
      return;
    }
    if (this.chat && !this.current()) this.invalidate();
    await this.restore();
  }

  invalidate() {
    this.generation++;
    this.persistent = false;
    this.chat = undefined;
    this.changes.fire();
  }
  current(): Model | undefined {
    const chat = this.chat;
    if (
      !chat ||
      (this.persistent && this.access.saved() !== chat.id) ||
      this.access.granted(chat) !== true
    )
      return;
    return {
      id: JSON.stringify([chat.id, chat.version]),
      name: chat.name,
      cached: () => this.usage?.cache('copilot', chat.name),
      generate: async (prompt, token) => {
        if (this.chat !== chat || !this.current()) throw new ExplanationError('authorization');
        try {
          return await complete(chat, prompt, token, this.usage);
        } catch (err) {
          if (
            err instanceof vscode.LanguageModelError &&
            ['NoPermissions', 'NotFound'].includes(err.code) &&
            this.chat === chat
          ) {
            if (err.code === 'NoPermissions') await this.forget();
            else this.invalidate();
          }
          translate(err);
        }
      },
    };
  }

  async authorize(token: vscode.CancellationToken, remember = false, forcePicker = false) {
    if (token.isCancellationRequested || this.interactive) return;
    this.interactive = true;
    const generation = ++this.generation;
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
      return await Promise.race([
        this.connect(pending.token, remember, generation, forcePicker),
        stop,
      ]);
    } finally {
      this.interactive = false;
      clearTimeout(timer);
      listener?.dispose();
      pending.dispose();
    }
  }
  private async connect(
    token: vscode.CancellationToken,
    remember: boolean,
    generation: number,
    forcePicker: boolean,
  ) {
    try {
      const models = await this.access.discover();
      const preferred = forcePicker ? undefined : this.access.preference();
      if (token.isCancellationRequested || generation !== this.generation) return;
      if (!models.length) throw new ExplanationError('unavailable');
      const choose = forcePicker || (!preferred && (models.length > 1 || !!this.access.pick));
      const chat = preferred
        ? models.find((m) => m.id === preferred)
        : choose
          ? await this.access.pick?.(models, token)
          : models[0];
      if (choose && !chat) return;
      if (!chat) throw new ExplanationError('unavailable');
      if (token.isCancellationRequested || generation !== this.generation) return;
      // Confirm via an explicit user action even on hosts whose permission precheck always returns true.
      await complete(
        chat,
        'Respond with OK to confirm access for HoverLearn. No code is attached.',
        token,
        this.usage,
      );
      if (token.isCancellationRequested || generation !== this.generation) return;
      if (this.access.granted(chat) !== true) throw new ExplanationError('authorization');
      await this.access.save(remember ? chat.id : undefined);
      if (token.isCancellationRequested || generation !== this.generation) return;
      this.persistent = remember;
      this.chat = chat;
      this.changes.fire();
      return this.current();
    } catch (error) {
      if (error instanceof vscode.LanguageModelError && error.code === 'NoPermissions')
        await this.forget();
      translate(error);
    }
  }
  dispose() {
    this.generation++;
    this.chat = undefined;
    this.changes.dispose();
  }
}
