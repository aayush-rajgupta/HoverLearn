import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { configuration, languages } from '../configuration';
import type { AIProvider } from '../ai/provider';
import { ExplanationService } from '../hover/explanationService';
import { HoverProvider } from '../hover/hoverProvider';
import { mongoose } from './context.test';

const extensionId = 'shivamrawat.hoverlearn';
const execute = async (doc: vscode.TextDocument, position: vscode.Position) => {
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    'vscode.executeHoverProvider',
    doc.uri,
    position,
  );
  return hovers
    .flatMap((h) => h.contents.map((c) => (typeof c === 'string' ? c : c.value)))
    .join(' ');
};
async function open(content: string, language = 'typescript') {
  const doc = await vscode.workspace.openTextDocument({ language, content });
  await vscode.window.showTextDocument(doc);
  return doc;
}

suite('Native editor with simulated AI', () => {
  const events = new vscode.EventEmitter<void>();
  let prompts: string[];
  let errors: unknown[];
  let hover: HoverProvider;
  let registration: vscode.Disposable;
  let latency: number;
  let authorized: boolean;
  let timings: number[];
  const provider: AIProvider = {
    name: 'Simulated',
    id: 'test-provider',
    onDidChange: events.event,
    dispose() {},
    current: () =>
      authorized
        ? {
            id: 'demo',
            name: 'Demo',
            generate: async (prompt) => {
              prompts.push(prompt);
              await sleep(latency);
              return JSON.stringify(
                prompt.includes('mongoose')
                  ? {
                      library: 'mongoose',
                      context: 'Schema option',
                      explanation: 'Mongoose trims the assigned value.',
                      example: '" Shivam " → "Shivam"',
                    }
                  : {
                      context: 'String method',
                      explanation: 'Removes surrounding whitespace.',
                      example: '" abc ".trim() → "abc"',
                    },
              );
            },
          }
        : undefined,
    authorize: async () => undefined,
  };
  suiteSetup(async () => {
    const extension = vscode.extensions.getExtension(extensionId);
    assert.ok(extension);
    await extension.activate();
  });
  suiteTeardown(() => events.dispose());
  setup(() => {
    prompts = [];
    errors = [];
    timings = [];
    latency = 5;
    authorized = true;
    hover = new HoverProvider(
      new ExplanationService(provider, { ...configuration(), enabled: true, hoverDelay: 0 }),
      {
        report: (e) => {
          if (!(e instanceof vscode.CancellationError)) errors.push(e);
        },
        timing: (ms) => timings.push(ms),
      },
    );
    registration = vscode.languages.registerHoverProvider(languages, hover);
  });
  teardown(() => {
    registration.dispose();
    hover.dispose();
    assert.deepEqual(errors, []);
  });
  test('commands registered, disabled by default, clear cache works', async () => {
    const commands = await vscode.commands.getCommands();
    for (const name of [
      'authorize',
      'enable',
      'disable',
      'clearCache',
      'explainSelection',
      'openSettings',
    ])
      assert.ok(commands.includes('hoverlearn.' + name));
    assert.equal(configuration().enabled, false);
    assert.equal(configuration().hoverDelay, 120);
    assert.equal(configuration().includeComments, false);
    assert.equal(configuration().includeStringLiterals, false);
    await vscode.commands.executeCommand('hoverlearn.clearCache');
  });
  test('TypeScript IntelliSense remains alongside the AI result', async () => {
    const doc = await open('const email = "hello".trim();');
    let text = '';
    for (let attempt = 0; attempt < 30; attempt++) {
      text = await execute(doc, new vscode.Position(0, 24));
      if (/String.trim|trim\(\): string/.test(text)) break;
      await sleep(100);
    }
    assert.match(text, /HoverLearn/);
    assert.match(text, /String.trim|trim\(\): string/);
    assert.match(text, /Removes surrounding/);
    assert.equal(prompts.length, 1);
    assert.equal(doc.getText(), 'const email = "hello".trim();');
  });
  test('Mongoose property passes import and schema evidence through a real worker and hover', async () => {
    const doc = await open(mongoose, 'javascript');
    const text = await execute(doc, doc.positionAt(mongoose.indexOf('trim')));
    assert.match(text, /Mongoose trims/);
    assert.match(text, /`trim: boolean`/);
    assert.match(text, /Mongoose · Schema option/);
    assert.match(text, /```javascript/);
    assert.match(text, /HoverLearn · Simulated/);
    assert.match(prompts[0]!, /object property/);
    assert.match(prompts[0]!, /Schema as S from mongoose/);
    assert.match(prompts[0]!, /type:String/);
  });
  test('no requests for inaccessible model, comments, punctuation, whitespace, empty lines and brackets', async () => {
    const doc = await open('const a = ["a"]; // hello\n\n');
    const token = new vscode.CancellationTokenSource();
    for (const col of [5, 8, 10, 12, 14, 15, 21])
      assert.equal(
        await hover.provideHover(doc, new vscode.Position(0, col), token.token),
        undefined,
      );
    assert.equal(await hover.provideHover(doc, new vscode.Position(1, 0), token.token), undefined);
    authorized = false;
    assert.equal(await hover.provideHover(doc, new vscode.Position(0, 1), token.token), undefined);
    assert.equal(prompts.length, 0);
    token.dispose();
  });
  test('document edits cancel work and suppress stale answers', async () => {
    latency = 250;
    const doc = await open('const input = word.trim();');
    const token = new vscode.CancellationTokenSource();
    const request = hover.provideHover(doc, new vscode.Position(0, 20), token.token);
    for (let i = 0; i < 80 && !prompts.length; i++) await sleep(10);
    assert.equal(prompts.length, 1);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(doc.uri, new vscode.Position(0, 0), '// changed\n');
    assert.ok(await vscode.workspace.applyEdit(edit));
    assert.equal(await request, undefined);
    token.dispose();
  });
  test('selected code bypasses automatic delay and uses the native Show Hover action', async () => {
    const doc = await open('const text = name.trim();');
    const editor = vscode.window.activeTextEditor!;
    editor.selection = new vscode.Selection(doc.positionAt(13), doc.positionAt(24));
    const token = new vscode.CancellationTokenSource();
    const original = hover.provideHover.bind(hover);
    let rendered = false;
    hover.provideHover = async (...args) => {
      const result = await original(...args);
      if (result?.range?.isEqual(editor.selection)) rendered = true;
      return result;
    };
    await hover.explainSelection(editor, token.token);
    for (let i = 0; i < 40 && !rendered; i++) await sleep(50);
    assert.match(prompts[0]!, /selected code/);
    assert.ok(rendered, 'Native hover did not receive the selected response');
    token.dispose();
  });
  for (const delay of [0, 120, 250]) {
    test('measures native uncached and cached hover latency at ' + delay + ' ms', async () => {
      latency = 180;
      const service = new ExplanationService(provider, {
        ...configuration(),
        enabled: true,
        hoverDelay: delay,
      });
      registration.dispose();
      hover.dispose();
      hover = new HoverProvider(service, {
        report: (e) => errors.push(e),
        timing: (ms) => timings.push(ms),
      });
      registration = vscode.languages.registerHoverProvider(languages, hover);
      const doc = await open(
        Array.from({ length: 6 }, (_, i) => 'const value' + i + ' = input' + i + '.trim();').join(
          '\n',
        ),
      );
      const misses: number[] = [];
      const hits: number[] = [];
      for (let i = 0; i < 6; i++) {
        for (const list of [misses, hits]) {
          const start = performance.now();
          assert.match(await execute(doc, new vscode.Position(i, 23)), /HoverLearn/);
          list.push(Math.round(performance.now() - start));
        }
      }
      assert.equal(prompts.length, 6);
      assert.equal(timings.length, 12);
      console.log(
        'HOVER_TIMINGS_MS',
        JSON.stringify({
          delay,
          simulated: latency,
          misses,
          hits,
          handler: timings.map(Math.round),
        }),
      );
    });
  }
});
