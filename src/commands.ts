import * as vscode from 'vscode';
import type { AIProvider } from './ai/provider';
import { Diagnostics, describe } from './diagnostics';
import type { HoverProvider } from './hover/hoverProvider';

export function registerCommands(
  provider: AIProvider,
  getHover: () => HoverProvider,
  log: Diagnostics,
) {
  const update = (enabled: boolean) =>
    vscode.workspace
      .getConfiguration('hoverlearn')
      .update('enabled', enabled, vscode.ConfigurationTarget.Global);
  const progress = <T>(title: string, action: (token: vscode.CancellationToken) => Promise<T>) =>
    vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title, cancellable: true },
      (_, token) => action(token),
    );
  async function authorize() {
    const accepted = await vscode.window.showInformationMessage(
      'Allow HoverLearn to use ' + provider.name + '?',
      {
        modal: true,
        detail:
          'Explanations send the target, filtered nearby code, relevant imports and declarations to the model. Sensitive data detection is imperfect. Remember saves only the model ID for trusted windows in this profile after a short code-free request. VS Code controls consent. Automatic hovers use your quota when enabled.',
      },
      'Authorize & Remember',
      'This Window Only',
    );
    if (!accepted) return;
    const model = await progress('HoverLearn · Connecting to ' + provider.name, (token) =>
      provider.authorize(token, accepted === 'Authorize & Remember'),
    );
    if (model) {
      if (!getHover().service.options.enabled) {
        const answer = await vscode.window.showInformationMessage(
          'HoverLearn · ' +
            model.name +
            ' is ready. Enable automatic hovers in trusted workspaces?',
          'Enable',
          'Selection Only',
        );
        if (answer === 'Enable') await update(true);
      } else void vscode.window.showInformationMessage('HoverLearn · ' + model.name + ' is ready.');
    }
  }
  const handlers: Record<string, () => unknown> = {
    authorize,
    diagnostics: () => log.show(provider),
    forgetAuthorization: async () => {
      await provider.forget?.();
      vscode.window.setStatusBarMessage(
        'HoverLearn disconnected. Saved model cleared. VS Code permissions are unchanged.',
        4000,
      );
    },
    enable: async () => {
      if (!provider.current()) return authorize();
      await update(true);
    },
    disable: async () => {
      getHover().clearSelection();
      getHover().service.clear();
      await update(false);
    },
    clearCache: () => {
      getHover().clearSelection();
      getHover().service.clear();
      vscode.window.setStatusBarMessage('HoverLearn cache cleared', 2500);
    },
    customizeKeyboardShortcuts: () =>
      vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', 'HoverLearn'),
    openSettings: () =>
      vscode.commands.executeCommand(
        'workbench.action.openSettings',
        '@ext:shivamrawat.hoverlearn',
      ),
    explainSelection: async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showInformationMessage('Open a JavaScript or TypeScript editor first.');
        return;
      }
      const selection = editor.selection;
      const version = editor.document.version;
      const hover = getHover();
      const current = () =>
        editor === vscode.window.activeTextEditor &&
        editor.selection.isEqual(selection) &&
        editor.document.version === version &&
        getHover() === hover;
      while (current()) {
        try {
          await progress('HoverLearn · Explaining selection', (token) =>
            hover.explainSelection(editor, token),
          );
          return;
        } catch (error) {
          if (error instanceof vscode.CancellationError || !current()) return;
          log.report(error);
          const action = await vscode.window.showWarningMessage(
            'HoverLearn · ' + describe(error),
            'Retry',
          );
          if (action !== 'Retry') return;
        }
      }
    },
  };
  return vscode.Disposable.from(
    ...Object.entries(handlers).map(([name, run]) =>
      vscode.commands.registerCommand('hoverlearn.' + name, async () => {
        try {
          return await run();
        } catch (error) {
          log.report(error, true);
        }
      }),
    ),
  );
}
