import { readFileSync } from 'node:fs';
const count = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url))).length;
const rows = JSON.parse(readFileSync(process.argv[2] === '-' ? 0 : process.argv[2], 'utf8'));
const fields = ['context', 'correctness', 'clarity', 'example'];
const seen = new Set();
if (!Array.isArray(rows) || !rows.length) throw Error('Expected a non-empty array of reviews');
for (const row of rows) {
  if (
    !Number.isInteger(row.id) ||
    row.id < 1 ||
    row.id > count ||
    seen.has(row.id) ||
    fields.some((f) => ![0, 1].includes(row[f])) ||
    !Number.isFinite(row.ms) ||
    row.ms < 0
  )
    throw Error('Invalid or duplicate case');
  seen.add(row.id);
}
const times = rows.map((r) => r.ms).sort((a, b) => a - b);
console.log(
  JSON.stringify({
    reviewed: rows.length,
    total: count,
    passed: rows.filter((r) => fields.every((f) => r[f])).length,
    ...Object.fromEntries(fields.map((f) => [f, rows.filter((r) => r[f]).length])),
    medianMs: (times[Math.floor(times.length / 2)] + times[Math.floor((times.length - 1) / 2)]) / 2,
  }),
);
