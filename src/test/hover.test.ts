import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
suite('Native hover', () => {
  test('adds a preview alongside TypeScript IntelliSense', async () => {
    const doc = await vscode.workspace.openTextDocument({
      language: 'typescript',
      content: 'const email = "hello".trim();',
    });
    await vscode.window.showTextDocument(doc);
    await vscode.extensions.getExtension('shivamrawat.hoverlearn')?.activate();
    const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
      'vscode.executeHoverProvider',
      doc.uri,
      new vscode.Position(0, 24),
    );
    const text = hovers
      .flatMap((h) => h.contents.map((c) => (typeof c === 'string' ? c : c.value)))
      .join(' ');
    assert.match(text, /HoverLearn/);
    assert.match(text, /String.trim|trim\(\): string/);
  });
});
