// Cardio log (Fitness → Cardio). Pure helpers, tested in tests/cardio.test.js.
// Data: data/cardio.json via /api/cardio — [{ id, date, type, effort, minutes, avgBpm, maxBpm }]
// (avgBpm / maxBpm are optional heart-rate numbers, null when unknown).
import { todayISO } from '../../lib/constants';

export const CARDIO_TYPES = ['Walk', 'Jog', 'Run', 'Static HIIT'];
export const EFFORT_LEVELS = [1, 2, 3]; // 3 = highest
export const EFFORT_LABELS = { 1: '1 · Easy', 2: '2 · Moderate', 3: '3 · Hard' };
export const MAX_MINUTES = 600;
export const BPM_RANGE = [30, 250];

export const newSession = (id, date = todayISO()) => ({ id, date, type: 'Walk', effort: 1, minutes: 30, avgBpm: null, maxBpm: null });

export const nextCardioId = (list) => Math.max(0, ...list.map(s => s.id)) + 1;

// Real calendar date in YYYY-MM-DD (rejects 2026-02-30 etc.).
function isISODate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const x = new Date(y, m - 1, d);
  return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d;
}

// Parse + validate one field's raw input. Returns { ok, value }.
export function parseField(field, raw) {
  const v = String(raw ?? '').trim();
  switch (field) {
    case 'date': return isISODate(v) ? { ok: true, value: v } : { ok: false };
    case 'type': return CARDIO_TYPES.includes(v) ? { ok: true, value: v } : { ok: false };
    case 'effort': {
      const n = Number(v);
      return EFFORT_LEVELS.includes(n) ? { ok: true, value: n } : { ok: false };
    }
    case 'minutes': {
      const n = Number(v);
      return v !== '' && Number.isInteger(n) && n >= 1 && n <= MAX_MINUTES ? { ok: true, value: n } : { ok: false };
    }
    // "151 / 181", "151", "/ 181" or "" → { avgBpm, maxBpm } (missing side = null)
    case 'bpm': {
      if (v === '') return { ok: true, value: { avgBpm: null, maxBpm: null } };
      const m = v.match(/^(\d*)\s*(?:\/\s*(\d*))?$/);
      if (!m) return { ok: false };
      const one = (x) => (x ? Number(x) : null);
      const [avgBpm, maxBpm] = [one(m[1]), one(m[2])];
      const inRange = (n) => n == null || (n >= BPM_RANGE[0] && n <= BPM_RANGE[1]);
      if (!inRange(avgBpm) || !inRange(maxBpm)) return { ok: false };
      if (avgBpm != null && maxBpm != null && maxBpm < avgBpm) return { ok: false };
      return { ok: true, value: { avgBpm, maxBpm } };
    }
    default: return { ok: false };
  }
}

export const formatBpm = (s) =>
  s.avgBpm == null && s.maxBpm == null ? '' : `${s.avgBpm ?? '—'} / ${s.maxBpm ?? '—'}`;

// Apply an inline edit. Returns the same object when the input is invalid or unchanged.
export function applyCardioEdit(entry, field, raw) {
  const r = parseField(field, raw);
  if (!r.ok) return entry;
  if (field === 'bpm') {
    const { avgBpm, maxBpm } = r.value;
    return (entry.avgBpm ?? null) === avgBpm && (entry.maxBpm ?? null) === maxBpm ? entry : { ...entry, avgBpm, maxBpm };
  }
  if (entry[field] === r.value) return entry;
  return { ...entry, [field]: r.value };
}

// Validate a whole new session (from the add row). Returns { ok, value } or { ok: false, field }.
export function validateSession(s) {
  const out = { id: s.id };
  for (const f of ['date', 'type', 'effort', 'minutes']) {
    const r = parseField(f, s[f]);
    if (!r.ok) return { ok: false, field: f };
    out[f] = r.value;
  }
  const bpm = parseField('bpm', s.bpm ?? '');
  if (!bpm.ok) return { ok: false, field: 'bpm' };
  return { ok: true, value: { ...out, ...bpm.value } };
}

export const sortNewestFirst = (list) =>
  [...list].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

// Totals overall and for the Mon–Sun week starting `weekStartISO`.
export function cardioTotals(list, weekStartISO) {
  const end = new Date(weekStartISO + 'T00:00:00');
  end.setDate(end.getDate() + 7);
  const endISO = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
  const week = list.filter(s => s.date >= weekStartISO && s.date < endISO);
  const sum = (xs) => xs.reduce((n, s) => n + s.minutes, 0);
  return { sessions: list.length, minutes: sum(list), weekSessions: week.length, weekMinutes: sum(week) };
}

// Minutes per day — ready for the Rewards Cardio task (measured in minutes).
export function cardioMinutesByDay(list) {
  const out = {};
  for (const s of list) out[s.date] = (out[s.date] ?? 0) + s.minutes;
  return out;
}
