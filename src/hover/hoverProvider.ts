import * as vscode from 'vscode';
import type { Diagnostics } from '../diagnostics';
import { ExplanationService } from './explanationService';
import { formatExplanation } from './markdownFormatter';

interface Selected {
  doc: vscode.TextDocument;
  version: number;
  range: vscode.Selection;
  text: string;
}
export class HoverProvider implements vscode.HoverProvider {
  private selected?: Selected;
  private expiry?: NodeJS.Timeout;
  private readonly change: vscode.Disposable;
  constructor(
    readonly service: ExplanationService,
    private readonly log: Pick<Diagnostics, 'report' | 'timing'>,
  ) {
    this.change = service.provider.onDidChange(() => this.clearSelection());
  }
  clearSelection() {
    clearTimeout(this.expiry);
    this.selected = undefined;
  }
  dispose() {
    this.change.dispose();
    this.clearSelection();
    this.service.dispose();
  }
  async provideHover(
    doc: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ) {
    if (token.isCancellationRequested) return;
    const selection = this.selected;
    if (
      selection &&
      selection.doc === doc &&
      selection.version === doc.version &&
      selection.range.contains(position) &&
      vscode.window.activeTextEditor?.document === doc &&
      vscode.window.activeTextEditor.selection.isEqual(selection.range)
    ) {
      return new vscode.Hover(formatExplanation(selection.text), selection.range);
    }
    if (
      !this.service.options.enabled ||
      !vscode.window.visibleTextEditors.some((editor) => editor.document === doc)
    )
      return;
    const range = doc.getWordRangeAtPosition(
      position,
      /[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*/gu,
    );
    if (!range || !position.isBefore(range.end)) return;
    const start = performance.now();
    try {
      const text = await this.service.explain(doc, range, false, token);
      if (text && !token.isCancellationRequested) {
        this.log.timing(performance.now() - start);
        return new vscode.Hover(formatExplanation(text), range);
      }
    } catch (error) {
      this.log.report(error);
    }
  }
  async explainSelection(editor: vscode.TextEditor, token: vscode.CancellationToken) {
    const doc = editor.document;
    const range = editor.selection;
    const version = doc.version;
    const text = await this.service.explain(doc, range, true, token);
    if (
      token.isCancellationRequested ||
      vscode.window.activeTextEditor !== editor ||
      !editor.selection.isEqual(range) ||
      doc.version !== version
    )
      return;
    if (!text) {
      void vscode.window.showInformationMessage(
        'HoverLearn could not safely extract that selection. Try a smaller, complete JS or TS expression.',
      );
      return;
    }
    // The action can resolve before the editor dispatches provideHover.
    this.clearSelection();
    const selected = { doc, version, range, text };
    this.selected = selected;
    this.expiry = setTimeout(() => this.clearSelection(), 3000);
    await vscode.commands.executeCommand('editor.action.showHover');
  }
}
