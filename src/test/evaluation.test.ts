import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as assert from 'node:assert/strict';
import { extract } from './context.test';
import { promptFor } from '../ai/prompt';

interface Case {
  group: string;
  language: string;
  source: string;
  target: string;
  context: string;
  expected: string;
  example: 'io' | 'beforeAfter' | 'code' | 'omit';
  avoid: string;
}
const cases: Case[] = JSON.parse(
  readFileSync(join(__dirname, '../../evaluation/cases.json'), 'utf8'),
);

suite('Evaluation fixtures (no live model)', () => {
  test('at least 40 distinct examples with a manual grading rubric across all six groups', () => {
    assert.ok(new Set(cases.map((c) => c.source)).size >= 40);
    assert.deepEqual(
      new Set(cases.map((c) => c.group)),
      new Set(['JavaScript', 'TypeScript', 'Node.js', 'Express', 'React', 'Mongoose']),
    );
    for (const c of cases) {
      assert.ok(c.expected && c.avoid);
      assert.ok(['io', 'beforeAfter', 'code', 'omit'].includes(c.example));
    }
  });
  cases.forEach((c, i) =>
    test(i + 1 + ' ' + c.group + ' ' + c.target, () => {
      const ctx = extract(c.source, c.target, {}, c.language);
      assert.ok(ctx);
      const data = promptFor(ctx, 'concise').split('\n').at(-1)!;
      assert.ok(data.length <= 2000);
      assert.deepEqual(JSON.parse(data), JSON.parse(JSON.stringify(ctx)));
      assert.equal(
        ctx.meaning ?? ctx.role,
        c.context === 'call' ? 'method or function call' : c.context,
      );
      if (c.group === 'Node.js') assert.match(ctx.evidence.join(' '), /node:/);
      if (c.group === 'React' && c.target.startsWith('use'))
        assert.match(ctx.evidence.join(' '), /from react/);
    }),
  );
});
