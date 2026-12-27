// Compile first. This probe deliberately keeps VS Code and network activity out of RSS.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
const before = process.memoryUsage.rss();
const started = performance.now();
const worker = new Worker(new URL('../out/context/worker.js', import.meta.url));
try {
  const report = async (label, start) => {
    const elapsed = performance.now() - start;
    const heap = await worker.getHeapStatistics?.();
    console.log(
      label,
      JSON.stringify({
        ms: elapsed,
        rssDeltaBytes: process.memoryUsage.rss() - before,
        workerHeapUsedBytes: heap?.used_heap_size,
      }),
    );
  };
  await once(worker, 'online');
  await report('Worker online', started);
  const small = 'const item = input;\n';
  for (const [index, source] of [
    small,
    small + 'var value = input;\n'.repeat(11000),
    undefined,
  ].entries()) {
    const id = index + 1;
    const start = performance.now();
    const result = once(worker, 'message', { signal: AbortSignal.timeout(5000) });
    worker.postMessage({
      id,
      revision: Math.min(id, 2),
      language: 'javascript',
      source,
      target: {
        start: 6,
        end: 10,
        selection: false,
        maxContextSize: 2000,
        includeComments: false,
        includeKeywords: true,
        includeStringLiterals: false,
      },
    });
    const [response] = await result;
    assert.equal(response.id, id);
    assert.equal(response.context?.symbol, 'item');
    await report(['First parse after online', 'Large parse', 'Same revision lookup'][index], start);
  }
} finally {
  await worker.terminate();
}
