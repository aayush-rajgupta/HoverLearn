import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { HttpClient, endpoint, validModel, Connection } from '../ai/http';
import { ProviderHub } from '../ai/providers';
import { CopilotProvider } from '../ai/copilot';

suite('Provider integration with simulated transports', () => {
  let source: vscode.CancellationTokenSource;
  const connection: Connection & { key: string } = {
    kind: 'gemini',
    key: 'private-value',
    model: 'example',
  };
  setup(() => {
    source = new vscode.CancellationTokenSource();
  });
  teardown(() => source.dispose());

  test('never sends a configured credential reflected in source or the endpoint', async () => {
    let sends = 0;
    const client = new HttpClient(async () => {
      sends++;
      return Response.json({});
    });
    await assert.rejects(client.generate(connection, 'code ' + connection.key, source.token), {
      problem: 'sensitive',
    });
    await assert.rejects(
      client.discover(
        { ...connection, kind: 'custom', url: 'https://example.org/' + connection.key },
        source.token,
      ),
      { problem: 'unavailable' },
    );
    assert.equal(sends, 0);
  });
  test('rejects insecure URLs, credentials, routing aliases and unsafe model IDs', () => {
    for (const url of [
      'http://example.org',
      'https://x/?key=secret',
      'https://a:b@x',
      'https://x/#foo',
      'file:///tmp',
      'http://localhost.example.org',
      'http://[::2]',
    ]) {
      assert.throws(() => endpoint({ kind: 'custom', url }));
    }
    assert.equal(
      endpoint({ kind: 'custom', url: 'http://127.0.0.1:8000/v1/' }),
      'http://127.0.0.1:8000/v1',
    );
    assert.equal(validModel({ kind: 'openrouter' }, 'openrouter/auto'), false);
    assert.equal(validModel(connection, connection.key), false);
    assert.equal(validModel(connection, '$(zap)'), false);
  });
  for (const kind of ['gemini', 'groq', 'openai', 'openrouter', 'custom'] as const) {
    test(
      kind + ' uses explicit models, no redirects, bounded output and header-only credentials',
      async () => {
        const config = { ...connection, kind, url: 'https://example.org/v1' };
        const requests: RequestInit[] = [];
        const client = new HttpClient(async (url, init) => {
          assert.ok(String(url).startsWith(endpoint(config) + '/'));
          requests.push(init!);
          return Response.json(
            init?.body
              ? { choices: [{ message: { content: 'Hello' } }] }
              : {
                  data: [
                    { id: 'example' },
                    { id: 'example' },
                    { id: connection.key },
                    { id: 'bad ID' },
                  ],
                },
          );
        });
        assert.deepEqual(await client.discover(config, source.token), ['example']);
        assert.equal(await client.generate(config, 'code', source.token), 'Hello');
        const body = JSON.parse(String(requests[1]!.body));
        assert.equal(body.model, 'example');
        assert.equal(body.messages[0].content, 'code');
        assert.ok(body.max_completion_tokens || body.max_tokens);
        if (kind === 'openrouter') assert.equal(body.provider.allow_fallbacks, false);
        for (const init of requests) {
          assert.equal(init.redirect, 'error');
          assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer private-value');
          assert.ok(!String(init.body).includes(connection.key));
        }
      },
    );
  }
  test('Ollama uses loopback without a credential, filters cloud entries and requests unload', async () => {
    const client = new HttpClient(async (url, init) => {
      assert.ok(String(url).startsWith('http://127.0.0.1:11434/api/'));
      assert.equal(new Headers(init?.headers).has('Authorization'), false);
      if (!init?.body)
        return Response.json({
          models: [
            { name: 'demo:latest' },
            { name: 'big:cloud' },
            { name: 'remote', remote_host: 'host' },
          ],
        });
      assert.equal(JSON.parse(String(init.body)).keep_alive, 0);
      return Response.json({ message: { content: 'done' } });
    });
    const local = { kind: 'ollama', model: 'demo:latest' } as const;
    assert.deepEqual(await client.discover(local, source.token), [local.model]);
    assert.equal(await client.generate(local, 'hi', source.token), 'done');
  });
  test('sanitizes transport errors and rejects malformed or excessive output', async () => {
    for (const [status, problem] of [
      [401, 'authorization'],
      [403, 'authorization'],
      [402, 'quota'],
      [429, 'quota'],
      [404, 'unavailable'],
      [500, 'network'],
      [200, 'invalid'],
    ] as const) {
      const client = new HttpClient(async () => new Response('private-value', { status }));
      await assert.rejects(client.generate(connection, 'hi', source.token), {
        problem,
        message: problem,
      });
    }
    for (const content of [connection.key, 'a'.repeat(2001), null, '']) {
      const client = new HttpClient(async () =>
        Response.json({ choices: [{ message: { content } }] }),
      );
      await assert.rejects(client.generate(connection, 'hi', source.token), { problem: 'invalid' });
    }
  });
  test('cancellation and timeout abort HTTP work', async () => {
    const client = new HttpClient(
      async (_, init) =>
        new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('private-value'))),
        ),
      10,
    );
    await assert.rejects(client.discover(connection, source.token), { problem: 'timeout' });
    const pending = client.generate(connection, 'hi', source.token);
    source.cancel();
    await assert.rejects(pending, vscode.CancellationError);
    await assert.rejects(client.discover(connection, source.token), vscode.CancellationError);
  });
  test('persists a profile reference only, restores offline and revokes stale sessions without fallback', async () => {
    const saved = new Map<string, unknown>();
    const keys = new Map<string, string>();
    const changed = new vscode.EventEmitter<vscode.SecretStorageChangeEvent>();
    const state = {
      globalState: {
        get: (name: string) => saved.get(name),
        update: async (name: string, value: unknown) => {
          saved.set(name, value);
        },
      },
      secrets: {
        store: async (name: string, value: string) => {
          keys.set(name, value);
        },
        get: async (name: string) => keys.get(name),
        delete: async (name: string) => {
          keys.delete(name);
          changed.fire({ key: name });
        },
        onDidChange: changed.event,
      },
    } as unknown as vscode.ExtensionContext;
    const create = () =>
      new ProviderHub(
        state,
        new CopilotProvider({
          saved: () => undefined,
          save: async () => {},
          preference: () => '',
          granted: () => false,
          discover: async () => [],
        }),
        new HttpClient(async () => {
          throw new Error('should never fetch');
        }),
      );
    const first = create();
    assert.equal(first.id, 'copilot');
    await first.select(connection);
    assert.equal(first.id, 'gemini');
    assert.ok(!JSON.stringify([...saved]).includes(connection.key));
    assert.ok(!first.current()?.id.includes(connection.key));
    assert.equal(keys.size, 1);
    const key = [...keys.keys()][0]!;
    changed.fire({ key });
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(first.current(), 'delayed notification for the same store must keep the connection');
    await assert.rejects(first.authorize(source.token), { problem: 'unavailable' });
    assert.equal(first.id, 'gemini', 'failed Copilot setup preserves the previous connection');
    assert.ok(first.current());
    await first.switchModel(async () => undefined);
    assert.equal(first.current()?.id, key);
    const second = create();
    await second.restore();
    await second.switchModel(async () => 'new-chat');
    assert.equal(second.current()?.name, 'new-chat');
    assert.equal(first.current(), undefined);
    await second.switchModel(async () => connection.model);
    const stale = second.current()!;
    const latestKey = [...keys.keys()][0]!;
    assert.equal(stale.name, connection.model);
    keys.set(latestKey, JSON.stringify({ ...connection, key: 'replacement' }));
    changed.fire({ key: latestKey });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(first.current(), undefined, 'different stored credentials must disconnect');
    assert.equal(second.current(), undefined);
    await second.forget();
    assert.equal(keys.size, 0);
    assert.equal(second.current(), undefined);
    await assert.rejects(stale.generate('hello', source.token), { problem: 'authorization' });
    await second.restore();
    assert.equal(second.id, 'gemini');
    assert.equal(second.current(), undefined);
    await second.select(undefined);
    assert.equal(second.id, 'copilot');
    first.dispose();
    second.dispose();
    changed.dispose();
  });
});
