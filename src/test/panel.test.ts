import * as assert from 'node:assert/strict';
import { renderPanel } from '../hover/panelView';
import { parseResponse } from '../ai/response';
import { extract } from './context.test';

suite('Interactive panel rendering', () => {
  const source = 'function total(x){\n return x;\n}';
  const context = extract(source, source, { selection: true })!;
  const fields = {
    explanation: 'Returns the argument.',
    flow: 'Read the value. Return it.',
    syntax: 'Uses `return`.',
    inputs: 'A number.',
    effects: 'None.',
  };
  const render = () =>
    renderPanel(
      'id',
      source,
      17,
      'typescript',
      parseResponse(JSON.stringify(fields), context),
      'Demo',
    );
  test('semantic controls, theme colors and line numbers are present without an empty example', () => {
    const html = render();
    for (const part of [
      '<details',
      '<summary><span>Execution flow',
      '<ol role="list">',
      'aria-label="Explanation depth"',
      'role="status"',
      ':focus-visible',
      '--vscode-editor-background',
      '--vscode-contrastBorder',
      'Lines 17–19',
      'class="keyword"',
      '<code>return</code>',
      'data-action="retry"',
      'copyCode',
      'copyAnswer',
    ])
      assert.ok(html.includes(part), part);
    assert.doesNotMatch(html, /copyExample/);
  });
  test('escapes all dynamic content and isolates the trusted script with a fresh nonce', () => {
    const bad = '</script><img src=x onerror=alert(1)>';
    const html = renderPanel(
      bad,
      bad,
      1,
      bad,
      {
        library: '',
        context: '',
        explanation: bad,
        example: bad,
        sections: { ...fields, flow: bad, syntax: bad, inputs: bad, effects: bad },
      },
      bad,
    );
    assert.doesNotMatch(html, /<img|unsafe-inline|unsafe-eval|innerHTML|fetch\(/);
    assert.equal(html.match(/<script /g)?.length, 1);
    assert.match(html, /default-src 'none'/);
    const nonce = html.match(/script-src 'nonce-([^']+)/)![1]!;
    assert.ok(html.includes('<script nonce="' + nonce + '">'));
    assert.ok(!render().includes(nonce));
    for (const key of Object.keys(fields))
      assert.throws(() => parseResponse(JSON.stringify({ ...fields, [key]: bad }), context));
  });
  test('single operations stay compact', () => {
    const html = renderPanel(
      'x',
      source,
      1,
      'javascript',
      parseResponse(JSON.stringify({ ...fields, flow: 'Return x.' }), context),
      'Demo',
    );
    assert.doesNotMatch(html, /<ol /);
  });
});
