import * as assert from 'node:assert/strict';
import { parseResponse } from '../ai/response';
import { formatExplanation } from '../hover/markdownFormatter';
import { extract, mongoose } from './context.test';

suite('Native hover presentation', () => {
  const schema = extract(mongoose, 'trim')!;
  const method = extract('const value = input.trim();', 'trim', {}, 'typescript')!;
  const valid = {
    library: 'mongoose',
    context: 'Schema option',
    explanation: 'Removes whitespace when `email` is assigned.',
    example: '" Shivam " → "Shivam"',
  };
  const render = (data: unknown, source = schema) =>
    formatExplanation(source, parseResponse(JSON.stringify(data), source), 'Copilot');
  test('orders native sections and preserves code spacing without styling a theme', () => {
    const md = render(valid);
    assert.equal(md.isTrusted, false);
    assert.equal(md.supportHtml, false);
    assert.match(
      md.value,
      /^`trim: boolean`\n\nMongoose · Schema option\n\n---\n\nRemoves whitespace when `email` is assigned\./,
    );
    assert.ok(md.value.includes('```javascript\n" Shivam " → "Shivam"\n```'));
    assert.ok(md.value.endsWith('*HoverLearn · Copilot*'));
    assert.ok(!md.value.includes('&nbsp;'));
  });
  test('uses only local symbols, ignores guessed type and library and keeps TypeScript highlighting', () => {
    const md = render(
      {
        ...valid,
        symbol: 'spoof',
        type: 'boolean',
        context: 'String method',
        example: '" x ".trim() → "x"',
      },
      method,
    );
    assert.match(md.value, /^`trim`\n\nTypeScript · String method/);
    assert.match(md.value, /```typescript/);
    assert.doesNotMatch(md.value, /spoof|boolean|mongoose/i);
  });
  test('accepts fenced JSON, normalizes filler and removes unmatched ticks', () => {
    const answer = parseResponse(
      '```json\n' +
        JSON.stringify({
          ...valid,
          explanation: 'Sure! Explanation: Trims `strings` here.`',
          example: '`" a "` → `"a"`',
        }) +
        '\n```',
      schema,
    );
    const md = formatExplanation(schema, answer, 'Copilot');
    assert.ok(md.value.includes('Trims `strings` here.\n'));
    assert.ok(md.value.includes('" a " → "a"'));
    assert.doesNotMatch(md.value, /Sure|Explanation:|\\`/);
  });
  test('drops copied, overly wide and unsafe examples independently', () => {
    for (const example of [
      schema.snippet,
      'trim: true',
      'a'.repeat(55),
      'a\nb\nc\nd',
      '```\ncode\n```\n[run](command:evil)',
      '<img src=x>',
      42,
    ]) {
      const md = render({ ...valid, example });
      assert.doesNotMatch(md.value, /Example|command:|<img/);
      assert.match(md.value, /Removes whitespace/);
    }
  });
  test('rejects invalid, dangerous or oversized responses', () => {
    for (const raw of [
      'invalid',
      'null',
      '[]',
      '{}',
      '{"explanation":1}',
      ...[
        '',
        '[run](command:evil)',
        '![a](https://example.org)',
        '<b>unsafe</b>',
        'x'.repeat(65),
        'text '.repeat(110),
      ].map((explanation) => JSON.stringify({ explanation })),
    ]) {
      assert.throws(() => parseResponse(raw, schema), /invalid/);
    }
  });
  test('handles explicit selections without claiming a signature', () => {
    const md = render(
      { explanation: 'Returns a trimmed string.' },
      { ...method, role: 'selected code', symbol: 'selection' },
    );
    assert.match(md.value, /^`Selection`/);
    assert.doesNotMatch(md.value, /Example/);
  });
});
