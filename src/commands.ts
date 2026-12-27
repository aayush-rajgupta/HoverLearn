import { ExplanationError } from './ai/provider';
import * as vscode from 'vscode';
import type { ProviderHub } from './ai/providers';
import {
  switchModel,
  configureExternal,
  pickProvider,
  progress,
  setupError,
  testConnection,
} from './ai/setup';
import { names, Kind } from './ai/http';
import { Diagnostics, describe, isRetryable } from './diagnostics';
import type { HoverProvider } from './hover/hoverProvider';

export function registerCommands(
  provider: ProviderHub,
  getHover: () => HoverProvider,
  log: Diagnostics,
) {
  const update = (enabled: boolean) =>
    vscode.workspace
      .getConfiguration('hoverlearn')
      .update('enabled', enabled, vscode.ConfigurationTarget.Global);
  async function authorizeCopilot(forcePicker = false) {
    const accepted = await vscode.window.showInformationMessage(
      forcePicker
        ? 'Choose a Copilot model for HoverLearn?'
        : 'Allow HoverLearn to use GitHub Copilot?',
      {
        modal: true,
        detail:
          'Explanations send the target, filtered nearby code, relevant imports and declarations to the model. Sensitive data detection is imperfect. Remember saves only the model ID for trusted windows in this profile after a short code-free request. VS Code controls consent. Switching removes any saved non-Copilot connection. The probe and explanations can use quota or incur charges. Automatic hovers are ' +
          (getHover().service.options.enabled ? 'ON.' : 'off.'),
      },
      'Authorize & Remember',
      'This Window Only',
    );
    if (!accepted) return;
    return progress('HoverLearn · Connecting to GitHub Copilot', (token) =>
      provider.authorize(token, accepted === 'Authorize & Remember', forcePicker),
    );
  }
  let configuring = false;
  async function configure(pick: boolean) {
    const id = pick ? await pickProvider() : (provider.id as Kind | 'copilot');
    if (!id) return;
    try {
      const model =
        id === 'copilot'
          ? await authorizeCopilot()
          : await configureExternal(provider, id, getHover().service.options.enabled);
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
        } else
          void vscode.window.showInformationMessage('HoverLearn · ' + model.name + ' is ready.');
      }
    } catch (error) {
      if (error instanceof vscode.CancellationError) return;
      log.report(error);
      void vscode.window.showWarningMessage(
        setupError(id === 'copilot' ? 'Copilot' : names[id], error),
      );
    }
  }
  async function exclusive(action: () => Promise<void>) {
    if (configuring) return;
    configuring = true;
    try {
      await action();
    } finally {
      configuring = false;
    }
  }
  const authorize = () => exclusive(() => configure(false));
  const selectProvider = () => exclusive(() => configure(true));
  const handlers: Record<string, () => unknown> = {
    authorize,
    selectProvider,
    selectModel: () =>
      exclusive(async () => {
        try {
          if (provider.id === 'copilot') await authorizeCopilot(true);
          else await switchModel(provider, getHover().service.options.enabled);
        } catch (error) {
          if (!(error instanceof vscode.CancellationError)) log.report(error, true);
        }
      }),
    setup: selectProvider,
    testProvider: () =>
      exclusive(async () => {
        try {
          await testConnection(provider);
        } catch (error) {
          if (error instanceof vscode.CancellationError) return;
          log.report(error);
          void vscode.window.showWarningMessage(setupError(provider.name, error));
        }
      }),
    diagnostics: () => log.show(provider),
    forgetAuthorization: () =>
      exclusive(async () => {
        await provider.forget?.();
        vscode.window.setStatusBarMessage(
          'HoverLearn disconnected. Saved model cleared. VS Code permissions are unchanged.',
          4000,
        );
      }),
    enable: async () => {
      if (!provider.current()) return selectProvider();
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
            ...(isRetryable(error) ? ['Retry'] : []),
            ...(error instanceof ExplanationError && error.problem === 'invalid'
              ? ['Select Model']
              : []),
          );
          if (action === 'Select Model')
            return vscode.commands.executeCommand('hoverlearn.selectModel');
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
