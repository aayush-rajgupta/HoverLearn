import { parentPort } from 'node:worker_threads';
import { indexSource } from './extract';
import type { ParseRequest, ParseResponse } from './context';

let revision = -1;
let extract: ReturnType<typeof indexSource> | undefined;
parentPort?.on('message', (request: ParseRequest) => {
  const response: ParseResponse = { id: request.id };
  try {
    if (request.source !== undefined) {
      revision = request.revision;
      extract = undefined;
      extract = indexSource(request.source, request.language);
    }
    if (request.revision === revision)
      response.context = extract?.(request.target, (problem) => {
        response.problem = problem;
      });
    if (!response.context && !response.problem) response.problem = 'worker';
  } catch {
    response.problem = 'worker';
  }
  parentPort?.postMessage(response);
});
