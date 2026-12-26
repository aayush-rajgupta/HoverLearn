import * as vscode from 'vscode';
export const hoverProvider: vscode.HoverProvider = {
  provideHover(document, position, token) {
    const range = document.getWordRangeAtPosition(position);
    if (!range || token.isCancellationRequested || document.getText(range) !== 'trim') return;
    const text = new vscode.MarkdownString(
      '**HoverLearn · Preview**\n\nThe string method `trim()` removes surrounding whitespace.',
    );
    return new vscode.Hover(text, range);
  },
};
