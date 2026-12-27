import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import type { CancellationToken, TextDocument } from 'vscode';
import { ContextFailure } from './context';
import type { ContextProblem, CodeContext, ParseRequest, ParseResponse, Target } from './context';

export class ContextExtractor {
  private worker?: Worker;
  private idle?: NodeJS.Timeout;
  private last?: { doc: TextDocument; version: number };
  private recent?: { key: string; context: CodeContext };
  private seq = 0;
  private revision = 0;
  private readonly pending = new Map<
    number,
    (value?: CodeContext, problem?: ContextProblem) => void
  >();

  async extract(
    doc: TextDocument,
    target: Target,
    token: CancellationToken,
  ): Promise<CodeContext | undefined> {
    if (token.isCancellationRequested) return;
    if (
      doc.lineCount > 12000 ||
      doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end) > 256 * 1024
    ) {
      if (target.selection) throw new ContextFailure('document');
      return;
    }
    if (!this.worker) {
      const worker = new Worker(join(__dirname, 'worker.js'));
      this.worker = worker;
      worker.on('message', ({ id, context, problem }: ParseResponse) =>
        this.pending.get(id)?.(context, problem),
      );
      const stop = () => {
        if (worker === this.worker) this.dispose('worker');
      };
      worker.on('error', stop);
      worker.on('exit', stop);
    }
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.dispose('worker'), 60000);
    const worker = this.worker;
    const changed = this.last?.doc !== doc || this.last.version !== doc.version;
    if (changed) {
      this.last = { doc, version: doc.version };
      this.revision++;
    }
    const revision = this.revision;
    const key = JSON.stringify([revision, doc.languageId, target]);
    if (this.recent?.key === key) return this.recent.context;
    const id = ++this.seq;
    const request: ParseRequest = {
      id,
      revision: this.revision,
      source: changed ? doc.getText() : undefined,
      language: doc.languageId,
      target,
    };
    return new Promise((resolve, reject) => {
      const cancel = token.onCancellationRequested(() => finish());
      const timeout = setTimeout(() => this.dispose('worker'), 3000);
      const finish = (value?: CodeContext, problem?: ContextProblem) => {
        clearTimeout(timeout);
        cancel.dispose();
        this.pending.delete(id);
        if (value && this.revision === revision && this.worker === worker)
          this.recent = { key, context: value };
        if (problem && target.selection && !token.isCancellationRequested)
          reject(new ContextFailure(problem));
        else resolve(value);
      };
      this.pending.set(id, finish);
      try {
        worker.postMessage(request);
      } catch {
        this.dispose('worker');
      }
    });
  }
  dispose(problem?: ContextProblem) {
    clearTimeout(this.idle);
    this.last = undefined;
    this.recent = undefined;
    const worker = this.worker;
    this.worker = undefined;
    if (worker) void worker.terminate();
    for (const finish of this.pending.values()) finish(undefined, problem);
  }
}
