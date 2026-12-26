import type { CodeContext } from '../context/context';
import { ExplanationError } from './provider';

export interface Explanation {
  library: string;
  context: string;
  explanation: string;
  example: string;
}

const unsafe =
  /(?:[\p{Cc}\p{Cf}]|<\/?[a-z][^>]*>|(?:https?|command|javascript|data|file|vscode):|\]\s*\(|www\.)/iu;
function unfence(text: string) {
  return text
    .trim()
    .replace(/^```(?:json|js|ts|javascript|typescript|jsx|tsx)?\s*\n([\s\S]*?)\n```$/i, '$1')
    .trim();
}

function exampleFor(value: unknown, source: string) {
  if (typeof value !== 'string') return '';
  const example = unfence(value)
    .replace(/^Example:\s*/i, '')
    .replace(/^`([^`\n]+)`$/, '$1')
    .replace(/^`([^`]+)`\s*(?:→|->)\s*`([^`]+)`$/, '$1 → $2')
    .trim();
  const lines = example.split(/\r?\n/);
  if (
    lines.length > 3 ||
    lines.some((line) => line.length > 54 || unsafe.test(line) || /```|~~~/.test(line))
  )
    return '';
  const normalize = (s: string) => s.replace(/[\s;]+/g, '');
  const code = normalize(example);
  const snippet = normalize(source);
  if (!code || snippet.includes(code) || (snippet.length >= 10 && code.includes(snippet)))
    return '';
  return lines.join('\n');
}

// Validate before the response can enter the shared cache. Optional fields fail independently.
export function parseResponse(raw: string, source: CodeContext): Explanation {
  if (raw.length > 2000) throw new ExplanationError('invalid');
  let data: unknown;
  try {
    data = JSON.parse(unfence(raw));
  } catch {
    throw new ExplanationError('invalid');
  }
  if (
    !data ||
    typeof data !== 'object' ||
    !('explanation' in data) ||
    typeof data.explanation !== 'string'
  )
    throw new ExplanationError('invalid');
  const explanation = data.explanation
    .replace(/`{3}(?:typescript|javascript|ts|js)?\s*([^`]+?)\s*`{3}/gi, '`$1`')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:sure[!,.]?\s+|here(?:'s| is) (?:a |the )?(?:brief |short )?explanation:\s*|explanation:\s*)+/i,
      '',
    )
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
  if (
    !explanation ||
    explanation.length > 500 ||
    unsafe.test(explanation) ||
    /\S{65}/u.test(explanation)
  )
    throw new ExplanationError('invalid');
  const name = 'library' in data && typeof data.library === 'string' ? data.library.trim() : '';
  const library =
    /^@?[\w./-]{1,30}$/.test(name) &&
    source.evidence.some(
      (line) => line.endsWith(' from ' + name) || line.endsWith('require(' + name + ')'),
    )
      ? name
      : '';
  const context =
    'context' in data &&
    typeof data.context === 'string' &&
    /^[a-z][a-z -]{1,30}$/i.test(data.context)
      ? data.context.trim()
      : '';
  return {
    library,
    context,
    explanation,
    example: exampleFor('example' in data ? data.example : '', source.snippet),
  };
}
