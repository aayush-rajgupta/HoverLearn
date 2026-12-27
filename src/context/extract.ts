import { framework, meaningFor, Origin } from './meaning';
import { parse } from '@babel/parser';
import type { Identifier, Node } from '@babel/types';
import { sensitive } from '../security/privacyGuard';
import type { CodeContext, ContextProblem, Target } from './context';

// Never include paths, scoped packages or internal aliases in binding evidence.
function publicModule(name: string) {
  return /^(?:express|mongoose|react|node:[a-z_]+(?:\/promises)?)$/.test(name) ? name : '…';
}

interface Span {
  start: number;
  end: number;
}
interface Token extends Span {
  type: string | { label: string; keyword?: string };
}
type Located = Node & Span;
interface Binding extends Origin {
  name: string;
  text: string;
  start: number;
  end: number;
  scope: Span;
}

// Follow binding positions only. Object keys and default expressions are not bindings.
function* boundNames(node: Node): Generator<Identifier> {
  switch (node.type) {
    case 'Identifier':
      yield node;
      break;
    case 'AssignmentPattern':
      yield* boundNames(node.left);
      break;
    case 'RestElement':
      yield* boundNames(node.argument);
      break;
    case 'ArrayPattern':
      for (const item of node.elements) if (item) yield* boundNames(item);
      break;
    case 'ObjectPattern':
      for (const part of node.properties)
        yield* boundNames(part.type === 'RestElement' ? part.argument : part.value);
      break;
  }
}
function children(node: Node): Located[] {
  const found: Located[] = [];
  function add(item: unknown) {
    if (
      item &&
      typeof item === 'object' &&
      'type' in item &&
      'start' in item &&
      'end' in item &&
      typeof item.start === 'number' &&
      typeof item.end === 'number'
    )
      found.push(item as Located);
  }
  for (const [key, child] of Object.entries(node)) {
    if (
      [
        'tokens',
        'comments',
        'leadingComments',
        'innerComments',
        'trailingComments',
        'loc',
        'extra',
        'errors',
      ].includes(key)
    )
      continue;
    if (Array.isArray(child)) child.forEach(add);
    else add(child);
  }
  return found;
}
function contains(outer: Span, inner: Span) {
  return outer.start <= inner.start && outer.end >= inner.end;
}
function label(t: Token) {
  return typeof t.type === 'string' ? t.type : t.type.label;
}
const numeric = /^(?:num|bigint|decimal)$/;
const literal = /^(?:string|template|regexp|jsxText|invalidTemplate)$/;
const comment = /^Comment/;
const identifier = /^[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u;

export function indexSource(source: string, language: string) {
  try {
    return buildIndex(source, language);
  } catch (error) {
    // Never parse a selection in isolation. Starting at offset zero preserves
    // enclosing comment and literal boundaries, including template strings.
    const syntax: Extractor = (_, report) => {
      report?.('syntax');
      return undefined;
    };
    if (!(error instanceof SyntaxError) || !('pos' in error) || typeof error.pos !== 'number')
      return syntax;
    let start = source.lastIndexOf('\n', error.pos - 1) + 1;
    const newline = source.indexOf('\n', error.pos);
    let end = newline < 0 ? source.length : newline;
    // Only omit a failed line when it cannot contain a lexical delimiter.
    const unfinished = /^\s*(?:const|var|let)\s+[\w$]+\s*=\s*;?\s*$/;
    // Babel may point at the next declaration when an initializer is missing.
    if (start > 0 && !unfinished.test(source.slice(start, end))) {
      const previous = source.lastIndexOf('\n', start - 2) + 1;
      if (unfinished.test(source.slice(previous, start - 1))) {
        end = start - 1;
        start = previous;
      }
    }
    const omit = unfinished.test(source.slice(start, end));
    const boundary = Math.max(start, source.lastIndexOf(';', error.pos - 1) + 1);
    const candidate = omit
      ? source.slice(0, start) + ' '.repeat(end - start) + source.slice(end)
      : source.slice(0, boundary);
    try {
      if (!candidate.trim()) return syntax;
      const extract = buildIndex(candidate, language);
      const recover: Extractor = (target, report) =>
        (omit ? target.end <= start || target.start >= end : target.end <= boundary)
          ? extract(target, report)
          : syntax(target, report);
      return recover;
    } catch {
      return syntax;
    }
  }
}

type Extractor = (
  target: Target,
  report?: (problem: ContextProblem) => void,
) => CodeContext | undefined;

function doubles(call: Node | undefined) {
  if (call?.type !== 'CallExpression' && call?.type !== 'OptionalCallExpression') return false;
  const arrow = call.arguments[0];
  if (arrow?.type !== 'ArrowFunctionExpression' || arrow.async || arrow.params.length !== 1)
    return false;
  const param = arrow.params[0];
  const body = arrow.body;
  return (
    param?.type === 'Identifier' &&
    body.type === 'BinaryExpression' &&
    body.operator === '*' &&
    body.left.type === 'Identifier' &&
    body.left.name === param.name &&
    body.right.type === 'NumericLiteral' &&
    body.right.value === 2
  );
}

function buildIndex(source: string, language: string): Extractor {
  const jsx = language.endsWith('react') || language === 'javascript';
  const file = parse(source, {
    sourceType: 'unambiguous',
    errorRecovery: true,
    tokens: true,
    attachComment: false,
    allowReturnOutsideFunction: true,
    plugins: [
      'decorators-legacy',
      ...(jsx ? ['jsx' as const] : []),
      ...(language.startsWith('typescript') ? ['typescript' as const] : []),
    ],
  });
  // Recovery can otherwise absorb a valid import into a preceding unfinished initializer.
  const invalidImport = file.errors?.find((error) => error.reasonCode === 'UnsupportedImport');
  if (invalidImport) throw invalidImport;
  const tokens = file.tokens as Token[];
  const raw = (s: Span) => source.slice(s.start, s.end);
  const masked = source.split('');
  for (const token of tokens) {
    const kind = label(token);
    if (comment.test(kind) || literal.test(kind) || numeric.test(kind) || kind === '#!...') {
      if (comment.test(kind)) {
        for (let i = token.start; i < token.end; i++)
          if (!/[\r\n\u2028\u2029]/.test(source[i]!)) masked[i] = ' ';
      } else masked.fill(' ', token.start, token.end);
      if (kind === 'string' && token.end - token.start >= 2) {
        masked[token.start] = '"';
        masked[token.end - 1] = '"';
        if (token.end - token.start > 2) masked[token.start + 1] = '…';
      } else if ((literal.test(kind) || numeric.test(kind)) && token.end > token.start)
        masked[token.start] = '…';
    }
  }
  const safe = masked.join('');
  const piece = (s: Span) => safe.slice(s.start, s.end).replace(/\s+/g, ' ').trim();
  const assignments: Identifier[] = [];
  const mutations: Node[] = [];
  const prototypes = new Set<string>();
  const bindings = new Map<string, Binding[]>();
  function record(binding: Binding) {
    const existing = bindings.get(binding.name);
    if (existing) existing.push(binding);
    else bindings.set(binding.name, [binding]);
  }
  // Resolve each alias at its declaration site, even when a use site shadows its dependencies.
  function lookup(name: string, at: Span) {
    let match: Binding | undefined;
    for (const binding of bindings.get(name) ?? []) {
      if (!contains(binding.scope, at) || contains(binding, at)) continue;
      if (!match || contains(match.scope, binding.scope)) match = binding;
    }
    return match;
  }
  function trackWrite(member: Extract<Node, { type: 'MemberExpression' }>) {
    const key = member.property;
    if (member.computed && key.type === 'NumericLiteral') return;
    const name =
      key.type === 'Identifier' && !member.computed
        ? key.name
        : key.type === 'StringLiteral'
          ? key.value
          : undefined;
    // Unresolved computed properties may replace any method.
    if (
      !name ||
      /^(?:map|trim|populate|find.*|lean|limit|skip|sort|select|where|use|get|post|delete|put|patch|all|head|options|Router|model|Schema|prototype|__proto__)$/.test(
        name,
      )
    )
      mutations.push(member.object);
  }
  const root = file.program as Located;
  const pending: [Located, Span, Span][] = [[root, root, root]];
  while (pending.length) {
    const [node, scope, functionScope] = pending.pop()!;
    const add = (name: string, text: string, origin: Origin = {}) => {
      record({
        name,
        text: sensitive(text) ? '' : text,
        start: node.start,
        end: node.end,
        scope,
        ...origin,
      });
    };
    if (node.type === 'AssignmentExpression') {
      assignments.push(...boundNames(node.left));
      if (node.left.type === 'MemberExpression') trackWrite(node.left);
    }
    if (
      ((node.type === 'UnaryExpression' && node.operator === 'delete') ||
        node.type === 'UpdateExpression') &&
      node.argument.type === 'MemberExpression'
    )
      trackWrite(node.argument);
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      node.callee.object.type === 'Identifier' &&
      ['Object', 'Reflect'].includes(node.callee.object.name) &&
      node.callee.property.type === 'Identifier' &&
      ['assign', 'defineProperty', 'defineProperties', 'set', 'setPrototypeOf'].includes(
        node.callee.property.name,
      ) &&
      node.arguments[0]
    )
      mutations.push(node.arguments[0]);
    if ((node.type === 'FunctionExpression' || node.type === 'ClassExpression') && node.id) {
      record({
        name: node.id.name,
        text: '',
        scope: node,
        start: node.id.start!,
        end: node.id.end!,
      });
    }
    if (node.type === 'CatchClause' && node.param) {
      for (const id of boundNames(node.param))
        record({ name: id.name, text: '', scope: node, start: id.start!, end: id.end! });
    }
    let innerFunction = functionScope;
    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression' ||
      node.type === 'ObjectMethod' ||
      node.type === 'ClassMethod' ||
      node.type === 'ClassPrivateMethod'
    ) {
      innerFunction = node;
      for (const param of node.params) {
        for (const id of boundNames(param))
          record({
            name: id.name,
            text: '',
            annotation:
              id.typeAnnotation?.type === 'TSTypeAnnotation'
                ? id.typeAnnotation.typeAnnotation
                : undefined,
            start: id.start!,
            end: id.end!,
            scope: node,
            parameterOf: node,
          });
      }
    }
    if (node.type === 'ImportDeclaration') {
      for (const spec of node.specifiers) {
        const name =
          spec.type === 'ImportSpecifier' && spec.imported.type === 'Identifier'
            ? spec.imported.name
            : 'default';
        const imported = framework(node.source.value, name);
        add(
          spec.local.name,
          'import ' + piece(spec as Located) + ' from ' + publicModule(node.source.value),
          {
            imported,
          },
        );
      }
    } else if (node.type === 'VariableDeclarator') {
      if (node.id.type !== 'Identifier') for (const id of boundNames(node.id)) add(id.name, '');
      const value = node.init;
      const mod =
        value?.type === 'CallExpression' &&
        value.callee.type === 'Identifier' &&
        value.callee.name === 'require'
          ? value.arguments[0]
          : undefined;
      if (
        mod?.type === 'StringLiteral' &&
        /^(?:node:)?[\w@./-]{1,100}$/.test(mod.value) &&
        !mod.value.startsWith('/')
      ) {
        const text = piece(node.id as Located) + ' = require(' + publicModule(mod.value) + ')';
        if (node.id.type === 'Identifier')
          add(node.id.name, text, { imported: framework(mod.value) });
        if (node.id.type === 'ObjectPattern')
          for (const part of node.id.properties) {
            if (
              part.type === 'ObjectProperty' &&
              !part.computed &&
              part.key.type === 'Identifier' &&
              part.value.type === 'Identifier'
            )
              add(part.value.name, text, { imported: framework(mod.value, part.key.name) });
          }
      } else if (node.id.type === 'Identifier') {
        const header = piece({
          start: node.start,
          end: Math.min(node.start + 130, node.end),
        }).split('{')[0]!;
        add(node.id.name, header, {
          value,
          annotation:
            node.id.typeAnnotation?.type === 'TSTypeAnnotation'
              ? node.id.typeAnnotation.typeAnnotation
              : undefined,
        });
      }
    } else if (
      (node.type === 'FunctionDeclaration' ||
        node.type === 'ClassDeclaration' ||
        node.type === 'TSInterfaceDeclaration' ||
        node.type === 'TSTypeAliasDeclaration') &&
      node.id
    ) {
      add(
        node.id.name,
        piece({ start: node.start, end: Math.min(node.end, node.start + 140) }).split('{')[0]!,
      );
    }
    const innerScope =
      node.type === 'VariableDeclaration' && node.kind === 'var'
        ? functionScope
        : [
              'BlockStatement',
              'ForStatement',
              'ForOfStatement',
              'ForInStatement',
              'SwitchStatement',
              'StaticBlock',
            ].includes(node.type)
          ? node
          : scope;
    for (const child of children(node))
      pending.push([child, innerScope, node.type === 'StaticBlock' ? node : innerFunction]);
  }

  // A direct property write can replace a built-in or framework method.
  // Follow aliases before invalidating their origins.
  const changed = new Set<Binding>();
  for (const receiver of mutations) {
    if (
      receiver.type === 'MemberExpression' &&
      receiver.object.type === 'Identifier' &&
      receiver.property.type === 'Identifier' &&
      receiver.property.name === 'prototype'
    )
      prototypes.add(receiver.object.name);
    let value: Node | null | undefined = receiver;
    while (value?.type === 'Identifier') {
      const binding = lookup(value.name, value as Located);
      if (!binding || changed.has(binding)) break;
      changed.add(binding);
      value = binding.value;
    }
  }
  // Without control-flow analysis a reassigned binding no longer proves an origin.
  for (const id of assignments) {
    const binding = lookup(id.name, id as Located);
    if (binding) changed.add(binding);
  }
  for (const binding of changed) {
    binding.text = '';
    delete binding.value;
    delete binding.parameterOf;
    delete binding.annotation;
    delete binding.imported;
  }
  return function extract(target, report) {
    const fail = (reason: ContextProblem) => {
      report?.(reason);
      return undefined;
    };
    const { start, end, maxContextSize: limit } = target;
    if (start < 0 || end <= start || end > source.length) return fail('target');
    if (end - start > limit) return fail('limit');
    if (sensitive(raw(target))) return fail('sensitive');
    const token = tokens.find((t) => t.start <= start && t.end > start);
    // A selected identifier benefits from exactly the same local evidence as a hover.
    const selection =
      target.selection &&
      !(
        token?.start === start &&
        token.end === end &&
        identifier.test(raw(target)) &&
        !comment.test(label(token)) &&
        !literal.test(label(token))
      );
    let role = 'selected code';
    let symbol = 'selection';
    let optInText = false;
    if (!selection) {
      if (!token) return fail('target');
      const kind = label(token);
      symbol = raw(target);
      if (!identifier.test(symbol) || symbol.length > 90) return fail('target');
      if (comment.test(kind) || literal.test(kind)) {
        if (comment.test(kind) ? !target.includeComments : !target.includeStringLiterals)
          return fail('masked');
        if (
          token.end - token.start > 2000 ||
          /\d/.test(raw(token)) ||
          sensitive(raw(token)) ||
          sensitive(source.slice(Math.max(0, token.start - 80), token.end))
        )
          return fail('sensitive');
        role = comment.test(kind) ? 'comment' : 'string literal';
        optInText = true;
      } else {
        if (token.start !== start || token.end !== end) return fail('target');
        const isKeyword =
          (typeof token.type === 'object' && !!token.type.keyword) ||
          /^(?:async|await|of|as|type|interface|implements|readonly|declare|satisfies|keyof|infer|namespace|abstract|private|protected|public|static)$/.test(
            symbol,
          );

        role = isKeyword ? 'keyword' : 'identifier';
      }
    }
    if (
      tokens.some(
        (t) => literal.test(label(t)) && t.start < end && t.end > start && sensitive(raw(t)),
      )
    )
      return fail('sensitive');
    const path: Located[] = [];
    let current: Located | undefined = file.program as Located;
    while (current) {
      path.push(current);
      current = children(current).find((n) => contains(n, target));
    }
    const enclosing: string[] = [];
    let local: Span = target;
    let capturedObject = false;
    for (const node of path.reverse()) {
      if (!selection && !optInText) {
        if (
          (node.type === 'ObjectProperty' || node.type === 'ObjectMethod') &&
          contains(node.key as Located, target)
        )
          role = 'object property';
        if (
          (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') &&
          contains(node.property as Located, target)
        )
          role = 'member';
        if (
          (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') &&
          node.callee.end === end
        )
          role = 'method or function call';
      }
      if (enclosing.length < 4 || node.type === 'NewExpression') {
        let name = '';
        if (node.type === 'NewExpression' || node.type === 'CallExpression')
          name =
            (node.type === 'NewExpression' ? 'new ' : '') + piece(node.callee as Located) + '(…)';
        if (node.type === 'ObjectProperty') name = piece(node.key as Located) + ':';
        if (node.type === 'VariableDeclarator') name = piece(node.id as Located) + ' =';
        if (node.type === 'FunctionDeclaration') name = 'function ' + (node.id?.name ?? '');
        if (name && name.length <= 80) enclosing.unshift(name);
      }
      if (
        !selection &&
        !capturedObject &&
        node.end - node.start <= Math.min(600, limit / 2) &&
        [
          'ObjectProperty',
          'ObjectExpression',
          'MemberExpression',
          'OptionalMemberExpression',
          'CallExpression',
          'OptionalCallExpression',
          'NewExpression',
          'VariableDeclarator',
          'ReturnStatement',
          'BinaryExpression',
          'TSTypeAnnotation',
          'TSPropertySignature',
          'JSXOpeningElement',
          'AssignmentExpression',
          'AwaitExpression',
          'ImportSpecifier',
        ].includes(node.type)
      ) {
        if (local === target || (local.end - local.start < 90 && node.end - node.start < 250))
          local = node;
        if (role === 'object property' && node.type === 'ObjectExpression') capturedObject = true;
      }
    }
    if (role === 'keyword' && !target.includeKeywords) return fail('target');
    // Line breaks can change JavaScript control flow, including return statements.
    let snippet = selection
      ? safe
          .slice(start, end)
          .replace(/[^\S\r\n\u2028\u2029]+/g, ' ')
          .trim()
      : piece(local);
    if (!selection && local === target && !optInText) {
      const from = Math.max(source.lastIndexOf('\n', start - 1) + 1, start - 85);
      const next = source.indexOf('\n', end);
      snippet = piece({ start: from, end: Math.min(next < 0 ? source.length : next, end + 110) });
    }
    if (optInText && token)
      snippet = source.slice(Math.max(token.start, start - 60), Math.min(token.end, end + 60));
    // Even a short file can consist of a single expression.
    if (!selection && snippet === source.trim()) {
      if (symbol === snippet && !target.selection) return;
      snippet = symbol;
    }
    if (!snippet || (selection && !snippet.replace(/[\s"…]/g, ''))) return fail('masked');
    if (sensitive(snippet) || sensitive(enclosing.join(' '))) return fail('sensitive');
    const evidence: string[] = [];
    // Resolve the narrowest visible declaration before considering its dependencies.
    const names = (text: string) => new Set(text.match(/[\w$]+/g));
    const include = (name: string, at: Span, depth: number) => {
      if (evidence.length >= 5) return;
      const binding = lookup(name, at);
      if (
        !binding?.text ||
        binding.text.length > 180 ||
        contains(local, binding) ||
        evidence.includes(binding.text)
      )
        return;
      evidence.push(binding.text);
      if (depth && !binding.imported)
        for (const dependency of names(binding.text))
          if (dependency !== name) include(dependency, binding, depth - 1);
    };
    for (const name of names(snippet + ' ' + enclosing.join(' '))) include(name, target, 1);
    const meaning =
      selection || optInText
        ? undefined
        : meaningFor(symbol, role, path, (name, node) => lookup(name, node as Located), prototypes);
    const property = path[1];
    const trimEnabled =
      meaning === 'schema option' &&
      symbol === 'trim' &&
      property?.type === 'ObjectProperty' &&
      property.value.type === 'BooleanLiteral'
        ? property.value.value
        : undefined;
    const complex =
      selection &&
      (snippet.length > 150 ||
        /[\r\n]/.test(raw(target).trim()) ||
        /\b(?:class|function|if|while|switch|for|try)\b|=>\s*\{|^\{|;\s*\S/.test(snippet));
    const context: CodeContext = {
      mode: target.selection ? (complex ? 'walkthrough' : 'explicit') : undefined,
      language,
      symbol,
      role,
      meaning,
      trimEnabled,
      mapDoubles: meaning === 'array map' && doubles(path[2]) ? true : undefined,
      enclosing,
      evidence,
      snippet,
    };
    while (JSON.stringify(context).length > limit && evidence.length) evidence.pop();
    while (JSON.stringify(context).length > limit && enclosing.length) enclosing.shift();
    const payload = JSON.stringify(context);
    if (payload.length > limit) return fail('limit');
    if (sensitive(payload)) return fail('sensitive');
    return context;
  };
}
