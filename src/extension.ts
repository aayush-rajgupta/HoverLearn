import * as vscode from 'vscode';
import { hoverProvider } from './hover/hoverProvider';
export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.languages.registerHoverProvider(
      ['javascript', 'typescript', 'javascriptreact', 'typescriptreact'],
      hoverProvider,
    ),
  );
}
