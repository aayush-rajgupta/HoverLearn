import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import type { Explanation } from '../ai/response';

export function formatWalkthrough(answer: Explanation, provider: string) {
  const parts = answer.sections!;
  const sections = [
    ['Purpose', answer.explanation],
    ['Execution flow', parts.flow],
    ['Important syntax', parts.syntax],
    ['Inputs and outputs', parts.inputs],
    ['Side effects', parts.effects],
  ];
  const prose = sections
    .filter(([, body]) => body)
    .map(
      ([title, body]) =>
        title +
        '\n' +
        body!
          .replaceAll('`', '')
          .replace(/(.{1,78})(?:\s+|$)/g, '$1\n')
          .trim(),
    );
  if (answer.example) prose.push('Example\n' + answer.example);
  return [...prose, 'HoverLearn · ' + provider].join('\n\n');
}

// Read-only plain text. Keep the content only until VS Code opens the document.
// Shared on globalThis so copies of this module (for example, Windows path
// casing differences in installed-extension tests) can find pending content.
const pendingKey = Symbol.for('hoverlearn.pendingWalkthroughs');
function pending() {
  const host = globalThis as typeof globalThis & {
    [key: symbol]: Map<string, string> | undefined;
  };
  return (host[pendingKey] ??= new Map());
}
export function registerWalkthroughs() {
  return vscode.workspace.registerTextDocumentContentProvider('hoverlearn', {
    provideTextDocumentContent(uri) {
      return pending().get(uri.toString());
    },
  });
}
export async function showWalkthrough(text: string, token: vscode.CancellationToken) {
  const uri = vscode.Uri.from({
    scheme: 'hoverlearn',
    path: '/' + randomUUID() + '/Explanation.txt',
  });
  const opening = pending();
  opening.set(uri.toString(), text);
  try {
    const doc = await vscode.workspace.openTextDocument(uri);
    if (!token.isCancellationRequested)
      await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: false,
        preserveFocus: true,
      });
  } finally {
    opening.delete(uri.toString());
  }
}
