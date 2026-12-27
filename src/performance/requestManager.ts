import { createHash } from 'node:crypto';
import * as vscode from 'vscode';
import { ExplanationError, Model } from '../ai/provider';
import type { Options } from '../configuration';
import { LruCache } from './lruCache';

interface Generation {
  aiMs?: number;
  validate?: (raw: string) => string;
}
interface Flight {
  generation: Generation;
  source: vscode.CancellationTokenSource;
  consumers: number;
  task: Promise<string>;
}
function delay(ms: number, token: vscode.CancellationToken) {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      listener.dispose();
      resolve();
    }, ms);
    const listener = token.onCancellationRequested(() => {
      clearTimeout(timer);
      listener.dispose();
      reject(new vscode.CancellationError());
    });
  });
}

// Settle even if a provider ignores cancellation or never resolves its stream.
async function bounded(
  model: Model,
  prompt: string,
  source: vscode.CancellationTokenSource,
  timeout: number,
) {
  const { token } = source;
  let timer: NodeJS.Timeout | undefined;
  let listener: vscode.Disposable | undefined;
  try {
    const stop = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new ExplanationError('timeout'));
        source.cancel();
      }, timeout);
      listener = token.onCancellationRequested(() => reject(new vscode.CancellationError()));
    });
    return await Promise.race([stop, model.generate(prompt, token)]);
  } finally {
    clearTimeout(timer);
    listener?.dispose();
  }
}

export class RequestManager {
  private readonly cache: LruCache;
  private readonly pending = new Map<string, Flight>();
  private sent: number[] = [];
  private retryAt = 0;
  constructor(private readonly options: Options) {
    this.cache = new LruCache(options.cacheSize, options.cacheExpiration * 60000);
  }
  private async run(
    key: string,
    model: Model,
    prompt: string,
    wait: number,
    source: vscode.CancellationTokenSource,
    generation: Generation,
  ) {
    try {
      await delay(wait, source.token);
      if (source.token.isCancellationRequested) throw new vscode.CancellationError();
      const now = Date.now();
      this.sent = this.sent.filter((t) => now - t < 60000);
      if (now < this.retryAt || this.sent.length >= this.options.rateLimit)
        throw new ExplanationError('rate');
      this.sent.push(now);
      const started = performance.now();
      let raw: string;
      try {
        raw = await bounded(model, prompt, source, this.options.requestTimeout);
      } finally {
        generation.aiMs = performance.now() - started;
      }
      const value = generation.validate ? generation.validate(raw) : raw;
      if (source.token.isCancellationRequested) throw new vscode.CancellationError();
      if (!value.trim() || value.length > 2000) throw new ExplanationError('invalid');
      this.cache.set(key, value);
      return value;
    } catch (error) {
      if (error instanceof ExplanationError) {
        if (error.problem === 'quota') this.retryAt = Date.now() + 60000;
        if (error.problem === 'network' || error.problem === 'timeout')
          this.retryAt = Date.now() + 5000;
      }
      throw error;
    } finally {
      if (this.pending.get(key)?.source === source) this.pending.delete(key);
      source.cancel();
      source.dispose();
    }
  }
  async request(
    providerId: string,
    model: Model,
    prompt: string,
    token: vscode.CancellationToken,
    wait: number,
    options?: {
      validate?: (raw: string) => string;
      /** Included only in the local digest, never forwarded to the model. */
      selectionText?: string;
      onMiss?: () => void;
      onResult?: (source: 'cache' | 'live AI', aiMs?: number) => void;
    },
  ) {
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    const key = createHash('sha256')
      .update(JSON.stringify([providerId, model.id, prompt, options?.selectionText]))
      .digest('hex');
    const hit = this.cache.get(key);
    if (hit !== undefined) {
      options?.onResult?.('cache');
      return hit;
    }
    options?.onMiss?.();
    let flight = this.pending.get(key);
    if (!flight) {
      const source = new vscode.CancellationTokenSource();
      // Explicit retries can wait under cancellable progress. Never queue pointer hovers.
      if (options?.selectionText !== undefined) {
        const capacityAt = this.sent.length >= this.options.rateLimit ? this.sent[0]! + 60000 : 0;
        const resumeAt = Math.max(this.retryAt, capacityAt);
        wait = Math.max(wait, resumeAt - Date.now() + 1);
      }
      const generation: Generation = { validate: options?.validate };
      flight = {
        source,
        generation,
        consumers: 0,
        task: this.run(key, model, prompt, wait, source, generation),
      };
      this.pending.set(key, flight);
    }
    const shared = flight;
    shared.consumers++;
    try {
      return await new Promise<string>((resolve, reject) => {
        const subscription = token.onCancellationRequested(() => {
          subscription.dispose();
          if (--shared.consumers === 0 && this.pending.get(key) === shared) {
            this.pending.delete(key);
            shared.source.cancel();
          }
          reject(new vscode.CancellationError());
        });
        shared.task.then(
          (value) => {
            subscription.dispose();
            resolve(value);
          },
          (err) => {
            subscription.dispose();
            reject(err);
          },
        );
      });
    } finally {
      options?.onResult?.('live AI', shared.generation.aiMs);
    }
  }
  clear() {
    this.cache.clear();
    for (const flight of this.pending.values()) flight.source.cancel();
    this.pending.clear();
  }
  dispose() {
    this.clear();
  }
}
