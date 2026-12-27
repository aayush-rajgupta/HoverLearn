import * as assert from 'node:assert/strict';
import { Usage, summary } from '../usage';
import { HttpClient } from '../ai/http';
import * as vscode from 'vscode';

suite('Beta usage', () => {
  const limits = { daily: 2, monthly: 3, warn: 50 };
  function setupUsage() {
    let day = '2026-12-01';
    let saved: ReturnType<Usage['history']> = [];
    const warnings: string[] = [];
    const usage = new Usage(
      () => saved,
      (rows) => {
        saved = structuredClone(rows);
      },
      () => limits,
      (m) => warnings.push(m),
      () => day,
    );
    return { usage, warnings, date: (value: string) => (day = value) };
  }
  test('reserves before dispatch, honors both limits and resets safely', () => {
    const { usage, date, warnings } = setupUsage();
    const send = () => usage.begin('openai', 'gpt-4o-mini', 'sample');
    const finish = send();
    send();
    assert.throws(send, /limit/);
    assert.ok(warnings.length);
    date('2026-12-02');
    send();
    assert.throws(send, /limit/);
    date('2027-01-01');
    send();
    usage.reset();
    finish('late');
    assert.deepEqual(usage.history(), []);
  });
  test('separates estimates, cache savings, unknown prices and private identifiers', () => {
    const { usage } = setupUsage();
    usage.begin('custom', 'private-name', 'private prompt')('private answer');
    usage.cache('custom', 'private-name');
    assert.doesNotMatch(JSON.stringify(usage.history()), /private/);
    const totals = summary(usage.history());
    assert.equal(totals.requests, 1);
    assert.equal(totals.hits, 1);
    assert.equal(totals.estInput, 4);
    assert.equal(totals.estOutput, 4);
    assert.equal(totals.unpriced, 1);
  });
  test('uses reported Ollama counts and router cost without guessing missing prices', async () => {
    const { usage } = setupUsage();
    const source = new vscode.CancellationTokenSource();
    try {
      const client = new HttpClient(
        async (url) =>
          Response.json(
            String(url).includes('11434')
              ? { message: { content: 'ok' }, eval_count: 9, prompt_eval_count: 27 }
              : {
                  choices: [{ message: { content: 'ok' } }],
                  usage: { cost: 0.001, prompt_tokens: -5 },
                },
          ),
        1000,
        usage,
      );
      await client.generate({ kind: 'ollama', model: 'local-small' }, 'demo', source.token);
      await client.generate(
        { kind: 'openrouter', model: 'vendor/example', key: 'secret-value' },
        'demo',
        source.token,
      );
      const totals = summary(usage.history());
      assert.equal(totals.input, 27);
      assert.equal(totals.output, 9);
      assert.equal(totals.estInput, 1);
      assert.equal(totals.cost, 0.001);
      assert.equal(totals.unpriced, 1);
      await assert.rejects(
        client.generate({ kind: 'ollama', model: 'local-small' }, 'demo', source.token),
        /limit/,
      );
      assert.equal(summary(usage.history()).requests, 2);
    } finally {
      source.dispose();
    }
  });
  test('uses provider token counts and exact model rates', async () => {
    const { usage } = setupUsage();
    const client = new HttpClient(
      async () =>
        Response.json({
          choices: [{ message: { content: 'ok' } }],
          usage: { prompt_tokens: 1000, completion_tokens: 100 },
        }),
      1000,
      usage,
    );
    const token = new vscode.CancellationTokenSource();
    try {
      await client.generate(
        { kind: 'openai', model: 'gpt-4o-mini', key: 'private-key' },
        'private sample',
        token.token,
      );
      const totals = summary(usage.history());
      assert.equal(totals.input, 1000);
      assert.equal(totals.output, 100);
      assert.equal(totals.estOutput, 0);
      assert.ok(Math.abs(totals.cost - 0.00021) < 1e-10);
      assert.doesNotMatch(JSON.stringify(usage.history()), /private/);
    } finally {
      token.dispose();
    }
  });
});
