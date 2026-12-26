import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { CopilotProvider, CopilotAccess } from '../ai/copilot';

suite('Copilot adapter with simulated VS Code models', () => {
  let provider: CopilotProvider;
  let access: CopilotAccess;
  let token: vscode.CancellationTokenSource;
  let permission: boolean | undefined;
  let calls: number;
  let failure: Error | undefined;
  setup(() => {
    calls = 0;
    permission = undefined;
    failure = undefined;
    token = new vscode.CancellationTokenSource();
    access = {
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
  test('uses persisted consent without a probe', async () => {
    permission = true;
    assert.ok(await provider.authorize(token.token));
    assert.equal(calls, 0);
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
});
