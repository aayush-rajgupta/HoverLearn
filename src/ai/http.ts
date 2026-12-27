import type { Usage } from '../usage';
import * as vscode from 'vscode';
import { sensitive } from '../security/privacyGuard';
import { ExplanationError } from './provider';

export const names = {
  ollama: 'Ollama',
  gemini: 'Google Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  openai: 'OpenAI',
  custom: 'Custom OpenAI-compatible endpoint',
};
const bases = {
  ollama: 'http://127.0.0.1:11434/api',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
};
export type Kind = keyof typeof names;
export interface Server {
  kind: Kind;
  url?: string;
  key?: string;
}
export interface Connection extends Server {
  model: string;
}

export function endpoint(server: Server) {
  if (!Object.hasOwn(names, server.kind)) throw new ExplanationError('unavailable');
  if (server.kind !== 'custom') return bases[server.kind];
  const raw = server.url ?? '';
  if (
    !/^https?:\/\/[^\s?#@\\]+$/i.test(raw) ||
    !URL.canParse(raw) ||
    sensitive(raw) ||
    (server.key && raw.includes(server.key))
  )
    throw new ExplanationError('unavailable');
  const url = new URL(raw);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    throw new ExplanationError('unavailable');
  return url.href.replace(/\/+$/, '');
}

export function validModel(server: Server, id: unknown): id is string {
  return (
    typeof id === 'string' &&
    /^[\w][\w./:+-]{0,149}$/.test(id) &&
    !sensitive(id) &&
    !(server.key && id.includes(server.key)) &&
    !(server.kind === 'ollama' && /cloud/i.test(id)) &&
    !(server.kind === 'openrouter' && /^openrouter\//i.test(id))
  );
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || !value || Array.isArray(value))
    throw new ExplanationError('invalid');
  return value as Record<string, unknown>;
}

async function read(response: Response, limit: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new ExplanationError('invalid');
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) throw new ExplanationError('invalid');
    chunks.push(value);
  }
  try {
    return record(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    throw new ExplanationError('invalid');
  }
}

export class HttpClient {
  constructor(
    private readonly send: typeof fetch = fetch,
    private readonly timeout = 60000,
    readonly usage?: Usage,
  ) {}

  async discover(server: Server, token: vscode.CancellationToken) {
    const result = await this.request(server, token);
    const local = server.kind === 'ollama';
    const entries = local ? result.models : result.data;
    if (!Array.isArray(entries)) throw new ExplanationError('invalid');
    const models = new Set<string>();
    for (const entry of entries) {
      const item = record(entry);
      if (local && (item.remote_host || item.remote_model)) continue;
      let id = local ? item.name : item.id;
      if (server.kind === 'gemini' && typeof id === 'string') id = id.replace(/^models\//, '');
      if (validModel(server, id)) models.add(id);
    }
    return [...models].sort();
  }

  async generate(config: Connection, prompt: string, token: vscode.CancellationToken) {
    if (config.key && prompt.includes(config.key)) throw new ExplanationError('sensitive');
    if (!validModel(config, config.model)) throw new ExplanationError('unavailable');
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    endpoint(config);
    if (!config.key && config.kind !== 'custom' && config.kind !== 'ollama')
      throw new ExplanationError('authorization');
    const finish = this.usage?.begin(config.kind, config.model, prompt);
    const result = await this.request(config, token, {
      model: config.model,
      messages: [{ role: 'user', content: prompt }],
      stream: false,
      ...(config.kind === 'ollama'
        ? { keep_alive: 0, options: { num_predict: 1024 } }
        : config.kind === 'openai'
          ? { max_completion_tokens: 1024 }
          : { max_tokens: 1024 }),
      ...(config.kind === 'openrouter' ? { provider: { allow_fallbacks: false } } : {}),
    });
    const message =
      config.kind === 'ollama'
        ? result.message
        : record(Array.isArray(result.choices) && result.choices[0]).message;
    const text = record(message).content;
    const stats =
      result.usage && typeof result.usage === 'object'
        ? (result.usage as Record<string, unknown>)
        : {};
    finish?.(
      typeof text === 'string' ? text : '',
      stats.prompt_tokens ?? stats.input_tokens ?? result.prompt_eval_count,
      stats.completion_tokens ?? stats.output_tokens ?? result.eval_count,
      stats.cost,
    );
    if (
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 2000 ||
      (config.key && text.includes(config.key))
    )
      throw new ExplanationError('invalid');
    return text.trim();
  }

  private async request(server: Server, token: vscode.CancellationToken, body?: object) {
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    const local = server.kind === 'ollama';
    const url =
      endpoint(server) +
      (local ? (body ? '/chat' : '/tags') : body ? '/chat/completions' : '/models');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (!local && server.key) headers.Authorization = 'Bearer ' + server.key;
    else if (!local && server.kind !== 'custom') throw new ExplanationError('authorization');
    const controller = new AbortController();
    const cancel = token.onCancellationRequested(() => controller.abort());
    const timer = setTimeout(
      () => controller.abort(),
      body ? this.timeout : Math.min(this.timeout, 30000),
    );
    try {
      const response = await this.send(url, {
        headers,
        signal: controller.signal,
        redirect: 'error',
        credentials: 'omit',
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
      });
      const status = response.status;
      if (status === 401 || status === 403) throw new ExplanationError('authorization');
      if (status === 402 || status === 429) throw new ExplanationError('quota');
      if (status === 404 || status === 400 || status === 422)
        throw new ExplanationError('unavailable');
      if (!response.ok) throw new ExplanationError('network');
      const result = await read(response, body ? 128 * 1024 : 8 * 1024 * 1024);
      if (controller.signal.aborted || token.isCancellationRequested)
        throw new vscode.CancellationError();
      return result;
    } catch (error) {
      if (token.isCancellationRequested) throw new vscode.CancellationError();
      if (controller.signal.aborted) throw new ExplanationError('timeout');
      if (error instanceof ExplanationError) throw error;
      throw new ExplanationError('network');
    } finally {
      clearTimeout(timer);
      cancel.dispose();
      controller.abort();
    }
  }
}
