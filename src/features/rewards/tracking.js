// Rewards auto-tracking: per-day amounts from real data → weekly RP credits in the wallet ledger.
// Pure functions, tested in tests/tracking.test.js. Wired up in RewardsProvider.jsx.
//
// A finished Mon–Sun week is scored per tracked task (task.source set) with that week's rules,
// and credited once as an auto ledger entry dated that Sunday. Each entry remembers the 7 daily
// amounts and a fingerprint of the rules it was scored with, so later edits to past data (or to
// those rules) can be detected (findStale) and re-credited (recalculate).
import { rulesetFor, scoreWeek, weekStart, addWeeks } from './rewards';
import { finishedWorkoutsByDay } from '../strength/strength';
import { cardioMinutesByDay } from '../cardio/cardio';

// First week that gets auto-credited.
export const TRACKING_START = '2026-09-21';

// One-time exception (2026-11-22): weeks before the first ruleset (Sep 21 → Nov 15) are scored with
// the Nov 16 rules (the rules written for Nov 23, promoted to take effect from Nov 16).
export const RULE_OVERRIDES = [{ from: '2026-09-21', to: '2026-11-15', useRulesetOf: '2026-11-16' }];

// Algorithms entry types whose points count toward the LeetCode task.
export const LEETCODE_TYPES = ['LeetCode', 'Interview', 'Review'];

// ── Per-day amounts by source ──────────────────────────────────────────
export function jobAppsByDay(applications) {
  const out = {};
  for (const a of applications) if (a?.date) out[a.date] = (out[a.date] ?? 0) + 1;
  return out;
}

export function leetcodePointsByDay(practice) {
  const out = {};
  for (const e of practice) {
    if (!e?.date || !LEETCODE_TYPES.includes(e.type)) continue;
    const n = Number(e.points);
    if (Number.isFinite(n) && n > 0) out[e.date] = (out[e.date] ?? 0) + n;
  }
  return out;
}

const counts = (byDay) => Object.fromEntries(Object.entries(byDay).map(([d, v]) => [d, v.count]));

/**
 * Raw data → { jobApps, leetcode, strength, cardio } maps of { [date]: amount }.
 * A source whose data isn't available (undefined / failed to load) is null, so it's skipped
 * rather than treated as "zero everywhere".
 */
export function sourcesByDay({ applications, practice, workouts, exercises, cardio } = {}) {
  return {
    jobApps: applications ? jobAppsByDay(applications) : null,
    leetcode: practice ? leetcodePointsByDay(practice) : null,
    strength: workouts && exercises ? counts(finishedWorkoutsByDay(workouts, exercises)) : null,
    cardio: cardio ? cardioMinutesByDay(cardio) : null,
  };
}

// ── Weeks & rules ──────────────────────────────────────────────────────
const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const weekDates = (week) => Array.from({ length: 7 }, (_, i) => addDays(week, i));
export const amountsFor = (byDay, week) => weekDates(week).map(d => byDay?.[d] ?? 0);

// Rules used to score a week: a RULE_OVERRIDES match first (if that ruleset exists), else the normal lookup.
export function rulesForWeek(rulesets, week, overrides = RULE_OVERRIDES) {
  const o = overrides.find(x => week >= x.from && week <= x.to);
  const forced = o && rulesets.find(r => r.effectiveWeek === o.useRulesetOf);
  return forced ?? rulesetFor(rulesets, week);
}

// Fingerprint of everything that affects a task's score.
export const ruleHash = (t) => JSON.stringify([t.metric, t.minimum, t.target, t.grace, t.weekly, t.streak]);

export const autoId = (week, taskId) => `auto:${week}:${taskId}`;

export function creditFor(task, week, amounts) {
  const r = scoreWeek(task, amounts);
  return {
    id: autoId(week, task.id), type: 'earn', auto: true,
    week, date: addDays(week, 6), taskId: task.id, taskName: task.name, section: task.section,
    points: r.total,
    breakdown: { daily: r.daily, weekly: r.weekly.points, streak: r.streak.bonus, penalty: r.streak.penalty },
    inputs: amounts, rules: ruleHash(task),
  };
}

// Mondays from `from` through the last fully finished week before `today`.
export function finishedWeeks(today, from = TRACKING_START) {
  const last = addWeeks(weekStart(new Date(today + 'T00:00:00')), -1);
  const out = [];
  for (let w = from; w <= last; w = addWeeks(w, 1)) out.push(w);
  return out;
}

/** New auto credits for finished weeks that have none yet (one per week × tracked task). */
export function settleWeeks({ rulesets, byDay, ledger, today, from = TRACKING_START, overrides = RULE_OVERRIDES }) {
  const have = new Set(ledger.filter(e => e.auto).map(e => e.id));
  const out = [];
  for (const week of finishedWeeks(today, from)) {
    const rs = rulesForWeek(rulesets, week, overrides);
    for (const task of rs?.tasks ?? []) {
      if (!task.source || !byDay[task.source] || have.has(autoId(week, task.id))) continue;
      out.push(creditFor(task, week, amountsFor(byDay[task.source], week)));
    }
  }
  return out;
}

/**
 * Auto credits that no longer match current data or rules, grouped per task with the earliest
 * affected week: [{ taskId, taskName, section, fromWeek, reasons: Set('data' | 'rules') }].
 * Sources that aren't loaded are skipped (can't tell).
 */
export function findStale({ rulesets, byDay, ledger, overrides = RULE_OVERRIDES }) {
  const byTask = new Map();
  for (const e of ledger) {
    if (!e.auto) continue;
    const task = rulesForWeek(rulesets, e.week, overrides)?.tasks.find(t => t.id === e.taskId);
    let reason = null;
    if (!task || !task.source) reason = 'rules';
    else if (!byDay[task.source]) continue;
    else if (ruleHash(task) !== e.rules) reason = 'rules';
    else if (JSON.stringify(amountsFor(byDay[task.source], e.week)) !== JSON.stringify(e.inputs)) reason = 'data';
    if (!reason) continue;
    const cur = byTask.get(e.taskId);
    if (!cur) byTask.set(e.taskId, { taskId: e.taskId, taskName: task?.name ?? e.taskName, section: task?.section ?? e.section, fromWeek: e.week, reasons: new Set([reason]) });
    else {
      if (e.week < cur.fromWeek) cur.fromWeek = e.week;
      cur.reasons.add(reason);
    }
  }
  return [...byTask.values()].sort((a, b) => a.fromWeek.localeCompare(b.fromWeek) || a.taskName.localeCompare(b.taskName));
}

// Stable key for a stale list (used to remember a dismissed toast).
export const staleKey = (stale) => stale.map(s => `${s.taskId}@${s.fromWeek}:${[...s.reasons].sort()}`).join('|');

/**
 * Drop the affected tasks' auto credits from their `fromWeek` onward, then re-credit from current
 * data and rules. Manual entries and spends are never touched.
 */
export function recalculate({ rulesets, byDay, ledger, stale, today, from = TRACKING_START, overrides = RULE_OVERRIDES }) {
  const fromByTask = new Map(stale.map(s => [s.taskId, s.fromWeek]));
  const kept = ledger.filter(e => !(e.auto && fromByTask.has(e.taskId) && e.week >= fromByTask.get(e.taskId)));
  return [...kept, ...settleWeeks({ rulesets, byDay, ledger: kept, today, from, overrides })];
}
