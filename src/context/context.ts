export interface Target {
  start: number;
  end: number;
  selection: boolean;
  includeComments: boolean;
  includeKeywords: boolean;
  includeStringLiterals: boolean;
  maxContextSize: number;
}
export interface CodeContext {
  language: string;
  symbol: string;
  mode?: 'explicit' | 'walkthrough';
  role: string;
  meaning?: ReturnType<typeof import('./meaning').meaningFor>;
  trimEnabled?: boolean;
  enclosing: string[];
  evidence: string[];
  snippet: string;
}
export interface ParseRequest {
  id: number;
  revision: number;
  source?: string;
  language: string;
  target: Target;
}
export interface ParseResponse {
  id: number;
  context?: CodeContext;
}
