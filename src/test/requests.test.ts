import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { RequestManager } from '../performance/requestManager';
import { LruCache } from '../performance/lruCache';
import { configuration } from '../configuration';
import { ExplanationError, Model } from '../ai/provider';

suite('Request lifecycle', () => {
  let requests: RequestManager;
  let token: vscode.CancellationTokenSource;
  let model: Model;
  let calls: number;
  setup(() => {
    requests = new RequestManager({ ...configuration(), requestTimeout: 100 });
    token = new vscode.CancellationTokenSource();
    calls = 0;
    model = {
      id: 'm',
      name: 'test',
      generate: async () => {
        calls++;
        return 'example';
      },
    };
  });
  teardown(() => {
    token.dispose();
    requests.dispose();
  });
  const send = (text = 'code', wait = 0) => requests.request('p', model, text, token.token, wait);
  test('LRU evicts the least recent item and expires without extending TTL', () => {
    let now = 0;
    const cache = new LruCache(2, 10, () => now);
    cache.set('x', 'first');
    cache.set('y', 'second');
    now = 5;
    assert.equal(cache.get('x'), 'first');
    cache.set('z', 'third');
    assert.equal(cache.get('y'), undefined);
    now = 10;
    assert.equal(cache.get('x'), undefined);
    assert.equal(cache.get('z'), 'third');
  });
  test('keys include provider, model and full prompt', async () => {
    await send();
    await send();
    assert.equal(calls, 1);
    await requests.request('another', model, 'code', token.token, 0);
    await requests.request('p', { ...model, id: 'other' }, 'code', token.token, 0);
    await send('other context');
    assert.equal(calls, 4);
    requests.clear();
    await send();
    assert.equal(calls, 5);
  });
  test('only cache hits report savings, excluding shared sends and explicit refresh', async () => {
    let hits = 0;
    model.cached = () => {
      hits++;
    };
    await Promise.all([send(), send()]);
    assert.equal(hits, 0);
    await send();
    assert.equal(hits, 1);
    await requests.request('p', model, 'code', token.token, 0, { refresh: true });
    assert.equal(hits, 1);
    assert.equal(calls, 2);
  });
  test('cancels an accidental hover before spending a request', async () => {
    const result = send('a', 20);
    token.cancel();
    await assert.rejects(result, vscode.CancellationError);
    await sleep(30);
    assert.equal(calls, 0);
  });
  test('deduplicates and keeps shared requests alive for remaining consumers', async () => {
    const other = new vscode.CancellationTokenSource();
    const first = send('code', 15);
    const second = requests.request('p', model, 'code', other.token, 15);
    token.cancel();
    await assert.rejects(first, vscode.CancellationError);
    assert.equal(await second, 'example');
    assert.equal(calls, 1);
    other.dispose();
  });
  test('cancels in-flight requests when cleared and ignores late answers', async () => {
    let aborted = false;
    model.generate = async (_, t) => {
      t.onCancellationRequested(() => {
        aborted = true;
      });
      await sleep(30);
      return 'late';
    };
    const result = send();
    await sleep(5);
    requests.clear();
    await assert.rejects(result, vscode.CancellationError);
    assert.ok(aborted);
    await sleep(35);
    model.generate = async () => 'new';
    assert.equal(await send(), 'new');
  });
  test('enforces timeout even when a model ignores cancellation', async () => {
    model.generate = () => new Promise(() => {});
    await assert.rejects(send(), /timeout/);
  });
  test('charges only new requests against the rate limit', async () => {
    requests = new RequestManager({ ...configuration(), rateLimit: 2 });
    await send();
    await send();
    await assert.rejects(send('different'), /rate/);
    assert.equal(calls, 1);
  });
  test('backs off after provider quota failures', async () => {
    model.generate = async () => {
      throw new ExplanationError('quota');
    };
    await assert.rejects(send(), /quota/);
    await assert.rejects(send(), /rate/);
  });
  test('reserves capacity for explicit explanations', async () => {
    requests = new RequestManager({ ...configuration(), rateLimit: 2 });
    await send();
    await assert.rejects(send('different'), /rate/);
    assert.equal(
      await requests.request('p', model, 'explicit', token.token, 0, { selectionText: 'selected' }),
      'example',
    );
    assert.equal(calls, 2);
  });
  test('isolates quota failures by provider', async () => {
    await assert.rejects(
      requests.request(
        'other',
        {
          ...model,
          generate: async () => {
            throw new ExplanationError('quota');
          },
        },
        'test',
        token.token,
        0,
      ),
      /quota/,
    );
    assert.equal(await send(), 'example');
  });
  test('concurrent network errors do not shorten provider quota backoff', async () => {
    model.generate = async (prompt) => {
      if (prompt === 'late') await sleep(10);
      throw new ExplanationError(prompt === 'late' ? 'network' : 'quota');
    };
    await Promise.all([
      assert.rejects(send('late'), /network/),
      assert.rejects(send('early'), /quota/),
    ]);
    let waiting = 0;
    const result = requests.request('p', model, 'retry', token.token, 0, {
      selectionText: 'x',
      onWait: (ms) => {
        waiting = ms;
      },
    });
    token.cancel();
    await assert.rejects(result, vscode.CancellationError);
    assert.ok(waiting > 50000);
  });
});
