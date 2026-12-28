import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { CopilotProvider, CopilotAccess, copilotAccess } from '../ai/copilot';

suite('Copilot adapter with simulated VS Code models', () => {
  let provider: CopilotProvider;
  let access: CopilotAccess;
  let token: vscode.CancellationTokenSource;
  let permission: boolean | undefined;
  let calls: number;
  let saved: string | undefined;
  let failure: Error | undefined;
  setup(() => {
    calls = 0;
    saved = undefined;
    permission = undefined;
    failure = undefined;
    token = new vscode.CancellationTokenSource();
    access = {
      saved: () => saved,
      save: async (id) => {
        saved = id;
      },
      preference: () => '',
      granted: () => permission,
      discover: async () => [
        {
          id: 'test-model',
          name: 'Demo',
          version: '1',
          maxInputTokens: 8192,
          countTokens: async () => 5,
          sendRequest: async () => {
            calls++;
            if (failure) throw failure;
            permission = true;
            return {
              stream: (async function* () {
                yield new vscode.LanguageModelTextPart('ok');
              })(),
              text: (async function* () {
                yield 'o';
                yield 'k';
              })(),
            };
          },
        },
      ],
    };
    provider = new CopilotProvider(access);
  });
  teardown(() => {
    token.dispose();
    provider.dispose();
  });
  test('remember confirms once and restores across hosts without requests', async () => {
    permission = true;
    await provider.authorize(token.token, true);
    assert.equal(saved, 'test-model');
    assert.equal(calls, 1);
    provider.dispose();
    provider = new CopilotProvider(access);
    await provider.restore();
    assert.ok(provider.current());
    assert.equal(calls, 1);
    permission = false;
    await provider.accessChanged();
    assert.equal(provider.current(), undefined);
    assert.equal(saved, undefined);
  });
  test('no startup discovery before opt-in or after choosing window-only', async () => {
    let discoveries = 0;
    const discover = access.discover;
    access.discover = () => {
      discoveries++;
      return discover();
    };
    await provider.restore();
    assert.equal(discoveries, 0);
    saved = 'test-model';
    permission = true;
    await provider.authorize(token.token, false);
    assert.equal(saved, undefined);
    assert.equal(calls, 1);
  });
  test('unknown permissions and missing models never trigger a probe or fallback', async () => {
    saved = 'test-model';
    await provider.restore();
    assert.equal(provider.current(), undefined);
    permission = true;
    access.preference = () => 'different';
    await provider.restore();
    assert.equal(provider.current(), undefined);
    access.preference = () => '';
    const discover = access.discover;
    access.discover = async () => [];
    await provider.restore();
    assert.equal(provider.current(), undefined);
    access.discover = discover;
    await provider.accessChanged();
    assert.ok(provider.current());
    assert.equal(calls, 0);
  });
  test('forget defeats stale discovery and rejects later sends from revoked models', async () => {
    saved = 'test-model';
    permission = true;
    const pending = provider.restore();
    await provider.forget();
    await pending;
    assert.equal(provider.current(), undefined);
    saved = 'test-model';
    await provider.restore();
    const chat = provider.current()!;
    failure = vscode.LanguageModelError.NoPermissions();
    await assert.rejects(chat.generate('test', token.token), /authorization/);
    assert.equal(saved, undefined);
    assert.equal(provider.current(), undefined);
  });
  test('prompts only in authorize and checks subsequent revocation', async () => {
    assert.equal(provider.current(), undefined);
    assert.equal(calls, 0);
    const model = await provider.authorize(token.token);
    assert.equal(calls, 1);
    assert.equal(await model?.generate('demo', token.token), 'ok');
    permission = false;
    assert.equal(provider.current(), undefined);
    await assert.rejects(model!.generate('demo', token.token), /authorization/);
    assert.equal(calls, 2);
  });
  test('confirms on explicit authorization even when the host reports permission', async () => {
    permission = true;
    assert.ok(await provider.authorize(token.token));
    assert.equal(calls, 1);
  });
  test('explicit Copilot choice precedes any probe and cancellation never falls back', async () => {
    const [first] = await access.discover();
    access.discover = async () => [first!, { ...first!, id: 'second', name: 'Other' }];
    let choices = 0;
    access.pick = async () => {
      choices++;
      return undefined;
    };
    assert.equal(await provider.authorize(token.token, true), undefined);
    assert.equal(calls, 0);
    assert.equal(choices, 1);
    access.pick = async (models) => models[1];
    assert.equal((await provider.authorize(token.token, true))?.name, 'Other');
    assert.equal(saved, 'second');
    assert.equal(calls, 1);
    access.preference = () => first!.id;
    assert.equal((await provider.authorize(token.token, true))?.name, first!.name);
    assert.equal((await provider.authorize(token.token, true, true))?.name, 'Other');
  });
  test('missing preferred model does not silently change providers or models', async () => {
    access.preference = () => 'missing';
    await assert.rejects(provider.authorize(token.token), /unavailable/);
    access.discover = async () => [];
    await assert.rejects(provider.authorize(token.token), /unavailable/);
    assert.equal(calls, 0);
  });
  test('handles denied access, usage limits, unavailable models and network failures', async () => {
    for (const [error, expected] of [
      [vscode.LanguageModelError.NoPermissions(), /authorization/],
      [vscode.LanguageModelError.Blocked(), /quota/],
      [vscode.LanguageModelError.NotFound(), /unavailable/],
      [new Error('private detail'), /network/],
    ] as const) {
      failure = error;
      await assert.rejects(provider.authorize(token.token), expected);
    }
  });
  test('cancels during model discovery and prevents a late probe', async () => {
    const discovery = access.discover;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    access.discover = async () => {
      await gate;
      return discovery();
    };
    const pending = provider.authorize(token.token);
    token.cancel();
    assert.equal(await pending, undefined);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 0);
    assert.equal(provider.current(), undefined);
  });
  test('a retired model no longer produces cached responses', async () => {
    permission = true;
    const model = await provider.authorize(token.token);
    failure = vscode.LanguageModelError.NotFound();
    await assert.rejects(model!.generate('hello', token.token), /unavailable/);
    assert.equal(provider.current(), undefined);
  });
  test('cancellation avoids the probe', async () => {
    token.cancel();
    assert.equal(await provider.authorize(token.token), undefined);
    assert.equal(calls, 0);
  });
  test('model budget failures give specific guidance before sending code', async () => {
    const original = access.discover;
    access.discover = async () =>
      (await original()).map((m) => ({ ...m, maxInputTokens: 300, countTokens: async () => 500 }));
    const model = await provider.authorize(token.token);
    await assert.rejects(model!.generate('x'.repeat(500), token.token), /tokens/);
    assert.equal(calls, 1);
  });
});

suite('Copilot-only activation', () => {
  test('ignores legacy preferences and restricts discovery to Copilot', async () => {
    const state = new Map<string, unknown>([
      ['copilot.rememberedModel', 'previous'],
      ['provider.active', { kind: 'custom' }],
    ]);
    const selectors: vscode.LanguageModelChatSelector[] = [];
    const context = {
      globalState: {
        get: (key: string) => state.get(key),
        update: async (key: string, value: unknown) => {
          state.set(key, value);
        },
      },
    } as unknown as vscode.ExtensionContext;
    const access = copilotAccess(context, async (selector) => {
      selectors.push(selector!);
      return [];
    });
    const provider = new CopilotProvider(access);
    try {
      await provider.restore();
      assert.deepEqual(selectors, []);
      await access.discover();
      await access.discover('demo');
      assert.deepEqual(selectors, [
        { vendor: 'copilot', id: undefined },
        { vendor: 'copilot', id: 'demo' },
      ]);
      await access.save('demo');
      assert.equal(access.saved(), 'demo');
      await provider.forget();
      assert.equal(access.saved(), undefined);
      assert.equal(state.get('copilot.rememberedModel'), 'previous');
    } finally {
      provider.dispose();
    }
  });
});
