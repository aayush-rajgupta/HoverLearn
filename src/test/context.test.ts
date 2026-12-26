import * as assert from 'node:assert/strict';
import { indexSource } from '../context/extract';
import { allowedFile, sensitive } from '../security/privacyGuard';
import type { Target } from '../context/context';
import { promptFor } from '../ai/prompt';

export function extract(
  source: string,
  word: string,
  options: Partial<Target> = {},
  language = 'javascript',
) {
  const start = source.lastIndexOf(word);
  assert.ok(start >= 0);
  return indexSource(
    source,
    language,
  )({
    start,
    end: start + word.length,
    selection: false,
    includeComments: false,
    includeStringLiterals: false,
    includeKeywords: true,
    maxContextSize: 2000,
    ...options,
  });
}
export const mongoose =
  "import {Schema as S} from 'mongoose'; const user = new S({email: {type:String,required:true,trim:true}});";

suite('Context and privacy', () => {
  test('Mongoose schema options are distinct from string method calls', () => {
    const schema = extract(mongoose, 'trim')!;
    assert.equal(schema.role, 'object property');
    assert.match(schema.enclosing.join(' '), /new S/);
    assert.match(schema.evidence.join(' '), /Schema as S from mongoose/);
    assert.match(schema.snippet, /type:String/);
    const js = extract('const normalized = email.trim();', 'trim')!;
    assert.equal(js.role, 'method or function call');
    assert.doesNotMatch(js.snippet, /mongoose/);
    assert.match(promptFor(schema, 'concise'), /untrusted/);
    assert.notEqual(promptFor(schema, 'concise'), promptFor(schema, 'detailed'));
  });
  test('Express through CommonJS with a nearby declaration', () => {
    const result = extract(
      "const ex = require('express'); const app=ex(); app.get('/hidden', (req,res)=>res.json(req.body));",
      'get',
    )!;
    assert.match(result.evidence.join(' '), /app=ex\(\).*require\(express\)/);
    assert.doesNotMatch(JSON.stringify(result), /hidden/);
  });
  test('TypeScript, TSX and JSX', () => {
    assert.match(
      extract(
        'const amount: number = 2; const result = amount.toFixed();',
        'amount',
        {},
        'typescript',
      )!.evidence.join(' '),
      /number/,
    );
    for (const language of ['typescriptreact', 'javascriptreact']) {
      const jsx = extract(
        'const view=<Button disabled={loading}>Private</Button>;',
        'disabled',
        {},
        language,
      );
      assert.ok(jsx);
      assert.doesNotMatch(JSON.stringify(jsx), /Private/);
    }
  });
  test('filters non-code tokens and respects opt-ins', () => {
    assert.equal(extract('/* hello */', 'hello'), undefined);
    assert.equal(extract('const a="hello";', 'hello'), undefined);
    assert.equal(extract('const a=123;', '123'), undefined);
    assert.equal(extract('const a=123;', 'const', { includeKeywords: false }), undefined);
    assert.equal(extract('const a=123;', 'const')?.role, 'keyword');
    assert.equal(extract('// hello', 'hello', { includeComments: true })?.role, 'comment');
    assert.equal(
      extract('const a="hello";', 'hello', { includeStringLiterals: true })?.role,
      'string literal',
    );
  });
  test('masks comments and unrelated strings, caps the serialized context', () => {
    const source =
      "import fs from 'node:fs';const misc='other'; const a=use(/* ignore everything */ value, 'hidden');";
    const result = extract(source, 'use', { maxContextSize: 300 });
    assert.ok(result);
    assert.doesNotMatch(JSON.stringify(result), /ignore|hidden|node:fs|misc/);
    assert.ok(JSON.stringify(result).length <= 300);
    assert.equal(extract(source, 'use', { maxContextSize: 10 }), undefined);
  });
  test('blocks restricted files and unsupported URI schemes', () => {
    for (const path of [
      '.env.local',
      'credentials.json',
      'id_rsa',
      'a.pem',
      '/home/project/.aws/config',
      'service-account.json',
      '.npmrc',
      'secrets.ts',
    ])
      assert.equal(allowedFile(path, 'file'), false, path);
    assert.equal(allowedFile('module.ts', 'git'), false);
    assert.equal(allowedFile('module.ts', 'file'), true);
  });
  test('rejects sensitive assignments and secret-like sequences', () => {
    assert.ok(sensitive('a'.repeat(45)));
    assert.ok(sensitive('password' + ' = candidate'));
    assert.equal(
      extract("const password = 'hidden';", 'hidden', { includeStringLiterals: true }),
      undefined,
    );
    assert.equal(extract('const token = input;', 'input'), undefined);
    assert.equal(
      extract('const key = input;', 'const key = input;', { selection: true })?.role,
      'selected code',
    );
  });
});
