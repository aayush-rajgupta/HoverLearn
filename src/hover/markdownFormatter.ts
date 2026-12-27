import * as vscode from 'vscode';
import type { CodeContext } from '../context/context';
import type { Explanation } from '../ai/response';

export const formatterVersion = 'structured-v3';
const titles: Record<string, string> = { mongoose: 'Mongoose', express: 'Express', react: 'React' };
function heading(source: CodeContext, answer: Explanation) {
  const language = source.language.startsWith('typescript') ? 'TypeScript' : 'JavaScript';
  const schema =
    source.role === 'object property' &&
    source.evidence.some((s) => /(?:from mongoose$|require\(mongoose\)$)/.test(s)) &&
    source.enclosing.some((s) => {
      const ctor = s.replace(/^new /, '').split('(')[0];
      return (
        ctor?.endsWith('.Schema') ||
        ctor === 'Schema' ||
        source.evidence.some((line) => line === 'import Schema as ' + ctor + ' from mongoose')
      );
    });
  const library = schema
    ? 'Mongoose'
    : Object.hasOwn(titles, answer.library)
      ? titles[answer.library]
      : answer.library || language;
  const option =
    schema &&
    /^(?:trim|timestamps|required|type|default|unique|index|lowercase|uppercase|enum|validate|min|max|match|immutable|select)$/.test(
      source.symbol,
    );
  const role = option ? 'Schema option' : answer.context || source.role;
  // Never copy a model-generated type or duplicate ordinary language-service signatures.
  const known =
    schema && source.symbol === 'trim' && /\btrim\s*:\s*(?:true|false)\b/.test(source.snippet);
  return {
    symbol:
      source.role === 'selected code' ? 'Selection' : source.symbol + (known ? ': boolean' : ''),
    context: library + ' · ' + role.charAt(0).toUpperCase() + role.slice(1),
  };
}

function prose(md: vscode.MarkdownString, text: string) {
  // Only balanced short spans get inline code. No arbitrary model Markdown is interpreted.
  const parts = text.split(/`([^`\n]{1,42})`/g);
  parts.forEach((part, index) => {
    if (index % 2 === 1 && part.trim()) md.appendMarkdown('`' + part.trim() + '`');
    else md.appendText(part.replaceAll('`', ''));
  });
  md.value = md.value.replaceAll('&nbsp;', ' ');
}

export function formatExplanation(source: CodeContext, answer: Explanation, provider: string) {
  const md = new vscode.MarkdownString();
  md.isTrusted = false;
  md.supportHtml = false;
  const title = heading(source, answer);
  md.appendMarkdown('`' + title.symbol + '`\n\n');
  md.appendText(title.context);
  md.appendMarkdown('\n\n---\n\n');
  prose(md, answer.explanation);
  if (answer.example) {
    md.appendMarkdown('\n\n**Example**\n\n');
    md.appendCodeblock(
      answer.example,
      ['javascript', 'typescript', 'javascriptreact', 'typescriptreact'].includes(source.language)
        ? source.language
        : 'javascript',
    );
  }
  md.appendMarkdown('\n\n---\n\n*HoverLearn · ');
  md.appendText(provider);
  md.appendMarkdown('*');
  return md;
}
