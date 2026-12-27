import type { CancellationToken, Disposable, Event } from 'vscode';

export type Problem =
  | 'authorization'
  | 'unavailable'
  | 'limit'
  | 'quota'
  | 'network'
  | 'timeout'
  | 'rate'
  | 'invalid'
  | 'sensitive'
  | 'tokens'
  | 'context';
export class ExplanationError extends Error {
  constructor(readonly problem: Problem) {
    super(problem);
  }
}

export interface Model {
  readonly id: string;
  readonly name: string;
  cached?(): void;
  generate(prompt: string, token: CancellationToken): Promise<string>;
}

export interface AIProvider extends Disposable {
  readonly id: string;
  readonly name: string;
  readonly onDidChange: Event<void>;
  /** Returns a previously authorized model without prompting or accessing the network. */
  current(): Model | undefined;
  forget?(): Promise<void>;
  authorize(token: CancellationToken, remember?: boolean): Promise<Model | undefined>;
}
