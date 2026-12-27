import { framework, meaningFor, Origin } from './meaning';
import { parse } from '@babel/parser';
import type { Identifier, Node } from '@babel/types';
import { sensitive } from '../security/privacyGuard';
import type { CodeContext, Target } from './context';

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
const literal = /^(?:string|template|regexp|jsxText|invalidTemplate)$/;
const comment = /^Comment/;
const identifier = /^[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u;

export function indexSource(source: string, language: string) {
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
  const tokens = file.tokens as Token[];
  const raw = (s: Span) => source.slice(s.start, s.end);
  const masked = source.split('');
  for (const token of tokens) {
    const kind = label(token);
    if (comment.test(kind) || literal.test(kind) || kind === '#!...') {
      if (comment.test(kind)) {
        for (let i = token.start; i < token.end; i++)
          if (!/[\r\n\u2028\u2029]/.test(source[i]!)) masked[i] = ' ';
      } else masked.fill(' ', token.start, token.end);
      if (kind === 'string' && token.end - token.start >= 2) {
        masked[token.start] = '"';
        masked[token.end - 1] = '"';
        if (token.end - token.start > 2) masked[token.start + 1] = '…';
      } else if (literal.test(kind) && token.end > token.start) masked[token.start] = '…';
    }
  }
  const safe = masked.join('');
  const piece = (s: Span) => safe.slice(s.start, s.end).replace(/\s+/g, ' ').trim();
  const assignments: Identifier[] = [];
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
  const pending: [Located, Span][] = [[file.program as Located, { start: 0, end: source.length }]];
  while (pending.length) {
    const [node, scope] = pending.pop()!;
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
    if (node.type === 'AssignmentExpression') assignments.push(...boundNames(node.left));
    if (node.type === 'CatchClause' && node.param) {
      for (const id of boundNames(node.param))
        record({ name: id.name, text: '', scope: node, start: id.start!, end: id.end! });
    }
    if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression' ||
      node.type === 'ObjectMethod' ||
      node.type === 'ClassMethod'
    ) {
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
    if (
      node.type === 'ImportDeclaration' &&
      /^(?:node:)?[\w@./-]{1,100}$/.test(node.source.value) &&
      !node.source.value.startsWith('/')
    ) {
      for (const spec of node.specifiers) {
        const name =
          spec.type === 'ImportSpecifier' && spec.imported.type === 'Identifier'
            ? spec.imported.name
            : 'default';
        const imported = framework(node.source.value, name);
        add(spec.local.name, 'import ' + piece(spec as Located) + ' from ' + node.source.value, {
          imported,
        });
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
        const text = piece(node.id as Located) + ' = require(' + mod.value + ')';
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
    for (const child of children(node))
      pending.push([child, node.type === 'BlockStatement' ? node : scope]);
  }

  // Without control-flow analysis a reassigned binding no longer proves an origin.
  for (const id of assignments) {
    const binding = lookup(id.name, id as Located);
    if (binding) {
      binding.text = '';
      delete binding.value;
      delete binding.parameterOf;
      delete binding.annotation;
      delete binding.imported;
    }
  }
  return function extract(target: Target): CodeContext | undefined {
    const { start, end, maxContextSize: limit } = target;
    if (
      start < 0 ||
      end <= start ||
      end > source.length ||
      end - start > limit ||
      sensitive(raw(target))
    )
      return;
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
      if (!token) return;
      const kind = label(token);
      symbol = raw(target);
      if (!identifier.test(symbol) || symbol.length > 90) return;
      if (comment.test(kind) || literal.test(kind)) {
        if (comment.test(kind) ? !target.includeComments : !target.includeStringLiterals) return;
        if (
          token.end - token.start > 2000 ||
          sensitive(raw(token)) ||
          sensitive(source.slice(Math.max(0, token.start - 80), token.end))
        )
          return;
        role = comment.test(kind) ? 'comment' : 'string literal';
        optInText = true;
      } else {
        if (token.start !== start || token.end !== end) return;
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
      return;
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
    if (role === 'keyword' && !target.includeKeywords) return;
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
    if (!snippet || sensitive(snippet) || sensitive(enclosing.join(' '))) return;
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
        : meaningFor(symbol, role, path, (name, node) => lookup(name, node as Located));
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
      enclosing,
      evidence,
      snippet,
    };
    while (JSON.stringify(context).length > limit && evidence.length) evidence.pop();
    while (JSON.stringify(context).length > limit && enclosing.length) enclosing.shift();
    const payload = JSON.stringify(context);
    if (payload.length > limit || sensitive(payload)) return;
    return context;
  };
}
