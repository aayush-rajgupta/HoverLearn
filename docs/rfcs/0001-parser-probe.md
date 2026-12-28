# RFC 0001 research — Where Tree-sitter helps

[Back to the proposal](0001-universal-context.md) · [Follow-up tasks](0001-issues.md)

## Recommendation

Keep the universal route independent of grammars. Trial an optional Python adapter for multiline string boundaries and enclosing scopes. Continue using Babel for JavaScript and TypeScript. Measure the benefit over parser-free and VS Code evidence before shipping any grammar.

[Tree-sitter](https://tree-sitter.github.io/tree-sitter/) can reuse syntax trees across edits. Its [WebAssembly bindings](https://github.com/tree-sitter/tree-sitter/blob/master/lib/binding_web/README.md) load language grammars separately. This makes lazy loading possible. A syntax tree alone does not establish the active overload, runtime type or imported library.

## Observed results

I ran the eight synthetic inputs below on macOS arm64 with Node 26.8.2 and [@vscode/tree-sitter-wasm 0.3.1](https://www.npmjs.com/package/@vscode/tree-sitter-wasm/v/0.3.1) in a temporary directory. Each row shows the smallest node at the target and selected ancestors. The error column concerns the whole tree.

| Input and target                         | Relevant path                            | Root has error | Implication                                                               |
| ---------------------------------------- | ---------------------------------------- | -------------- | ------------------------------------------------------------------------- |
| Python function calling sum              | identifier → call → return_statement     | No             | A call and containing function are available.                             |
| Same without closing parenthesis         | identifier → ERROR → function_definition | Yes            | Drop inferred call structure.                                             |
| Python sum inside a triple-quoted string | string_content → string                  | No             | Mask the apparent call.                                                   |
| Go println in a multiline comment        | comment → block                          | No             | Reject comment content by default.                                        |
| Go println in a function                 | identifier → call_expression             | No             | A call is plausible. Built-in identity needs separate evidence.           |
| Rust add in a raw string                 | string_content → raw_string_literal      | No             | Mask the apparent call.                                                   |
| Rust add following an emoji              | identifier → call_expression             | No             | This example aligned with JS offsets. Test offset conversion per binding. |
| Rust add after a malformed assignment    | identifier → call_expression             | Yes            | An unrelated error need not invalidate this path.                         |

Inspect [ERROR and MISSING nodes](https://tree-sitter.github.io/tree-sitter/using-parsers/queries/1-syntax.html) touching the target, its lexical boundaries and the facts being used. Reject uncertain facts. A clean tree cannot establish the absence of secrets. Different grammars need small, tested mappings from node types to common facts. Eight inputs establish feasibility only. This experiment did not benchmark model quality, incremental performance, memory or language-server comparisons.

## Packaging cost

Observed uncompressed file sizes were 168,729 bytes for the JS loader, 206,218 for the shared runtime, 457,883 for Python, 217,182 for Go and 1,113,644 for Rust. Shipping all three with the loader would add 2,163,656 bytes before packaging and notices. Lazy loading reduces startup work but leaves shipped bytes unchanged.

For a future prototype, isolate parsing in a worker. Load only pinned, audited assets packaged with an optional module. Never load a grammar supplied by a workspace, silently fetch binaries or depend on VS Code’s internal grammar paths. Check binding compatibility, checksums, individual grammar licenses and notices. Cap memory and elapsed work, release trees and parsers on eviction, and terminate a stalled worker. Missing, incompatible and failed grammars must converge on the same safe fallback.

## Reproduce in an empty disposable folder

The tarball SHA-256 was `985684b2cfbe5e8f90499a9f36e37519887c7d4e2697d0457d0f1e923ce5184c`. Compare before extraction. No project dependency changes are needed.

```sh
npm pack @vscode/tree-sitter-wasm@0.3.1 --ignore-scripts
shasum -a 256 vscode-tree-sitter-wasm-0.3.1.tgz
tar -xzf vscode-tree-sitter-wasm-0.3.1.tgz
wc -c package/wasm/tree-sitter.js package/wasm/tree-sitter.wasm
```

Save the following as `probe.cjs` beside the extracted `package` directory. Run `node probe.cjs`.

```js
const { Parser, Language } = require('./package/wasm/tree-sitter.js');
const { statSync } = require('node:fs');
const cases = [
  ['python', 'def total(xs):\n    return sum(xs)', 'sum'],
  ['python', 'def total(xs):\n    return sum(xs', 'sum'],
  ['python', 'note = """first\nsum(xs)\nlast"""', 'sum'],
  ['go', 'package p\nfunc f() { /*\nprintln(x)\n*/ }', 'println'],
  ['go', 'package p\nfunc f() { println(x) }', 'println'],
  ['rust', 'fn f() { let msg = r#"add(x)"#; }', 'add'],
  ['rust', 'fn f() { let x = "🍎"; add(x); }', 'add'],
  ['rust', 'fn f() { let x = ; add(x); }', 'add'],
];
async function run() {
  await Parser.init();
  for (const [lang, src, word] of cases) {
    const path = './package/wasm/tree-sitter-' + lang + '.wasm';
    const parser = new Parser();
    parser.setLanguage(await Language.load(path));
    const tree = parser.parse(src);
    const at = src.indexOf(word);
    const types = [];
    for (let n = tree.rootNode.descendantForIndex(at); n; n = n.parent) types.push(n.type);
    console.log(lang, statSync(path).size, tree.rootNode.hasError, types.join(' / '));
    tree.delete();
    parser.delete();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
```
