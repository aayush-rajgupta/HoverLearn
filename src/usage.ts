import { createHash } from 'node:crypto';
import * as vscode from 'vscode';
import { ExplanationError } from './ai/provider';

// Standard text rates in USD per million tokens. See PROVIDERS.md for sources.
// Exact identifiers only. Never charge Copilot at an OpenAI API price.
const prices = new Map<string, [number, number]>([
  ['openai/gpt-4o-mini', [0.15, 0.6]],
  ['openai/gpt-4.1-mini', [0.4, 1.6]],
  ['gemini/gemini-2.5-flash-lite', [0.1, 0.4]],
  ['groq/openai/gpt-oss-120b', [0.33, 0.71]],
  ['groq/openai/gpt-oss-20b', [0.17, 0.36]],
]);
const empty = () => ({
  requests: 0,
  hits: 0,
  input: 0,
  output: 0,
  estInput: 0,
  estOutput: 0,
  cost: 0,
  unpriced: 0,
  incomplete: 0,
});
type Totals = ReturnType<typeof empty>;
type Row = Totals & { day: string; provider: string; model: string };
interface Limits {
  daily: number;
  monthly: number;
  warn: number;
}
export function summary(rows: Row[]) {
  const total = empty();
  for (const row of rows)
    for (const key of Object.keys(total) as (keyof Totals)[]) total[key] += row[key];
  return total;
}
function localDay() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 10000000
    ? value
    : undefined;
}
function label(provider: string, model: string) {
  if (
    prices.has(provider + '/' + model) ||
    (provider === 'copilot' &&
      ['gpt-4o-mini', 'gpt-4.1-mini', 'GPT-4o mini', 'GPT-4.1 mini'].includes(model))
  )
    return model;
  return (
    'Model ' +
    createHash('sha256')
      .update(provider + '/' + model)
      .digest('hex')
      .slice(0, 10)
  );
}
export class Usage {
  private epoch = 0;
  private readonly aliases = new Map<string, string>();
  display(row: Row) {
    return row.provider + ' · ' + (this.aliases.get(row.provider + '/' + row.model) ?? row.model);
  }
  constructor(
    private read: () => Row[],
    private write: (rows: Row[]) => void,
    private limits: () => Limits,
    private warn: (message: string) => void,
    private today = localDay,
  ) {}
  history() {
    return this.read().map((row) => ({ ...row }));
  }
  reset() {
    this.epoch++;
    this.aliases.clear();
    this.write([]);
  }
  private change(provider: string, model: string, day: string, update: (row: Row) => void) {
    const rows = this.history().filter((r) => Date.parse(day) - Date.parse(r.day) < 90 * 86400000);
    let row = rows.find((r) => r.day === day && r.provider === provider && r.model === model);
    if (!row) {
      row = { day, provider, model, ...empty() };
      rows.push(row);
    }
    update(row);
    this.write(rows);
  }
  cache(provider: string, model: string) {
    this.change(provider, label(provider, model), this.today(), (row) => row.hits++);
  }
  begin(provider: string, model: string, prompt: string) {
    const day = this.today(),
      epoch = this.epoch,
      rows = this.history(),
      limits = this.limits();
    const periods = [
      ['daily', day, limits.daily],
      ['monthly', day.slice(0, 7), limits.monthly],
    ] as const;
    const alerts: string[] = [];
    for (const [period, prefix, limit] of periods) {
      if (!limit) continue;
      const used = summary(rows.filter((r) => r.day.startsWith(prefix))).requests;
      if (used >= limit) throw new ExplanationError('limit');
      if (used + 1 === Math.ceil((limit * limits.warn) / 100) || used + 1 === limit)
        alerts.push(period + ' ' + (used + 1) + '/' + limit);
    }
    const id = label(provider, model);
    if (id !== model && /^[a-zA-Z0-9][a-zA-Z0-9_/:. +()-]{0,99}$/.test(model))
      this.aliases.set(provider + '/' + id, model);
    const rate = prices.get(provider + '/' + model);
    const estimate = Math.ceil(prompt.length / 4);
    this.change(provider, id, day, (row) => {
      row.requests++;
      row.estInput += estimate;
      row.incomplete++;
      row.unpriced++;
    });
    if (alerts.length) this.warn('HoverLearn usage · ' + alerts.join(' · '));
    let done = false;
    return (answer: string, input?: unknown, output?: unknown, reportedCost?: unknown) => {
      if (done || epoch !== this.epoch) return;
      done = true;
      const actualIn = count(input),
        actualOut = count(output);
      const cost =
        provider === 'openrouter' &&
        typeof reportedCost === 'number' &&
        Number.isFinite(reportedCost) &&
        reportedCost >= 0 &&
        reportedCost < 10000
          ? reportedCost
          : rate
            ? ((actualIn ?? estimate) * rate[0] +
                (actualOut ?? Math.ceil(answer.length / 4)) * rate[1]) /
              1000000
            : undefined;
      this.change(provider, id, day, (row) => {
        row.incomplete--;
        if (actualIn !== undefined) {
          row.estInput -= estimate;
          row.input += actualIn;
        }
        if (actualOut !== undefined) row.output += actualOut;
        else row.estOutput += Math.ceil(answer.length / 4);
        if (cost !== undefined) {
          row.unpriced--;
          row.cost += cost;
        }
      });
    };
  }
}
export function localUsage(context: vscode.ExtensionContext) {
  const key = 'usage.v1';
  const settings = () => {
    const get = (name: string, fallback: number, min: number, max: number) => {
      const n = vscode.workspace.getConfiguration('hoverlearn').inspect<number>(name)?.globalValue;
      return n !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
    };
    return {
      daily: get('dailyRequestLimit', 0, 0, 1000000),
      monthly: get('monthlyRequestLimit', 0, 0, 1000000),
      warn: get('usageWarningPercent', 80, 1, 100),
    };
  };
  const warn = (text: string) =>
    void vscode.window.showWarningMessage(text, 'View Usage').then((choice) => {
      if (choice) void vscode.commands.executeCommand('hoverlearn.usage');
    });
  const usage = new Usage(
    () => context.globalState.get<Row[]>(key, []),
    (rows) => {
      void context.globalState
        .update(key, rows)
        .then(undefined, () => warn('HoverLearn could not save local usage.'));
    },
    settings,
    warn,
  );
  async function reset() {
    if (
      await vscode.window.showWarningMessage(
        'Erase local HoverLearn usage history and restart usage limits?',
        { modal: true },
        'Reset Usage',
      )
    )
      usage.reset();
  }
  async function show() {
    const day = localDay(),
      month = day.slice(0, 7),
      rows = usage.history(),
      limits = settings();
    const items: (vscode.QuickPickItem & { run?: () => void })[] = [];
    const add = (label: string, total: Totals, limit = 0) => {
      const { requests, hits, input, estInput, output, estOutput, cost, unpriced, incomplete } =
        total;
      const money =
        unpriced === requests
          ? 'Price unavailable'
          : '≈ $' + cost.toFixed(6) + (unpriced ? ' partial' : '');
      items.push({
        label,
        description:
          requests +
          (limit ? ' / ' + limit : '') +
          ' requests · ' +
          hits +
          ' cache hits · ' +
          money,
        detail:
          'In ' +
          input +
          ' actual + ' +
          estInput +
          ' est.  ·  Out ' +
          output +
          ' actual + ' +
          estOutput +
          ' est.' +
          (incomplete ? ' · ' + incomplete + ' unfinished' : ''),
      });
    };
    const group = (title: string, prefix: string, limit: number) => {
      const subset = rows.filter((r) => r.day.startsWith(prefix));
      add(title, summary(subset), limit);
      const groups = new Map<string, Row[]>();
      for (const row of subset) {
        const key = row.provider + '/' + row.model;
        const entries = groups.get(key) ?? [];
        entries.push(row);
        groups.set(key, entries);
      }
      for (const entries of groups.values())
        add('  ' + usage.display(entries[0]!), summary(entries));
    };
    group('Today', day, limits.daily);
    group('This month', month, limits.monthly);
    items.push(
      {
        label: 'Usage limits and warnings',
        run: () =>
          void vscode.commands.executeCommand(
            'workbench.action.openSettings',
            '@ext:shivamrawat.hoverlearn usage',
          ),
      },
      { label: 'Reset local history…', run: () => void reset() },
    );
    for (const m of [...new Set(rows.map((r) => r.day.slice(0, 7)))].sort().reverse()) {
      if (m !== month) group(m, m, 0);
      for (const d of [...new Set(rows.filter((r) => r.day.startsWith(m)).map((r) => r.day))]
        .sort()
        .reverse())
        add(d, summary(rows.filter((r) => r.day === d)));
    }
    const choice = await vscode.window.showQuickPick(items, {
      title: 'HoverLearn · AI Usage',
      placeHolder: 'Local history · Cache hits are requests avoided · Costs are estimates in USD',
      matchOnDetail: true,
    });
    choice?.run?.();
  }
  context.subscriptions.push(
    vscode.commands.registerCommand('hoverlearn.usage', show),
    vscode.commands.registerCommand('hoverlearn.resetUsage', reset),
  );
  return usage;
}
