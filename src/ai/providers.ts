import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import { CopilotProvider } from './copilot';
import { Connection, endpoint, HttpClient, Kind, names, validModel } from './http';
import { AIProvider, ExplanationError, Model } from './provider';

interface Preference {
  kind: Kind;
  slot?: string;
}
const preference = 'provider.active';

// Without a preference, preserve existing Copilot installations. A disconnected
// external preference stays disconnected, even when Copilot has an old grant.
export class ProviderHub implements AIProvider {
  private readonly changes = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changes.event;
  private readonly subscriptions: vscode.Disposable;
  private active?: Preference;
  private model?: Model;
  private connection?: Connection;
  private generation = 0;
  constructor(
    private readonly context: Pick<vscode.ExtensionContext, 'globalState' | 'secrets'>,
    private readonly copilot: CopilotProvider,
    readonly client = new HttpClient(),
  ) {
    this.active = context.globalState.get<Preference>(preference);
    this.subscriptions = vscode.Disposable.from(
      copilot.onDidChange(() => {
        if (!this.active) this.changes.fire();
      }),
      context.secrets.onDidChange(({ key }) => {
        if (key === this.active?.slot) void this.checkSecret(key);
      }),
    );
  }
  // Store notifications can arrive after the new session has been attached.
  private async checkSecret(key: string) {
    const generation = this.generation;
    let raw: string | undefined;
    try {
      raw = await this.context.secrets.get(key);
    } catch {
      /* Fail closed on unreadable storage. */
    }
    if (generation === this.generation && (!raw || raw !== JSON.stringify(this.connection)))
      this.invalidate();
  }
  get id() {
    return this.active?.kind ?? 'copilot';
  }
  get name() {
    return this.active ? names[this.active.kind] : this.copilot.name;
  }
  current() {
    if (!this.active)
      return this.context.globalState.get(preference) ? undefined : this.copilot.current();
    return this.context.globalState.get<Preference>(preference)?.slot === this.active.slot
      ? this.model
      : undefined;
  }
  async switchModel(choose: (server: Connection) => Promise<string | undefined>) {
    const current = this.connection;
    if (!current || !this.current()) throw new ExplanationError('authorization');
    const next = await choose(current);
    if (next && next !== current.model && current === this.connection && this.current())
      await this.select({ ...current, model: next });
  }
  async authorize(token: vscode.CancellationToken, remember?: boolean, forcePicker = false) {
    const model = await this.copilot.authorize(token, remember, forcePicker);
    if (model && this.active) await this.replace(undefined, true);
    return model;
  }
  invalidate() {
    this.generation++;
    this.model = undefined;
    this.connection = undefined;
    this.copilot.invalidate();
    if (this.active) this.changes.fire();
  }
  async accessChanged() {
    if (!this.active) await this.copilot.accessChanged();
  }
  private attach(config: Connection, slot: string) {
    const generation = this.generation;
    this.connection = config;
    this.model = {
      id: slot,
      name: config.model,
      cached: () => this.client.usage?.cache(config.kind, config.model),
      generate: async (prompt, token) => {
        if (this.generation !== generation || this.current()?.id !== slot)
          throw new ExplanationError('authorization');
        try {
          return await this.client.generate(config, prompt, token);
        } catch (error) {
          if (
            error instanceof ExplanationError &&
            error.problem === 'authorization' &&
            generation === this.generation
          )
            this.invalidate();
          throw error;
        }
      },
    };
    this.changes.fire();
  }
  async restore() {
    if (!this.active) return this.copilot.restore();
    const { slot, kind } = this.active;
    if (!slot || this.model || !slot.startsWith('hoverlearn.connection.')) return;
    const generation = ++this.generation;
    const raw = await this.context.secrets.get(slot);
    if (!raw || generation !== this.generation) return;
    try {
      const config: Connection = JSON.parse(raw);
      if (config.kind !== kind || !validModel(config, config.model)) return;
      endpoint(config);
      this.attach(config, slot);
    } catch {
      // Never expose a failed SecretStorage parse in logs.
      throw new ExplanationError('authorization');
    }
  }
  async select(config: Connection | undefined) {
    if (config) {
      endpoint(config);
      if (!validModel(config, config.model)) throw new ExplanationError('unavailable');
    }
    const next = config
      ? { kind: config.kind, slot: 'hoverlearn.connection.' + randomUUID() }
      : undefined;
    if (next) await this.context.secrets.store(next.slot, JSON.stringify(config));
    try {
      await this.replace(next);
    } catch (error) {
      if (next && this.active !== next) await this.context.secrets.delete(next.slot);
      throw error;
    }
    if (next && config) this.attach(config, next.slot);
  }
  private async replace(next: Preference | undefined, retainCopilot = false) {
    const old = this.active;
    await this.context.globalState.update(preference, next);
    this.active = next;
    if (retainCopilot) {
      this.generation++;
      this.model = undefined;
      this.connection = undefined;
      this.changes.fire();
    } else this.invalidate();
    if (old?.slot) await this.context.secrets.delete(old.slot);
  }
  async forget() {
    if (!this.active) return this.copilot.forget();
    await this.replace({ kind: this.active.kind });
  }
  dispose() {
    this.generation++;
    this.model = undefined;
    this.connection = undefined;
    this.subscriptions.dispose();
    this.copilot.dispose();
    this.changes.dispose();
  }
}
