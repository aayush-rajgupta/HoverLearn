import * as assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import * as vscode from 'vscode';
import { configuration } from '../configuration';
import { ExplanationService } from '../hover/explanationService';

suite('Synthetic performance', () => {
  test('warm hover and selection reuse validated responses and oversized files spend no requests', async () => {
    const token = new vscode.CancellationTokenSource();
    const events = new vscode.EventEmitter<void>();
    const origins: string[] = [];
    let calls = 0;
    const service = new ExplanationService(
      {
        id: 'synthetic',
        name: 'Synthetic',
        onDidChange: events.event,
        dispose() {},
        authorize: async () => undefined,
        current: () => ({
          id: 'benchmark',
          name: 'Benchmark',
          generate: async () => {
            calls++;
            await sleep(25);
            return JSON.stringify({
              explanation: 'Doubles the number.',
              flow: 'Multiply and return.',
              syntax: 'The star multiplies.',
              inputs: 'One number in, one number out.',
              effects: 'No external writes.',
            });
          },
        }),
      },
      { ...configuration(), enabled: true, hoverDelay: 80 },
      {
        response: (sample) => {
          origins.push(sample.source);
          console.log('Synthetic service sample', JSON.stringify(sample));
        },
      },
    );
    try {
      const open = (content: string) =>
        vscode.workspace.openTextDocument({ language: 'javascript', content });
      const content = 'function double(x) {\n  return x * 2;\n}';
      const doc = await open(content);
      const hover = new vscode.Range(0, 9, 0, 15);
      const selection = new vscode.Range(doc.positionAt(0), doc.positionAt(content.length));
      for (let i = 0; i < 2; i++) assert.ok(await service.explain(doc, hover, false, token.token));
      for (let i = 0; i < 2; i++)
        assert.ok(await service.explain(doc, selection, true, token.token));
      assert.equal(calls, 2);
      assert.deepEqual(
        origins.map((o) => o === 'cache'),
        [false, true, false, true],
      );
      const large = await open(content + '\n' + 'var value = input;\n'.repeat(11000));
      assert.ok(await service.explain(large, hover, false, token.token));
      const afterLarge = calls;
      for (const text of ['\n'.repeat(12000), ' '.repeat(256 * 1024)]) {
        const oversized = await open(content + text);
        assert.equal(await service.explain(oversized, hover, false, token.token), undefined);
        await assert.rejects(service.explain(oversized, selection, true, token.token), {
          problem: 'document',
        });
      }
      assert.equal(calls, afterLarge);
    } finally {
      service.dispose();
      events.dispose();
      token.dispose();
    }
  });
});
