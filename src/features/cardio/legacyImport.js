// One-off importer for the old daily-tracker spreadsheet export (cardio.csv) → cardio sessions.
// Pure functions, tested in tests/cardio.test.js. Run with: npx vite-node scripts/import-cardio-csv.mjs
//
// Sheet layout: row 1 = section groups, row 2 = column names ("Cardio" is the one we read),
// then one row per day labelled "Monday, January 19" (no year; it rolls over Dec → Jan).
// Only the Cardio column is imported; Sleep, Comment and the other columns are ignored.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Minimal RFC-4180 CSV parser: quoted fields, "" escapes, and newlines inside quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/**
 * One Cardio cell → { type, minutes, effort, avgBpm, maxBpm }, or null if there's nothing to import
 * (empty, or "0m / 20m" = planned but not done). Defaults: 15 min, Walk, effort 1.
 * - minutes: first "25m" (or a bare leading "25,")
 * - type: the hardest mentioned — ran/run/sprint → Run, jog → Jog, else Walk
 * - effort: "Effort 3"
 * - BPM: "151 bpm avg" → avg; "136-181 bpm" → max 181
 */
export function parseLegacyCardioCell(text) {
  const t = String(text ?? '').trim();
  if (!t || /^0\s*m\s*\//i.test(t)) return null;
  const low = t.toLowerCase();
  const mins = t.match(/(\d+)\s*m\b/i) ?? t.match(/^(\d+)\s*(?:,|$)/);
  const type = /\bran\b|\brun|sprint/.test(low) ? 'Run' : /jog/.test(low) ? 'Jog' : 'Walk';
  const effort = Number(low.match(/effort\s*([123])/)?.[1] ?? 1);
  const avg = low.match(/(\d+)\s*bpm\s*avg/);
  const range = low.match(/(\d+)\s*-\s*(\d+)\s*bpm/);
  return {
    type,
    minutes: mins ? Number(mins[1]) : 15,
    effort,
    avgBpm: avg ? Number(avg[1]) : null,
    maxBpm: range ? Number(range[2]) : null,
  };
}

// Row labels → YYYY-MM-DD, starting in `startYear` and bumping the year when the month goes backwards.
export function legacyDates(labels, startYear) {
  let year = startYear, prevMonth = -1;
  return labels.map(label => {
    const m = String(label).match(/([A-Za-z]+)\s+(\d{1,2})\s*$/);
    const month = m ? MONTHS.indexOf(m[1]) : -1;
    if (month < 0) return null;
    if (month < prevMonth) year++;
    prevMonth = month;
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
  });
}

/**
 * CSV text → { sessions, skipped } (sessions without ids, oldest first).
 * `skipped` lists non-empty Cardio cells that weren't imported, with the reason.
 */
export function importLegacyCardio(csvText, startYear) {
  const rows = parseCsv(csvText);
  const headerIdx = rows.findIndex(r => r.some(c => c.trim() === 'Cardio'));
  if (headerIdx < 0) throw new Error('No "Cardio" column found');
  const col = rows[headerIdx].findIndex(c => c.trim() === 'Cardio');
  const body = rows.slice(headerIdx + 1).filter(r => r[0]?.trim());
  const dates = legacyDates(body.map(r => r[0]), startYear);
  const sessions = [], skipped = [];
  body.forEach((r, i) => {
    const cell = (r[col] ?? '').trim();
    if (!cell) return;
    const s = parseLegacyCardioCell(cell);
    if (!dates[i]) skipped.push({ label: r[0], cell, reason: 'unreadable date' });
    else if (!s) skipped.push({ label: r[0], cell, reason: '0 minutes' });
    else sessions.push({ date: dates[i], ...s });
  });
  return { sessions, skipped };
}
