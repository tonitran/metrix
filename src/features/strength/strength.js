// Strength workout notation parser + stats.
//
// A workout is written as plain text, one exercise per line:
//   'Date'        2026-11-20
//   'Squat'       45x10  45x10            ← 45 lb × 10 reps, twice
//   'Split Lunge' 25 x10 x10 x10          ← 25 lb, 3 sets of 10
//   'Rows'        45 x5  25 x20  25 x10 x10
//   'Plank'       55s 60s 30s             ← timed holds (seconds)
//   'Push-ups'    x15 x12                 ← reps with no weight = bodyweight
// Quotes around names are optional. Anything after "<-", "#" or "//" is a comment.
// Weights are in lb.

import { toLocalISODate } from '../../lib/utils';

const stripComment = (line) => line.replace(/(<-|#|\/\/).*$/, '').trim();

// "2026-11-20", "11/20/2026", "11/20" → YYYY-MM-DD (or null)
export function parseDate(s) {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return null;
  let year = m[3] ? Number(m[3]) : new Date().getFullYear();
  if (year < 100) year += 2000;
  const d = new Date(year, Number(m[1]) - 1, Number(m[2]));
  return Number.isNaN(d.getTime()) ? null : toLocalISODate(d);
}

// Split "'Split Lunge' 25 x10" / "Split Lunge 25 x10" into [name, rest]
function splitName(line) {
  const quoted = line.match(/^(['"])(.+?)\1\s*(.*)$/);
  if (quoted) return [quoted[2].trim(), quoted[3]];
  const bare = line.match(/^(.*?[^\s\d])\s+(?=\d|[x×*]\s*\d)(.*)$/i);
  if (bare) return [bare[1].trim(), bare[2]];
  return [line.trim(), ''];
}

// "45 x5 25 x10 x10 55s" → [{weight:45,reps:5},{weight:25,reps:10},{weight:25,reps:10},{seconds:55}]
export function parseSets(text) {
  const sets = [];
  const warnings = [];
  let weight = null;
  let weightUsed = true;
  // "x", "×" and "*" all mean "reps": 25x10 = 25×10 = 25*10 = one set of 10 at 25 lb
  const re = /(\d+(?:\.\d+)?)\s*s(?![a-z])|[x×*]\s*(\d+)|(\d+(?:\.\d+)?)|(\S)/gi;
  for (const m of text.matchAll(re)) {
    if (m[1]) sets.push({ seconds: Number(m[1]) });
    else if (m[2]) { sets.push({ weight: weight ?? 0, reps: Number(m[2]), bodyweight: weight == null }); weightUsed = true; }
    else if (m[3]) {
      if (!weightUsed) warnings.push(`${weight} has no reps`);
      weight = Number(m[3]); weightUsed = false;
    }
    else if (m[4]) warnings.push(`Ignored "${m[4]}"`);
  }
  if (!weightUsed) warnings.push(`${weight} has no reps`);
  return { sets, warnings };
}

// Parse a full workout block → { date, exercises: [{ name, raw, sets, warnings }] }
export function parseWorkout(text) {
  let date = null;
  const exercises = [];
  for (const rawLine of text.split('\n')) {
    const line = stripComment(rawLine);
    if (!line) continue;
    const [name, rest] = splitName(line);
    if (name.toLowerCase() === 'date') { date = parseDate(rest) ?? date; continue; }
    const { sets, warnings } = parseSets(rest);
    exercises.push({ name, raw: rest.trim(), sets, warnings });
  }
  return { date, exercises };
}

// Turn stored exercises back into the editable text notation.
export function workoutToText(w) {
  const width = Math.max(6, ...w.exercises.map(e => e.name.length + 2));
  return [`${"'Date'".padEnd(width + 2)}${w.date}`,
    ...w.exercises.map(e => `${`'${e.name}'`.padEnd(width + 2)}${e.raw}`)].join('\n');
}

// ── Stats ──────────────────────────────────────────────────────────────
export const exerciseVolume = (sets) => sets.reduce((s, x) => s + (x.reps ? x.weight * x.reps : 0), 0);
export const exerciseSeconds = (sets) => sets.reduce((s, x) => s + (x.seconds ?? 0), 0);

// Canonical notation: one token per set — "25x20 25x10", "x15" (bodyweight), "60s" (timed).
export const formatSet = (x) => (x.seconds != null ? `${x.seconds}s` : x.bodyweight ? `x${x.reps}` : `${x.weight}x${x.reps}`);
export const formatSets = (sets) => sets.map(formatSet).join(' ');

// Rewrite raw set text in canonical form; leaves it untouched if it has parse warnings (so nothing is lost).
export function normalizeRaw(raw) {
  const { sets, warnings } = parseSets(raw);
  return warnings.length || !sets.length ? raw : formatSets(sets);
}

// Per-exercise summary across all workouts (name match is case-insensitive).
export function exerciseSummary(workouts) {
  const map = new Map();
  for (const w of [...workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const e of w.exercises) {
      const key = e.name.toLowerCase();
      const { sets } = parseSets(e.raw);
      const s = map.get(key) ?? { name: e.name, sessions: 0, first: w.date, last: null, topWeight: 0, bestHold: 0, lastVolume: 0, lastRaw: '', history: [] };
      s.name = e.name; // latest spelling wins
      s.sessions++;
      s.last = w.date;
      s.lastRaw = e.raw;
      s.lastVolume = exerciseVolume(sets);
      s.history.push({ date: w.date, sets });
      for (const x of sets) {
        if (x.reps && x.weight > s.topWeight) s.topWeight = x.weight;
        if (x.seconds > s.bestHold) s.bestHold = x.seconds;
      }
      map.set(key, s);
    }
  }
  return [...map.values()].sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
}

// ── Exercise catalog & goals ───────────────────────────────────────────
// Catalog entry: { id, name, kind, goal } where goal is null or
//   weighted   → { weight, reps, sets }   (sets at ≥ weight with ≥ reps)
//   bodyweight → { reps, sets }           (sets with ≥ reps, any weight)
//   timed      → { seconds, sets }        (holds of ≥ seconds)
export const EXERCISE_KINDS = { weighted: 'Weighted', bodyweight: 'Bodyweight', timed: 'Timed' };

export const GOAL_FIELDS = {
  weighted:   [['weight', 'lb'], ['reps', 'reps'], ['sets', 'sets']],
  bodyweight: [['reps', 'reps'], ['sets', 'sets']],
  timed:      [['seconds', 's'], ['sets', 'sets']],
};

// Guess an exercise's kind from logged sets.
export function inferKind(sets) {
  if (sets.some(x => x.seconds != null)) return 'timed';
  if (sets.some(x => x.reps && x.weight > 0)) return 'weighted';
  return 'bodyweight';
}

export const hasGoal = (kind, goal) => !!goal && GOAL_FIELDS[kind].every(([k]) => goal[k] > 0);

// How many sets in a session meet the goal's per-set bar.
export function setsAtGoal(kind, goal, sets) {
  if (!hasGoal(kind, goal)) return 0;
  return sets.filter(x =>
    kind === 'timed' ? x.seconds >= goal.seconds
      : kind === 'weighted' ? x.reps >= goal.reps && x.weight >= goal.weight
      : x.reps >= goal.reps,
  ).length;
}

export const goalMet = (kind, goal, sets) => hasGoal(kind, goal) && setsAtGoal(kind, goal, sets) >= goal.sets;

// Goal progress for one week only (week = Monday ISO date, as from weekStart()).
// Uses the best session dated in [weekStartISO, weekStartISO + 7 days).
// Returns null when there's no goal; { sessions: 0, best: 0, met: false } when not trained that week.
export function weekGoalProgress(kind, goal, history = [], weekStartISO) {
  if (!hasGoal(kind, goal)) return null;
  const end = new Date(weekStartISO + 'T00:00:00');
  end.setDate(end.getDate() + 7);
  const endISO = toLocalISODate(end);
  const inWeek = history.filter(h => h.date >= weekStartISO && h.date < endISO);
  let best = 0, metOn = null;
  for (const h of inWeek) {
    const n = setsAtGoal(kind, goal, h.sets);
    if (n > best) best = n;
    if (!metOn && n >= goal.sets) metOn = h.date;
  }
  return { sessions: inWeek.length, best, met: metOn !== null, metOn };
}

// ── Finished workouts (for Rewards' Strength task) ─────────────────────
// One exercise in one session counts as one finished workout when its goal is met
// (goal.sets sets that each clear the bar). With no goal, it needs DEFAULT_FINISH_SETS sets logged.
export const DEFAULT_FINISH_SETS = 2;

export function exerciseFinished(entry, sets) {
  if (entry && hasGoal(entry.kind, entry.goal)) return goalMet(entry.kind, entry.goal, sets);
  return sets.length >= DEFAULT_FINISH_SETS;
}

// Finished workouts per day: { [date]: { count, finished: [exercise names] } }.
// Catalog match is by name, case-insensitive; several sessions on one date add up.
export function finishedWorkoutsByDay(workouts, catalog = []) {
  const byName = new Map(catalog.map(e => [e.name.trim().toLowerCase(), e]));
  const out = {};
  for (const w of workouts) {
    if (!w?.date) continue;
    for (const ex of w.exercises ?? []) {
      const { sets } = parseSets(ex.raw ?? '');
      if (!exerciseFinished(byName.get(String(ex.name).trim().toLowerCase()), sets)) continue;
      const day = (out[w.date] ??= { count: 0, finished: [] });
      day.count++;
      day.finished.push(ex.name);
    }
  }
  return out;
}

export function goalLabel(kind, goal) {
  if (!hasGoal(kind, goal)) return '';
  if (kind === 'timed') return `${goal.sets} × ${goal.seconds}s`;
  if (kind === 'weighted') return `${goal.sets} × ${goal.reps} @ ${goal.weight} lb`;
  return `${goal.sets} × ${goal.reps}`;
}

// Build catalog entries for exercise names in history that aren't in the catalog yet.
export function catalogFromHistory(workouts, catalog = []) {
  const known = new Set(catalog.map(c => c.name.toLowerCase()));
  return exerciseSummary(workouts)
    .filter(s => !known.has(s.name.toLowerCase()))
    .map((s, i) => ({
      id: `ex${Date.now()}${i}`,
      name: s.name,
      kind: inferKind(s.history.flatMap(h => h.sets)),
      goal: null,
      ...defaultMuscles(s.name),
    }));
}

// ── Muscle groups ──────────────────────────────────────────────────────
// Each exercise has ONE primary `group` (used for grouping, so it's listed once)
// and optional `secondary` muscle tags for the helpers it also works.
export const MUSCLE_GROUPS = ['Legs', 'Glutes', 'Back', 'Chest', 'Shoulders', 'Arms', 'Core', 'Other'];

// Defaults for common exercise names (lowercase). Anything unknown starts as 'Other'.
const MUSCLE_DEFAULTS = {
  'squat':          ['Legs', ['Glutes', 'Core']],
  'split lunge':    ['Legs', ['Glutes']],
  'side lunge':     ['Legs', ['Glutes']],
  'lunge':          ['Legs', ['Glutes']],
  'leg press':      ['Legs', ['Glutes']],
  'deadlift':       ['Legs', ['Glutes', 'Back']],   // posterior chain; hamstrings as primary
  'rdl':            ['Legs', ['Glutes', 'Back']],
  'bridge':         ['Glutes', ['Legs']],
  'hip thrust':     ['Glutes', ['Legs']],
  'rows':           ['Back', ['Arms']],
  'row':            ['Back', ['Arms']],
  'pull-ups':       ['Back', ['Arms']],
  'pull ups':       ['Back', ['Arms']],
  'lat pulldown':   ['Back', ['Arms']],
  'bench':          ['Chest', ['Shoulders', 'Arms']],
  'bench press':    ['Chest', ['Shoulders', 'Arms']],
  'push-ups':       ['Chest', ['Shoulders', 'Arms', 'Core']],
  'push ups':       ['Chest', ['Shoulders', 'Arms', 'Core']],
  'overhead press': ['Shoulders', ['Arms', 'Core']],
  'shoulder press': ['Shoulders', ['Arms']],
  'lateral raise':  ['Shoulders', []],
  'curls':          ['Arms', []],
  'bicep curl':     ['Arms', []],
  'tricep dips':    ['Arms', ['Chest', 'Shoulders']],
  'twists':         ['Core', []],
  'plank':          ['Core', ['Shoulders']],
  'leg lift':       ['Core', []],
  'crunches':       ['Core', []],
};

export function defaultMuscles(name) {
  const [group, secondary] = MUSCLE_DEFAULTS[name.trim().toLowerCase()] ?? ['Other', []];
  return { group, secondary: [...secondary] };
}

// Fill in muscle fields for catalog entries saved before muscle groups existed.
export const withMuscles = (ex) => (ex.group ? { secondary: [], ...ex } : { ...ex, ...defaultMuscles(ex.name) });
