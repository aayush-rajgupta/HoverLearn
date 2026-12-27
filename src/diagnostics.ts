import * as vscode from 'vscode';
import { ExplanationError, Problem } from './ai/provider';

import { homedir } from 'node:os';
import { formatterVersion } from './hover/markdownFormatter';
import type { AIProvider } from './ai/provider';
import { sensitive } from './security/privacyGuard';

export interface ResponseInfo {
  source: 'cache' | 'live AI';
  fallback: boolean;
  latency: number;
  contextMs: number;
  feedbackMs?: number;
  aiMs?: number;
  formatMs: number;
}
function label(name: string) {
  return /^[a-zA-Z0-9 ._()+/-]{1,80}$/.test(name) && !sensitive(name) ? name : '[redacted]';
}

const messages: Record<Problem, string> = {
  authorization: 'Run HoverLearn: Authorize AI Provider to grant access in this window.',
  unavailable:
    'No matching model is available. Check sign-in, model access and the preferred model ID.',
  quota: 'Model access is blocked or a usage limit was reached. Check your provider or try later.',
  network: 'The provider could not complete the request. Check connectivity and try again.',
  timeout: 'The model took too long to respond.',
  rate: 'Requests are temporarily paused. Try again later.',
  invalid: 'The provider returned an invalid explanation. Try again.',
  context:
    'Cannot safely explain this target. Select a smaller complete expression in a supported, trusted file and check the context limit.',
};
export function describe(error: unknown) {
  return error instanceof ExplanationError
    ? messages[error.problem]
    : 'Request failed. Check HoverLearn settings and model access.';
}
export class Diagnostics {
  private readonly channel = vscode.window.createOutputChannel('HoverLearn', { log: true });
  private output?: vscode.OutputChannel;
  private last?: ResponseInfo;
  private errors: string[] = [];
  constructor(private readonly extension: vscode.Extension<unknown>) {}
  response(info: ResponseInfo) {
    this.last = info;
    if (info.fallback) this.report(new ExplanationError('invalid'));
  }
  snapshot(provider: AIProvider) {
    const model = provider.current();
    const last = this.last;
    const path = this.extension.extensionPath.replace(homedir(), '~');
    return [
      'HoverLearn Diagnostics',
      'Running version: ' + this.extension.packageJSON.version,
      'Installed extension path: ' + path,
      'Active formatter: ' + formatterVersion,
      'Provider: ' + label(provider.name),
      'Model: ' + (model ? label(model.name) : 'none'),
      'Authorization: ' + (model ? 'connected (VS Code enforces consent)' : 'not connected'),
      'Last response source: ' + (last?.source ?? 'none'),
      'Structured validation: ' + (!last ? 'not run' : last.fallback ? 'failed' : 'passed'),
      'Fallback rendering: ' + (!last ? 'not run' : last.fallback ? 'yes' : 'no'),
      'Last response latency: ' + (last ? Math.round(last.latency) + ' ms' : 'none'),
      'Cache miss detected: ' +
        (last?.feedbackMs === undefined ? 'none' : last.feedbackMs.toFixed(2) + ' ms'),
      'Context extraction: ' + (last ? last.contextMs.toFixed(3) + ' ms' : 'none'),
      'AI request: ' +
        (last?.source === 'cache'
          ? 'skipped'
          : last?.aiMs === undefined
            ? 'none'
            : last.aiMs.toFixed(3) + ' ms'),
      'Formatting: ' + (last ? last.formatMs.toFixed(3) + ' ms' : 'none'),
      'Recent errors: ' + (this.errors.join(' | ') || 'none'),
    ].join('\n');
  }
  show(provider: AIProvider) {
    this.output ??= vscode.window.createOutputChannel('HoverLearn Diagnostics');
    const text = this.snapshot(provider);
    this.output.replace(text + '\n');
    this.output.show(true);
    return text;
  }
  report(error: unknown, interactive = false) {
    if (error instanceof vscode.CancellationError) return;
    const message = describe(error);
    this.errors = [...this.errors, message].slice(-3);
    this.channel.warn(message);
    if (interactive) void vscode.window.showWarningMessage('HoverLearn · ' + message);
  }
  timing(ms: number) {
    this.channel.debug('Explanation ready in ' + Math.round(ms) + ' ms.');
  }
  dispose() {
    this.output?.dispose();
    this.channel.dispose();
  }
}
