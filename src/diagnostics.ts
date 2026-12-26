import * as vscode from 'vscode';
import { ExplanationError, Problem } from './ai/provider';

const messages: Record<Problem, string> = {
  authorization: 'Run HoverLearn: Authorize AI Provider to grant access in this window.',
  unavailable:
    'No matching model is available. Check sign-in, model access and the preferred model ID.',
  quota: 'Model access is blocked or a usage limit was reached. Check your provider or try later.',
  network: 'The provider could not complete the request. Check connectivity and try again.',
  timeout: 'The model took too long to respond.',
  rate: 'Requests are temporarily paused. Try again later.',
  invalid: 'The provider returned an empty or oversized explanation.',
  context: 'The selection exceeds the model context limit. Select less code.',
};
export function describe(error: unknown) {
  return error instanceof ExplanationError
    ? messages[error.problem]
    : 'Request failed. Check HoverLearn settings and model access.';
}
export class Diagnostics {
  private readonly channel = vscode.window.createOutputChannel('HoverLearn', { log: true });
  report(error: unknown, interactive = false) {
    if (error instanceof vscode.CancellationError) return;
    const message = describe(error);
    this.channel.warn(message);
    if (interactive) void vscode.window.showWarningMessage('HoverLearn · ' + message);
  }
  timing(ms: number) {
    this.channel.debug('Explanation ready in ' + Math.round(ms) + ' ms.');
  }
  dispose() {
    this.channel.dispose();
  }
}
