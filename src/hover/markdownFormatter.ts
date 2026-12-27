import * as vscode from 'vscode';
import type { CodeContext } from '../context/context';
import type { Explanation } from '../ai/response';

export const formatterVersion = 'structured-v4';
const titles: Record<string, string> = { mongoose: 'Mongoose', express: 'Express', react: 'React' };
function heading(source: CodeContext, answer: Explanation) {
  const language = source.language.startsWith('typescript') ? 'TypeScript' : 'JavaScript';
  let library = Object.hasOwn(titles, answer.library)
    ? titles[answer.library]
    : answer.library || language;
  let role = answer.context || source.role;
  if (source.meaning) {
    library = language;
    role = source.role;
    switch (source.meaning) {
      case 'schema option':
      case 'schema field':
        library = 'Mongoose';
        role = source.meaning;
        break;
      case 'express next':
        library = 'Express';
        role = 'Middleware';
        break;
      case 'mongoose populate':
        library = 'Mongoose';
        role = 'Population';
        break;
      case 'array map':
        role = 'Array method';
        break;
      case 'string trim':
        role = 'String method';
        break;
      case 'map constructor':
      case 'constructor':
        role = 'Constructor';
        break;
    }
  }
  const known =
    source.meaning === 'schema option' &&
    source.symbol === 'trim' &&
    /\btrim\s*:\s*(?:true|false)\b/.test(source.snippet);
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
  md.appendMarkdown('`' + title.symbol + '` · ');
  md.appendText(title.context);
  md.appendMarkdown('\n\n');
  prose(md, answer.explanation);
  if (answer.example) {
    md.appendMarkdown('\n\n**Example**\n');
    md.appendCodeblock(
      answer.example,
      ['javascript', 'typescript', 'javascriptreact', 'typescriptreact'].includes(source.language)
        ? source.language
        : 'javascript',
    );
  }
  md.appendMarkdown((answer.example ? '\n' : '\n\n') + '*HoverLearn · ');
  md.appendText(provider);
  md.appendMarkdown('*');
  return md;
}
