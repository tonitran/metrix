// Rewards rules engine (prototype — rules only, no activity tracking yet).
//
// Rulesets are versioned per week. Each saved ruleset has an `effectiveWeek`
// (the Monday it starts applying). Edits always go to the *upcoming* week's
// ruleset, so the rules for the week in progress never change mid-week.

import { toLocalISODate } from '../../lib/utils';

// How each task is measured. `volume` = weight × sets × reps.
export const METRICS = {
  count:   { label: 'Count',   unit: 'apps',   hint: 'e.g. 3' },
  points:  { label: 'Points',  unit: 'pts',    hint: 'e.g. 4' },
  minutes: { label: 'Minutes', unit: 'min',    hint: 'e.g. 30' },
  volume:  { label: 'Volume (weight × sets × reps)', unit: 'lb·reps', hint: 'e.g. 135x3x5' },
  // Strength: exercises finished per day (goal met, or 2+ sets with no goal) — finishedWorkoutsByDay in strength.js
  workouts: { label: 'Workouts (exercises finished)', unit: 'workouts', hint: 'e.g. 4' },
};

// Where a task's daily amounts come from when it's auto-tracked (see tracking.js).
// Picking a source also fixes the metric. null = not tracked (manual only).
export const SOURCES = {
  jobApps:  { label: 'Applications', metric: 'count' },
  leetcode: { label: 'Algorithms (LeetCode · Interview · Review)', metric: 'points' },
  strength: { label: 'Strength log', metric: 'workouts' },
  cardio:   { label: 'Cardio log', metric: 'minutes' },
};
const DEFAULT_SOURCE_BY_NAME = [[/job app/i, 'jobApps'], [/leetcode/i, 'leetcode'], [/^strength$/i, 'strength'], [/^cardio$/i, 'cardio']];
export const defaultSourceFor = (name) => DEFAULT_SOURCE_BY_NAME.find(([re]) => re.test(String(name ?? '').trim()))?.[1] ?? null;

export const SECTIONS = ['Job Apps', 'Interviews', 'Music', 'Fitness', 'Japanese', 'Other'];

// Section names that were renamed; applied to saved rulesets on load (migrateRulesets).
const RENAMED_SECTIONS = { Technical: 'Interviews' };

// Max streak bonuses: one per day of the week (streaks reset every Monday).
export const MAX_BONUSES = 7;

let nextId = 1;
const tier = (amount, points) => ({ amount, points });
// Priority and effort are 1–5 ratings ("X out of 5"), used for sorting cards.
export const RATING_MAX = 5;
export const DEFAULT_RATING = 3;
export const clampRating = (v) => Math.min(RATING_MAX, Math.max(1, Math.round(Number(v)) || DEFAULT_RATING));

const task = (name, section, metric, unit, { min, target, grace, weekMin, weekTarget, streak, priority = DEFAULT_RATING, effort = DEFAULT_RATING }) => ({
  id: `t${nextId++}`, name, section, metric, unit,
  source: defaultSourceFor(name), // auto-tracking source key (SOURCES) or null
  priority, effort,
  minimum: tier(...min),       // per day: floor
  target: tier(...target),     // per day: goal (replaces the minimum's RP when hit)
  grace: { days: grace[0], penalty: grace[1] }, // missed days a streak survives; penalty RP when it breaks
  weekly: { minimum: tier(...weekMin), target: tier(...weekTarget) }, // on the week's summed amount
  streak,                      // { enabled, bonuses: [b1, b2, …] } — hit #k of a streak earns bk
});

// RP = Reward Points. An amount of 0 turns that tier off.
export const DEFAULT_TASKS = [
  task('Job Applications', 'Job Apps',   'count',   'apps',    { min: [1, 0],    target: [5, 1],    grace: [2, 0], weekMin: [10, 3],   weekTarget: [25, 5],    streak: { enabled: true,  bonuses: [1, 1, 1, 2, 2] }, priority: 5, effort: 3 }),
  task('LeetCode',         'Interviews', 'points',  'pts',     { min: [1, 0],    target: [4, 1],    grace: [1, 0], weekMin: [8, 2],    weekTarget: [20, 4],    streak: { enabled: true,  bonuses: [1, 1, 1, 1] }, priority: 5, effort: 4 }),
  task('Piano',            'Music',      'minutes', 'min',     { min: [15, 0],   target: [60, 1],   grace: [1, 0], weekMin: [120, 2],  weekTarget: [300, 4],   streak: { enabled: true,  bonuses: [1, 1, 1, 1, 2] }, priority: 3, effort: 3 }),
  task('Ear Training',     'Music',      'minutes', 'min',     { min: [10, 0],   target: [20, 1],   grace: [2, 0], weekMin: [40, 1],   weekTarget: [100, 2],   streak: { enabled: false, bonuses: [1, 1, 1] }, priority: 2, effort: 2 }),
  task('Production',       'Music',      'minutes', 'min',     { min: [20, 0],   target: [90, 1],   grace: [2, 0], weekMin: [60, 1],   weekTarget: [180, 3],   streak: { enabled: false, bonuses: [1, 1] }, priority: 2, effort: 4 }),
  task('Cardio',           'Fitness',    'minutes', 'min',     { min: [15, 0],   target: [30, 1],   grace: [1, 0], weekMin: [60, 2],   weekTarget: [120, 3],   streak: { enabled: true,  bonuses: [1, 1, 1] }, priority: 4, effort: 2 }),
  task('Strength',         'Fitness',    'workouts', 'workouts', { min: [1, 0], target: [4, 1], grace: [2, 0], weekMin: [8, 1], weekTarget: [16, 3], streak: { enabled: true,  bonuses: [1, 1, 2] }, priority: 4, effort: 3 }),
];

export const newTask = () => ({
  ...task('New task', 'Other', 'minutes', 'min',
    { min: [10, 0], target: [30, 1], grace: [1, 0], weekMin: [0, 0], weekTarget: [0, 0], streak: { enabled: false, bonuses: [1, 1, 1] } }),
  id: `t${Date.now()}`,
});

// Old task shape (before the RP rework) → new shape. Returns the same object when nothing changes.
//   consistency { enabled, hitsPerWeek, graceDays, bonus } → streak { enabled, bonuses } + grace,
//   where bonuses = [0, …, 0, bonus] (hitsPerWeek long) keeps "bonus on the Nth target hit".
function migrateTask(t) {
  if (!t || typeof t !== 'object') return t;
  let out = t;
  if (RENAMED_SECTIONS[t.section]) out = { ...out, section: RENAMED_SECTIONS[t.section] };
  // Strength used to score daily lb·reps; it now counts finished workouts (see METRICS.workouts).
  if (out.metric === 'volume' && /^strength$/i.test(String(out.name).trim())) {
    out = {
      ...out, metric: 'workouts', unit: 'workouts',
      minimum: { ...out.minimum, amount: 1 },
      target: { ...out.target, amount: 4 },
      ...(out.weekly && {
        weekly: {
          minimum: { ...out.weekly.minimum, amount: out.weekly.minimum.amount > 0 ? 8 : 0 },
          target: { ...out.weekly.target, amount: out.weekly.target.amount > 0 ? 16 : 0 },
        },
      }),
    };
  }
  if (!('source' in out)) out = { ...out, source: defaultSourceFor(out.name) };
  if (out.priority == null || out.effort == null) {
    out = { ...out, priority: out.priority ?? DEFAULT_RATING, effort: out.effort ?? DEFAULT_RATING };
  }
  if (out.consistency && !out.streak) {
    const { consistency: c, ...rest } = out;
    const n = Math.min(MAX_BONUSES, Math.max(1, Number(c.hitsPerWeek) || 1));
    out = {
      ...rest,
      grace: out.grace ?? { days: Number(c.graceDays) || 0, penalty: 0 },
      weekly: out.weekly ?? { minimum: tier(0, 0), target: tier(0, 0) },
      streak: { enabled: !!c.enabled, bonuses: Array.from({ length: n }, (_, i) => (i === n - 1 ? Number(c.bonus) || 0 : 0)) },
    };
  }
  return out;
}

// Returns the same array when nothing needed migrating, so load → save is a no-op for current data.
export function migrateRulesets(rulesets) {
  let changed = false;
  const out = rulesets.map(rs => {
    if (!Array.isArray(rs?.tasks)) return rs;
    const tasks = rs.tasks.map(migrateTask);
    if (tasks.every((t, i) => t === rs.tasks[i])) return rs;
    changed = true;
    return { ...rs, tasks };
  });
  return changed ? out : rulesets;
}

// Immutable update by dotted path ('name', 'grace.days', 'weekly.target.amount', …).
// Changing the metric also resets the unit to that metric's default.
export function setTaskField(t, path, value) {
  const keys = path.split('.');
  const set = (obj, [k, ...rest]) => ({ ...obj, [k]: rest.length ? set(obj?.[k] ?? {}, rest) : value });
  const next = set(t, keys);
  if (path === 'metric' && METRICS[value]) next.unit = METRICS[value].unit;
  if (path === 'source' && SOURCES[value]) {
    next.metric = SOURCES[value].metric;
    next.unit = METRICS[next.metric].unit;
  }
  return next;
}

// ── Week helpers (weeks start Monday, local time) ──────────────────────
export function weekStart(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return toLocalISODate(x);
}
export function addWeeks(iso, n) {
  const x = new Date(iso + 'T00:00:00');
  x.setDate(x.getDate() + 7 * n);
  return toLocalISODate(x);
}
export const formatWeek = (iso) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// The ruleset in force for a given week = latest one whose effectiveWeek <= week.
export function rulesetFor(rulesets, week) {
  return [...rulesets]
    .filter(r => r.effectiveWeek <= week)
    .sort((a, b) => b.effectiveWeek.localeCompare(a.effectiveWeek))[0] ?? null;
}

// ── Scoring ────────────────────────────────────────────────────────────
// Parse a day's raw input into the task's metric value.
// Volume accepts "135x3x5" (weight × sets × reps), several sets joined with "+", or a raw number.
export function parseAmount(metric, raw) {
  const s = String(raw ?? '').trim();
  if (!s) return 0;
  if (metric === 'volume') {
    return s.split('+').reduce((sum, part) => {
      const nums = part.split(/[x×*]/i).map(n => Number(n.trim()));
      if (nums.some(n => !Number.isFinite(n))) return sum;
      return sum + nums.reduce((p, n) => p * n, 1);
    }, 0);
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

// RP for a single day: target RP if the target is hit, else minimum RP if the floor is hit.
export function scoreDay(t, amount) {
  if (amount >= t.target.amount && t.target.amount > 0) return { tier: 'target', points: t.target.points };
  if (amount >= t.minimum.amount && t.minimum.amount > 0) return { tier: 'minimum', points: t.minimum.points };
  return { tier: 'none', points: 0 };
}

// Weekly tier: same rule as a day, applied to the week's summed amount.
export function scoreWeeklyTier(t, total) {
  const w = t.weekly;
  if (w?.target.amount > 0 && total >= w.target.amount) return { tier: 'target', points: w.target.points };
  if (w?.minimum.amount > 0 && total >= w.minimum.amount) return { tier: 'minimum', points: w.minimum.points };
  return { tier: 'none', points: 0 };
}

/**
 * Streak bonus, Mon → Sun (streaks reset every week). Each target-hit day extends the
 * streak; hit #k earns bonuses[k-1] (0 past the end of the list). Missing more than
 * `grace.days` days in a row breaks the streak: it resets to 0 and costs `grace.penalty` RP once.
 * perDay[i] = { trace: 'hit' | 'grace' | 'reset' | 'miss', bonus, penalty }; streak = current length,
 * best = longest streak reached this week.
 */
export function scoreStreak(t, tiers) {
  const s = t.streak;
  const blank = () => ({ trace: null, bonus: 0, penalty: 0 });
  if (!s?.enabled) return { bonus: 0, penalty: 0, breaks: 0, streak: 0, best: 0, perDay: tiers.map(blank) };
  let streak = 0, best = 0, missed = 0, bonus = 0, penalty = 0, breaks = 0;
  const perDay = tiers.map(tierName => {
    if (tierName === 'target') {
      streak++;
      best = Math.max(best, streak);
      missed = 0;
      const b = s.bonuses[streak - 1] ?? 0;
      bonus += b;
      return { trace: 'hit', bonus: b, penalty: 0 };
    }
    if (streak === 0) return { trace: 'miss', bonus: 0, penalty: 0 };
    missed++;
    if (missed <= t.grace.days) return { trace: 'grace', bonus: 0, penalty: 0 };
    streak = 0;
    missed = 0;
    breaks++;
    penalty += t.grace.penalty;
    return { trace: 'reset', bonus: 0, penalty: t.grace.penalty };
  });
  return { bonus, penalty, breaks, streak, best, perDay };
}

export function scoreWeek(t, rawDays) {
  const days = rawDays.map(raw => {
    const amount = parseAmount(t.metric, raw);
    return { amount, ...scoreDay(t, amount) };
  });
  const streak = scoreStreak(t, days.map(d => d.tier));
  const daily = days.reduce((sum, d) => sum + d.points, 0);
  const amount = days.reduce((sum, d) => sum + d.amount, 0);
  const weekly = { amount, ...scoreWeeklyTier(t, amount) };
  return { days, daily, weekly, streak, total: daily + weekly.points + streak.bonus - streak.penalty };
}

// Days (0 = Mon) to hit target on to keep a streak alive all week with the fewest hits:
// Mon, then every (grace + 1) days. Grace 2 → Mon · Thu · Sun.
export function minEffortHitDays(t) {
  if (!t.streak?.enabled) return [];
  const step = Math.max(0, t.grace.days) + 1;
  const out = [];
  for (let d = 0; d < 7; d += step) out.push(d);
  return out;
}

// How many streak bonuses that fewest-hits plan guarantees (these are shown in bold).
export const guaranteedBonuses = (t) =>
  t.streak?.enabled ? Math.min(minEffortHitDays(t).length, t.streak.bonuses.length) : 0;

// Min-effort RP: target on the minEffortHitDays, minimum every other day, scored by the real engine.
export function minEffortRP(t) {
  const hits = new Set(minEffortHitDays(t));
  return scoreWeek(t, Array.from({ length: 7 }, (_, d) => (hits.has(d) ? t.target.amount : t.minimum.amount))).total;
}

// Max RP: target every day, the weekly target, and every streak bonus (7 hits in a row).
export const maxRP = (t) =>
  7 * (t.target.amount > 0 ? t.target.points : 0)
  + (t.weekly?.target.amount > 0 ? t.weekly.target.points : 0)
  + (t.streak?.enabled ? t.streak.bonuses.slice(0, MAX_BONUSES).reduce((a, b) => a + b, 0) : 0);

// Validate the streak-bonus text ("1, 1, 2") before saving.
export function parseBonuses(text) {
  const parts = String(text ?? '').split(',').map(p => p.trim());
  if (parts.length === 1 && parts[0] === '') return { ok: false, error: 'Enter at least one value, e.g. 1, 1, 2' };
  if (parts.length > MAX_BONUSES) return { ok: false, error: `Max ${MAX_BONUSES} values (one per day of the week)` };
  for (const p of parts) {
    if (p === '') return { ok: false, error: 'Empty value between commas' };
    if (!/^\d+$/.test(p)) return { ok: false, error: `"${p}" is not a whole number ≥ 0` };
  }
  return { ok: true, value: parts.map(Number) };
}
export const formatBonuses = (bonuses) => (bonuses ?? []).join(', ');

// Field-by-field diff of two tasks (dotted paths), for highlighting upcoming changes.
export function changedFields(a, b) {
  if (!a || !b) return null;
  const out = new Set();
  const cmp = (path, x, y) => { if (JSON.stringify(x) !== JSON.stringify(y)) out.add(path); };
  for (const k of ['name', 'section', 'metric', 'unit', 'source', 'priority', 'effort']) cmp(k, a[k], b[k]);
  for (const g of ['minimum', 'target', 'grace', 'streak'])
    for (const k of new Set([...Object.keys(a[g] ?? {}), ...Object.keys(b[g] ?? {})])) cmp(`${g}.${k}`, a[g]?.[k], b[g]?.[k]);
  for (const w of ['minimum', 'target'])
    for (const k of ['amount', 'points']) cmp(`weekly.${w}.${k}`, a.weekly?.[w]?.[k], b.weekly?.[w]?.[k]);
  return out;
}

// Card order. key 'default' keeps the ruleset order; 'priority' / 'effort' sort by that rating,
// dir 'desc' = 5 → 1. Ties keep the ruleset order. Returns a new array.
export const SORT_KEYS = { default: 'Default order', priority: 'Priority', effort: 'Effort' };
export function sortTasks(tasks, { key = 'default', dir = 'desc' } = {}) {
  if (key !== 'priority' && key !== 'effort') return [...tasks];
  const sign = dir === 'asc' ? 1 : -1;
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => sign * ((a.t[key] ?? DEFAULT_RATING) - (b.t[key] ?? DEFAULT_RATING)) || a.i - b.i)
    .map(x => x.t);
}
