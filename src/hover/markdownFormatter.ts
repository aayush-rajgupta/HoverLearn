import * as vscode from 'vscode';

export function formatExplanation(text: string) {
  const md = new vscode.MarkdownString('**HoverLearn** · AI\n\n');
  md.isTrusted = false;
  md.supportHtml = false;
  const clean = text.replace(/(?!\n)[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim();
  const [body, example] = clean.split(/\n\s*Example:\s*/i, 2);
  md.appendText(body ?? '');
  if (example) {
    md.appendMarkdown('\n\n**Example**\n\n');
    md.appendText(example);
  }
  // VS Code escapes spaces as nonbreaking entities. Restore normal word wrapping.
  md.value = md.value.replaceAll('&nbsp;', ' ');
  return md;
}
