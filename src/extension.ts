import { localUsage } from './usage';
import { HttpClient } from './ai/http';
import { registerWalkthroughs } from './hover/walkthrough';
import * as vscode from 'vscode';
import { CopilotProvider, copilotAccess } from './ai/copilot';
import { ProviderHub } from './ai/providers';
import { configuration, languages } from './configuration';
import { registerCommands } from './commands';
import { Diagnostics } from './diagnostics';
import { ExplanationService } from './hover/explanationService';
import { HoverProvider } from './hover/hoverProvider';

export function activate(context: vscode.ExtensionContext) {
  const usage = localUsage(context);
  const provider = new ProviderHub(
    context,
    new CopilotProvider(copilotAccess(context), usage),
    new HttpClient(undefined, undefined, usage),
  );
  const log = new Diagnostics(context.extension);
  const status = vscode.languages.createLanguageStatusItem('hoverlearn.state', languages);
  status.name = 'HoverLearn';
  let active: vscode.Disposable | undefined;
  let hover: HoverProvider;
  function refreshStatus() {
    const model = provider.current();
    const enabled = hover.service.options.enabled;
    status.text = !enabled
      ? 'HoverLearn · Automatic hovers off'
      : model
        ? 'HoverLearn · ' + model.name
        : 'HoverLearn · Authorization required';
    status.command = model
      ? { command: 'hoverlearn.openSettings', title: 'Open Settings' }
      : { command: 'hoverlearn.setup', title: 'Get Started' };
  }
  function configure() {
    active?.dispose();
    const options = configuration();
    const service = new ExplanationService(provider, options, log);
    hover = new HoverProvider(service, log);
    active = vscode.Disposable.from(
      hover,
      vscode.languages.registerHoverProvider(options.languages, hover),
    );
    refreshStatus();
  }
  configure();
  void provider.restore().catch((error) => log.report(error));
  context.subscriptions.push(
    registerWalkthroughs(),
    log,
    provider,
    status,
    { dispose: () => active?.dispose() },
    registerCommands(provider, () => hover, log),
    provider.onDidChange(refreshStatus),
    context.languageModelAccessInformation.onDidChange(() => {
      void provider.accessChanged().catch((error) => log.report(error));
    }),
    vscode.lm.onDidChangeChatModels(() => {
      if (provider.id === 'copilot') void provider.restore().catch((error) => log.report(error));
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('hoverlearn')) return;
      if (provider.id === 'copilot' && event.affectsConfiguration('hoverlearn.preferredModel'))
        provider.invalidate();
      configure();
    }),
  );
}
