import * as assert from 'node:assert/strict';
import { extract } from './context.test';
import { allowedFile, sensitive } from '../security/privacyGuard';
import { ContextExtractor } from '../context/contextExtractor';
import type { TextDocument, CancellationToken } from 'vscode';

suite('Extraction safety', () => {
  const schema = "import {Schema as S} from 'mongoose'; ";
  const use = 'new S({}, {timestamps:true})';
  test('loop bindings expire, function and class expression names shadow imports', () => {
    for (const source of [
      'for(const S of values) ' + use,
      'const a = function S(){return ' + use + '}',
      'const b = class S{m(){return ' + use + '}}',
    ])
      assert.equal(extract(schema + source, 'timestamps')?.meaning, 'property');
    assert.equal(
      extract(schema + 'for (const S of values) {} ' + use, 'timestamps')?.meaning,
      'schema option',
    );
  });
  test('var in a loop remains function scoped, while a block declaration expires', () => {
    assert.equal(
      extract(schema + 'function f(){for (var S of values) {} ' + use + '}', 'timestamps')?.meaning,
      'property',
    );
  });
  test('overrides invalidate receiver inference, including aliases and prototypes', () => {
    assert.equal(extract('const xs=[]; xs[0]=x; xs.map(f);', 'map')?.meaning, 'array map');
    assert.equal(extract('const xs=[]; xs.description=x; xs.map(f);', 'map')?.meaning, 'array map');
    for (const edit of [
      'xs.map=f',
      'xs["map"]=f',
      'const alias=xs; alias.map=f',
      'Array.prototype.map=f',
      'Object.defineProperty(xs, "map", descriptor)',
    ]) {
      assert.equal(
        extract('const xs=[]; ' + edit + '; xs.map(f);', 'map')?.meaning,
        'unresolved call',
        edit,
      );
    }
    assert.equal(
      extract('const xs=[]; {let xs={};xs.map=f;} xs.map(f);', 'map')?.meaning,
      'array map',
    );
  });
  test('exact map callback evidence carries no raw numeric tokens', () => {
    const ctx = extract('const xs=[]; xs.map(x=>x*2);', 'map');
    assert.equal(ctx?.mapDoubles, true);
    assert.doesNotMatch(JSON.stringify(ctx), /2/);
    for (const code of [
      'xs.map(x=>x*2)',
      '[].map(x=>x*3)',
      '[].map(x=>y*2)',
      '[].map(async x=>x*2)',
      '[].map(x=>x*2+1)',
    ])
      assert.equal(extract(code, 'map')?.mapDoubles, undefined);
  });
  test('numeric literals never enter snippets or evidence', () => {
    const code = 'const value=198_234; use(value, 4578, 0x1234, 8888n);';
    const ctx = extract(code, 'use');
    assert.ok(ctx);
    assert.doesNotMatch(JSON.stringify(ctx), /198|4578|1234|8888/);
    for (const text of [
      'pin = 4567',
      'userPin: number = 1234',
      'otp: 458100',
      '123-45-6789',
      '+1 (415) 555-1212',
    ])
      assert.ok(sensitive(text), text);
    assert.equal(extract('// hello 1234', 'hello', { includeComments: true }), undefined);
    assert.equal(allowedFile('/a/.config/gcloud/settings.js', 'file'), false);
  });
  test('recover complete regions without treating string contents as code', () => {
    for (const source of [
      'const broken =\n' + schema + use,
      schema + use + ';\nconst bad = ',
      'const broken = ;\n' + schema + use,
    ]) {
      assert.equal(extract(source, 'timestamps')?.meaning, 'schema option');
    }
    assert.equal(extract('const s = `private\n' + use, 'timestamps'), undefined);
  });
  test('explicit worker failures are actionable, automatic failures silent', async () => {
    const extractor = new ContextExtractor();
    const token = {
      onCancellationRequested: () => ({ dispose() {} }),
    } as unknown as CancellationToken;
    async function run(source: string, selection = true, maxContextSize = 2000) {
      const doc = {
        version: 1,
        languageId: 'javascript',
        getText: () => source,
        lineCount: 1,
        lineAt: () => ({ range: {} }),
        offsetAt: () => source.length,
      } as unknown as TextDocument;
      return extractor.extract(
        doc,
        {
          start: 0,
          end: source.length,
          selection,
          maxContextSize,
          includeComments: false,
          includeStringLiterals: false,
          includeKeywords: true,
        },
        token,
      );
    }
    try {
      await assert.rejects(run('const bad = {'), /syntax/i);
      await assert.rejects(run('const pin=7890'), /sensitive/i);
      await assert.rejects(run('const a=2', true, 5), /limit/i);
      await assert.rejects(run('// hidden'), /comment/i);
      assert.equal(await run('const bad = {', false), undefined);
    } finally {
      extractor.dispose();
    }
  });
});
