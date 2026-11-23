// One-off: import the old tracker export (cardio.csv) into data/cardio.json.
// Usage: npx vite-node scripts/import-cardio-csv.mjs [csvPath=cardio.csv] [startYear=2026]
// Merges with existing sessions (same date + type + minutes = duplicate, skipped). Reload the Cardio tab afterwards.
import fs from 'node:fs';
import { importLegacyCardio } from '../src/features/cardio/legacyImport.js';
import { nextCardioId } from '../src/features/cardio/cardio.js';

const [csvPath = 'cardio.csv', year = '2026'] = process.argv.slice(2);
const OUT = 'data/cardio.json';

const { sessions, skipped } = importLegacyCardio(fs.readFileSync(csvPath, 'utf8'), Number(year));
const existing = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : [];
const key = (s) => `${s.date}|${s.type}|${s.minutes}`;
const seen = new Set(existing.map(key));
let id = nextCardioId(existing);
const added = [];
for (const s of sessions) {
  if (seen.has(key(s))) continue;
  seen.add(key(s));
  added.push({ id: id++, ...s });
}
fs.writeFileSync(OUT, JSON.stringify([...existing, ...added], null, 2) + '\n');

const by = (k) => Object.entries(added.reduce((m, s) => ({ ...m, [s[k]]: (m[s[k]] ?? 0) + 1 }), {})).map(([a, n]) => `${a}: ${n}`).join(', ');
console.log(`Imported ${added.length} sessions (${sessions.length - added.length} duplicates skipped) → ${OUT}`);
console.log(`  ${added[0]?.date} … ${added.at(-1)?.date}`);
console.log(`  types   ${by('type')}`);
console.log(`  effort  ${by('effort')}`);
console.log(`  with BPM ${added.filter(s => s.avgBpm != null || s.maxBpm != null).length}, total minutes ${added.reduce((n, s) => n + s.minutes, 0)}`);
for (const s of skipped) console.log(`  skipped ${s.label}: "${s.cell}" (${s.reason})`);
