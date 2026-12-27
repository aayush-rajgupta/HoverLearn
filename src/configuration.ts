import * as vscode from 'vscode';
import type { Detail } from './ai/prompt';
export const languages = ['javascript', 'typescript', 'javascriptreact', 'typescriptreact'];
export interface Options {
  walkthroughView: 'panel' | 'text';
  enabled: boolean;
  excludedPaths: string[];
  languages: string[];
  detailLevel: Detail;
  hoverDelay: number;
  cacheSize: number;
  cacheExpiration: number;
  rateLimit: number;
  maxContextSize: number;
  requestTimeout: number;
  includeComments: boolean;
  includeKeywords: boolean;
  includeStringLiterals: boolean;
}

export function configuration(): Options {
  const settings = vscode.workspace.getConfiguration('hoverlearn');
  // Only user preferences may authorize or expand automatic transmission.
  function read<T>(key: string, fallback: T): T {
    const setting = settings.inspect<T>(key);
    const value = setting?.globalValue ?? setting?.defaultValue;
    return typeof value === typeof fallback ? (value as T) : fallback;
  }
  function number(key: string, fallback: number, low: number, high: number) {
    const value = read<number>(key, fallback);
    return Number.isInteger(value) ? Math.min(high, Math.max(low, value)) : fallback;
  }
  const detail = read<string>('detailLevel', 'concise');
  const excluded = read<string[]>('excludedPaths', []);
  const ids = read('languages', languages);
  return {
    excludedPaths: Array.isArray(excluded)
      ? excluded.filter((v) => typeof v === 'string' && v.trim())
      : [],
    walkthroughView: read<string>('walkthroughView', 'panel') === 'text' ? 'text' : 'panel',
    enabled: read('enabled', false),
    languages: Array.isArray(ids) ? languages.filter((id) => ids.includes(id)) : [],
    detailLevel: detail === 'balanced' || detail === 'detailed' ? detail : 'concise',
    hoverDelay: number('hoverDelay', 60, 0, 3000),
    cacheSize: number('cacheSize', 300, 0, 2000),
    cacheExpiration: number('cacheExpiration', 30, 1, 1440),
    rateLimit: number('rateLimit', 10, 1, 60),
    maxContextSize: number('maxContextSize', 2000, 300, 8000),
    requestTimeout: number('requestTimeout', 15000, 1000, 60000),
    includeComments: read('includeComments', false),
    includeKeywords: read('includeKeywords', true),
    includeStringLiterals: read('includeStringLiterals', false),
  };
}
