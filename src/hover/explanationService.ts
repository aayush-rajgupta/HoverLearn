import * as vscode from 'vscode';
import type { Options } from '../configuration';
import { AIProvider, ExplanationError } from '../ai/provider';
import { parseResponse, Explanation } from '../ai/response';
import { formatExplanation } from './markdownFormatter';
import { promptFor } from '../ai/prompt';
import { allowedFile } from '../security/privacyGuard';
import { RequestManager } from '../performance/requestManager';
import type { Diagnostics } from '../diagnostics';
import { ContextExtractor } from '../context/contextExtractor';

export class ExplanationService {
  private readonly extractor = new ContextExtractor();
  private readonly requests: RequestManager;
  private readonly change: vscode.Disposable;
  private epoch = 0;

  constructor(
    readonly provider: AIProvider,
    readonly options: Options,
    private readonly diagnostics?: Pick<Diagnostics, 'response'>,
  ) {
    this.requests = new RequestManager(options);
    this.change = provider.onDidChange(() => this.clear());
  }

  async explain(
    doc: vscode.TextDocument,
    range: vscode.Range,
    selection: boolean,
    token: vscode.CancellationToken,
  ) {
    const started = performance.now();
    const options = this.options;
    if (
      !vscode.workspace.isTrusted ||
      (!selection && !options.enabled) ||
      !options.languages.includes(doc.languageId) ||
      !allowedFile(doc.uri.path, doc.uri.scheme) ||
      token.isCancellationRequested ||
      doc.isClosed
    )
      return;
    const model = this.provider.current();
    if (!model) {
      if (selection) throw new ExplanationError('authorization');
      return;
    }
    const epoch = this.epoch;
    const version = doc.version;
    const source = new vscode.CancellationTokenSource();
    const cancel = () => source.cancel();
    const listeners = [
      token.onCancellationRequested(cancel),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document === doc && doc.version !== version) cancel();
      }),
      vscode.workspace.onDidCloseTextDocument((d) => {
        if (d === doc) cancel();
      }),
    ];
    const stale = () =>
      source.token.isCancellationRequested ||
      epoch !== this.epoch ||
      doc.isClosed ||
      doc.version !== version ||
      this.provider.current()?.id !== model.id;
    try {
      const extracting = performance.now();
      const context = await this.extractor.extract(
        doc,
        {
          start: doc.offsetAt(range.start),
          end: doc.offsetAt(range.end),
          selection,
          includeComments: options.includeComments,
          includeKeywords: options.includeKeywords,
          includeStringLiterals: options.includeStringLiterals,
          maxContextSize: options.maxContextSize,
        },
        source.token,
      );
      const contextMs = performance.now() - extracting;
      if (!context || stale()) return;
      const prompt = promptFor(context, options.detailLevel);
      // Parse during the intentional dwell time. Cached answers skip it entirely.
      const wait = selection ? 0 : Math.max(0, options.hoverDelay - (performance.now() - started));
      let cached = false;
      let aiMs: number | undefined;
      let fallback = false;
      let answer: Explanation;
      try {
        const result = await this.requests.request(
          this.provider.id,
          model,
          prompt,
          source.token,
          wait,
          {
            validate: (raw) => JSON.stringify(parseResponse(raw, context)),
            onResult: (origin, duration) => {
              cached = origin === 'cache';
              aiMs = duration;
            },
          },
        );
        answer = JSON.parse(result) as Explanation;
      } catch (error) {
        if (!(error instanceof ExplanationError) || error.problem !== 'invalid') throw error;
        // Never render or cache raw malformed model content.
        fallback = true;
        answer = {
          library: '',
          context: '',
          explanation: 'No validated explanation is available. Try hovering again.',
          example: '',
        };
      }
      if (stale()) return;
      const formatting = performance.now();
      const markdown = formatExplanation(context, answer, this.provider.name);
      this.diagnostics?.response({
        source: cached ? 'cache' : 'live AI',
        contextMs,
        aiMs,
        formatMs: performance.now() - formatting,
        fallback,
        latency: performance.now() - started,
      });
      return markdown;
    } finally {
      listeners.forEach((d) => d.dispose());
      source.dispose();
    }
  }
  clear() {
    this.epoch++;
    this.requests.clear();
    this.extractor.dispose();
  }
  dispose() {
    this.change.dispose();
    this.clear();
  }
}
