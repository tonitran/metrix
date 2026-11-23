import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  METRICS, SECTIONS, DEFAULT_TASKS, DAY_LABELS, newTask, setTaskField,
  weekStart, addWeeks, formatWeek, rulesetFor,
  parseAmount, scoreDay, scoreWeeklyTier, scoreStreak, scoreWeek, changedFields, migrateRulesets,
  minEffortHitDays, guaranteedBonuses, minEffortRP, maxRP, parseBonuses, formatBonuses,
  sortTasks, clampRating, RATING_MAX,
} from '../src/features/rewards/rewards';

// Fixture: min 15→2 RP, target 30→5 RP / day; grace 1 day → 3 RP penalty; week 60→4, 120→10; streak [1,2,3].
const cardio = () => ({
  id: 'tc', name: 'Cardio', section: 'Fitness', metric: 'minutes', unit: 'min', source: null, priority: 4, effort: 2,
  minimum: { amount: 15, points: 2 }, target: { amount: 30, points: 5 },
  grace: { days: 1, penalty: 3 },
  weekly: { minimum: { amount: 60, points: 4 }, target: { amount: 120, points: 10 } },
  streak: { enabled: true, bonuses: [1, 2, 3] },
});
const jobApps = () => structuredClone(DEFAULT_TASKS.find(t => t.name === 'Job Applications'));
const tiers = (str) => str.split('').map(c => ({ T: 'target', m: 'minimum', '.': 'none' }[c]));
const withStreak = (t, bonuses, graceDays, penalty = 0) => ({ ...t, grace: { days: graceDays, penalty }, streak: { enabled: true, bonuses } });

afterEach(() => vi.useRealTimers());

describe('constants', () => {
  it('DEFAULT_TASKS have unique ids and valid metrics/sections', () => {
    const ids = DEFAULT_TASKS.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of DEFAULT_TASKS) {
      expect(Object.keys(METRICS)).toContain(t.metric);
      expect(SECTIONS).toContain(t.section);
    }
  });
  it('migrateRulesets renames the old Technical section to Interviews', () => {
    const r = { priority: 3, effort: 3, source: null }; // already-migrated fields, so only the section rename applies
    const current = [{ effectiveWeek: '2026-11-16', tasks: [{ id: 't1', section: 'Music', ...r }] }];
    expect(migrateRulesets(current)).toBe(current);
    const old = [
      { effectiveWeek: '2026-11-09', tasks: [{ id: 't1', section: 'Technical', name: 'LeetCode', ...r }, { id: 't2', section: 'Music', ...r }] },
      current[0],
    ];
    const out = migrateRulesets(old);
    expect(out[0].tasks.map(t => t.section)).toEqual(['Interviews', 'Music']);
    expect(out[0].tasks[0].name).toBe('LeetCode');
    expect(out[1]).toBe(current[0]);
    expect(old[0].tasks[0].section).toBe('Technical'); // input not mutated
  });
  it('has 7 day labels starting Monday', () => {
    expect(DAY_LABELS).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  });
});

describe('newTask', () => {
  it('returns a fresh editable task with defaults', () => {
    const t = newTask();
    expect(t.id).toMatch(/^t\d+$/);
    expect(t).toMatchObject({ name: 'New task', section: 'Other', metric: 'minutes', unit: 'min' });
    expect(t.streak).toEqual({ enabled: false, bonuses: [1, 1, 1] });
    expect(t.grace).toEqual({ days: 1, penalty: 0 });
    expect(t.weekly.target.amount).toBe(0);
  });
});

describe('DEFAULT_TASKS (RP scale)', () => {
  it('Job Applications follows the TODO card', () => {
    const t = jobApps();
    expect(t.minimum.points).toBe(0);
    expect(t.target.points).toBe(1);
    expect(t.grace).toEqual({ days: 2, penalty: 0 });
    expect(t.weekly.minimum.points).toBe(3);
    expect(t.weekly.target.points).toBe(5);
    expect(t.streak.bonuses).toEqual([1, 1, 1, 2, 2]);
  });
  it('every default has the new shape with 1–7 whole-number bonuses', () => {
    for (const t of DEFAULT_TASKS) {
      expect(t).not.toHaveProperty('consistency');
      expect(parseBonuses(formatBonuses(t.streak.bonuses)).ok).toBe(true);
    }
  });
});

describe('migrateRulesets (old consistency shape → streak)', () => {
  const oldTask = {
    id: 't9', name: 'Old', section: 'Technical', metric: 'count', unit: 'apps',
    minimum: { amount: 1, points: 2 }, target: { amount: 5, points: 8 },
    consistency: { enabled: true, hitsPerWeek: 4, graceDays: 1, bonus: 20 },
  };
  it('converts to grace + weekly + streak, keeping "bonus on the Nth hit"', () => {
    const [rs] = migrateRulesets([{ effectiveWeek: '2026-11-16', tasks: [oldTask] }]);
    const t = rs.tasks[0];
    expect(t).not.toHaveProperty('consistency');
    expect(t.section).toBe('Interviews');
    expect(t.grace).toEqual({ days: 1, penalty: 0 });
    expect(t.weekly).toEqual({ minimum: { amount: 0, points: 0 }, target: { amount: 0, points: 0 } });
    expect(t.streak).toEqual({ enabled: true, bonuses: [0, 0, 0, 20] });
    expect(t.minimum).toEqual(oldTask.minimum);
  });
  it('clamps hitsPerWeek into 1–7 and is a no-op on migrated data', () => {
    const big = { ...oldTask, consistency: { ...oldTask.consistency, hitsPerWeek: 12, enabled: false } };
    const once = migrateRulesets([{ effectiveWeek: 'w', tasks: [big] }]);
    expect(once[0].tasks[0].streak.bonuses).toHaveLength(7);
    expect(once[0].tasks[0].streak.enabled).toBe(false);
    expect(migrateRulesets(once)).toBe(once);
    const fresh = [{ effectiveWeek: 'w', tasks: DEFAULT_TASKS }];
    expect(migrateRulesets(fresh)).toBe(fresh);
  });
});

describe('setTaskField', () => {
  it('updates nested paths immutably and resets the unit on a metric change', () => {
    const t = cardio();
    const a = setTaskField(t, 'weekly.target.amount', 200);
    expect(a.weekly.target).toEqual({ amount: 200, points: 10 });
    expect(a.weekly.minimum).toBe(t.weekly.minimum);
    expect(t.weekly.target.amount).toBe(120);
    expect(setTaskField(t, 'grace.penalty', 7).grace).toEqual({ days: 1, penalty: 7 });
    expect(setTaskField(t, 'streak.bonuses', [4]).streak).toEqual({ enabled: true, bonuses: [4] });
    expect(setTaskField(t, 'metric', 'volume').unit).toBe('lb·reps');
  });
});

describe('weekStart', () => {
  it('returns the Monday of the given week', () => {
    expect(weekStart(new Date(2026, 10, 19))).toBe('2026-11-16'); // Thu
    expect(weekStart(new Date(2026, 10, 16))).toBe('2026-11-16'); // Mon
    expect(weekStart(new Date(2026, 10, 22))).toBe('2026-11-16'); // Sun belongs to the prior Monday
  });
  it('handles month and year boundaries', () => {
    expect(weekStart(new Date(2027, 0, 1))).toBe('2026-12-28');
  });
  it('defaults to the current date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 20, 12));
    expect(weekStart()).toBe('2026-11-16');
  });
});

describe('addWeeks', () => {
  it('adds and subtracts weeks', () => {
    expect(addWeeks('2026-11-16', 1)).toBe('2026-11-23');
    expect(addWeeks('2026-11-16', -1)).toBe('2026-11-09');
    expect(addWeeks('2026-12-28', 1)).toBe('2027-01-04');
  });
});

describe('formatWeek', () => {
  it('formats as a short US date', () => {
    expect(formatWeek('2026-11-16')).toBe('Nov 16, 2026');
  });
});

describe('rulesetFor', () => {
  const sets = [
    { effectiveWeek: '2026-11-09', tag: 'a' },
    { effectiveWeek: '2026-11-23', tag: 'c' },
    { effectiveWeek: '2026-11-16', tag: 'b' },
  ];
  it('picks the latest ruleset effective on or before the week', () => {
    expect(rulesetFor(sets, '2026-11-16').tag).toBe('b');
    expect(rulesetFor(sets, '2026-11-20').tag).toBe('b');
    expect(rulesetFor(sets, '2026-11-23').tag).toBe('c');
    expect(rulesetFor(sets, '2027-01-04').tag).toBe('c');
  });
  it('returns null before any ruleset exists', () => {
    expect(rulesetFor(sets, '2026-11-02')).toBeNull();
    expect(rulesetFor([], '2026-11-16')).toBeNull();
  });
  it('does not mutate the input order', () => {
    const copy = [...sets];
    rulesetFor(sets, '2026-11-16');
    expect(sets).toEqual(copy);
  });
});

describe('parseAmount', () => {
  it('parses plain numbers for non-volume metrics', () => {
    expect(parseAmount('minutes', '30')).toBe(30);
    expect(parseAmount('count', ' 3 ')).toBe(3);
    expect(parseAmount('points', '2.5')).toBe(2.5);
  });
  it('returns 0 for empty or invalid input', () => {
    expect(parseAmount('minutes', '')).toBe(0);
    expect(parseAmount('minutes', null)).toBe(0);
    expect(parseAmount('minutes', 'abc')).toBe(0);
  });
  it('multiplies weight × sets × reps for volume', () => {
    expect(parseAmount('volume', '135x3x5')).toBe(2025);
    expect(parseAmount('volume', '135×3×5')).toBe(2025);
    expect(parseAmount('volume', '135*3*5')).toBe(2025);
    expect(parseAmount('volume', '135 X 3 X 5')).toBe(2025);
  });
  it('sums volume parts joined with +', () => {
    expect(parseAmount('volume', '135x3x5+95x3x8')).toBe(2025 + 2280);
  });
  it('skips invalid volume parts and accepts a raw number', () => {
    expect(parseAmount('volume', 'axb+10x2')).toBe(20);
    expect(parseAmount('volume', '200')).toBe(200);
  });
});

describe('scoreDay', () => {
  const t = cardio();
  it('awards target points when the target is hit', () => {
    expect(scoreDay(t, 30)).toEqual({ tier: 'target', points: 5 });
    expect(scoreDay(t, 90)).toEqual({ tier: 'target', points: 5 });
  });
  it('awards minimum points between minimum and target', () => {
    expect(scoreDay(t, 15)).toEqual({ tier: 'minimum', points: 2 });
    expect(scoreDay(t, 29)).toEqual({ tier: 'minimum', points: 2 });
  });
  it('awards nothing below minimum', () => {
    expect(scoreDay(t, 14)).toEqual({ tier: 'none', points: 0 });
    expect(scoreDay(t, 0)).toEqual({ tier: 'none', points: 0 });
  });
  it('never awards a tier whose amount is 0', () => {
    const z = { ...t, minimum: { amount: 0, points: 9 }, target: { amount: 0, points: 9 } };
    expect(scoreDay(z, 100)).toEqual({ tier: 'none', points: 0 });
  });
});

describe('scoreWeeklyTier', () => {
  const t = cardio();
  it('awards the weekly target, else the weekly minimum, else nothing', () => {
    expect(scoreWeeklyTier(t, 150)).toEqual({ tier: 'target', points: 10 });
    expect(scoreWeeklyTier(t, 60)).toEqual({ tier: 'minimum', points: 4 });
    expect(scoreWeeklyTier(t, 59)).toEqual({ tier: 'none', points: 0 });
  });
  it('treats 0-amount weekly tiers as off', () => {
    expect(scoreWeeklyTier(newTask(), 9999)).toEqual({ tier: 'none', points: 0 });
  });
});

describe('scoreStreak', () => {
  const t = jobApps(); // grace 2, penalty 0, bonuses [1,1,1,2,2]

  it('TODO ex. 1: grace 2, hits Mon · Thu · Sun → b1, b2, b3 (3 RP)', () => {
    const r = scoreStreak(t, tiers('T..T..T'));
    expect(r.perDay.map(d => d.bonus)).toEqual([1, 0, 0, 1, 0, 0, 1]);
    expect(r.perDay.map(d => d.trace)).toEqual(['hit', 'grace', 'grace', 'hit', 'grace', 'grace', 'hit']);
    expect(r.bonus).toBe(3);
    expect(r.penalty).toBe(0);
  });
  it('TODO ex. 2: 5 hits in a row earn all 7 RP', () => {
    expect(scoreStreak(t, tiers('TTTTT..')).bonus).toBe(7);
  });
  it('TODO ex. 3: grace 1, Mon Tue Fri Sat → b1 Mon, b2 Tue, break Thu, b1 Fri, b2 Sat', () => {
    const r = scoreStreak(withStreak(t, [10, 20, 30], 1, 4), tiers('TT..TT.'));
    expect(r.perDay.map(d => d.trace)).toEqual(['hit', 'hit', 'grace', 'reset', 'hit', 'hit', 'grace']);
    expect(r.perDay.map(d => d.bonus)).toEqual([10, 20, 0, 0, 10, 20, 0]);
    expect(r.perDay[3].penalty).toBe(4);
    expect(r).toMatchObject({ bonus: 60, penalty: 4, breaks: 1, streak: 2 });
  });
  it('tracks the best streak of the week even after it breaks', () => {
    expect(scoreStreak(withStreak(t, [1, 1, 1], 1), tiers('TTT...T'))).toMatchObject({ streak: 1, best: 3 });
    expect(scoreStreak(withStreak(t, [1], 1), tiers('.......'))).toMatchObject({ streak: 0, best: 0 });
  });
  it('charges the penalty once per break, never for trailing misses within grace or before a streak starts', () => {
    const g = withStreak(t, [1], 1, 5);
    expect(scoreStreak(g, tiers('...T.T.')).penalty).toBe(0);          // misses before the first hit + trailing grace
    expect(scoreStreak(g, tiers('T....T.')).penalty).toBe(5);          // one long gap = one break
    expect(scoreStreak(g, tiers('T..T..T')).penalty).toBe(10);         // two breaks
  });
  it('gives 0 for hits past the end of the bonus list', () => {
    expect(scoreStreak(withStreak(t, [1, 2], 0), tiers('TTTTTTT')).perDay.map(d => d.bonus)).toEqual([1, 2, 0, 0, 0, 0, 0]);
  });
  it('does not count minimum-tier days as hits', () => {
    expect(scoreStreak(t, tiers('mmmmmmm')).perDay.every(d => d.trace === 'miss')).toBe(true);
  });
  it('returns nothing when disabled', () => {
    const off = { ...t, streak: { ...t.streak, enabled: false } };
    const r = scoreStreak(off, tiers('TTTTTTT'));
    expect(r).toMatchObject({ bonus: 0, penalty: 0, breaks: 0, streak: 0, best: 0 });
    expect(r.perDay.every(d => d.trace === null)).toBe(true);
  });
});

describe('scoreWeek', () => {
  it('sums daily RP, the weekly tier, streak bonuses, minus penalties', () => {
    const r = scoreWeek(cardio(), ['30', '', '30', '', '', '30', '']);
    // daily 3×5 = 15; week 90 min → weekly minimum 4; streak: +1 Mon, +2 Wed, break Fri (−3), +1 Sat
    expect(r.daily).toBe(15);
    expect(r.weekly).toEqual({ amount: 90, tier: 'minimum', points: 4 });
    expect(r.streak.bonus).toBe(4);
    expect(r.streak.penalty).toBe(3);
    expect(r.total).toBe(15 + 4 + 4 - 3);
    expect(r.days[0]).toEqual({ amount: 30, tier: 'target', points: 5 });
  });
  it('parses volume inputs for volume tasks', () => {
    const lift = { ...cardio(), metric: 'volume', minimum: { amount: 2000, points: 0 }, target: { amount: 6000, points: 1 } };
    const r = scoreWeek(lift, ['135x3x5', '200x6x5', '', '', '', '', '']);
    expect(r.days[0].tier).toBe('minimum');
    expect(r.days[1].tier).toBe('target');
    expect(r.weekly.amount).toBe(2025 + 6000);
  });
});

describe('guaranteed bonuses (bolded) and min-effort plan', () => {
  it('plans target hits every (grace + 1) days from Monday', () => {
    expect(minEffortHitDays(jobApps())).toEqual([0, 3, 6]);              // grace 2: Mon Thu Sun
    expect(minEffortHitDays(withStreak(jobApps(), [1], 1))).toEqual([0, 2, 4, 6]);
    expect(minEffortHitDays(withStreak(jobApps(), [1], 0))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(minEffortHitDays(withStreak(jobApps(), [1], 6))).toEqual([0]);
    expect(minEffortHitDays(newTask())).toEqual([]);                      // streak disabled
  });
  it('bolds as many bonuses as the plan hits, capped by the list length', () => {
    expect(guaranteedBonuses(jobApps())).toBe(3);                        // the TODO's "first 3 values"
    expect(guaranteedBonuses(withStreak(jobApps(), [1, 1, 1, 2, 2], 1))).toBe(4);
    expect(guaranteedBonuses(withStreak(jobApps(), [1, 1], 0))).toBe(2);
    expect(guaranteedBonuses(newTask())).toBe(0);
  });
});

describe('min-effort / max RP per week', () => {
  it('Job Applications: min-effort 9 RP, max 19 RP', () => {
    // plan: 5 apps Mon/Thu/Sun (1 RP each), 1 app other days (0 RP) → 19 apps = weekly min (3 RP), bonuses 1+1+1
    expect(minEffortRP(jobApps())).toBe(3 + 3 + 3);
    // 7×1 daily + 5 weekly target + 1+1+1+2+2 streak
    expect(maxRP(jobApps())).toBe(7 + 5 + 7);
  });
  it('max ignores tiers that are off and a disabled streak', () => {
    const t = { ...newTask(), streak: { enabled: false, bonuses: [9, 9] } };
    expect(maxRP(t)).toBe(7 * 1);
  });
});

describe('parseBonuses', () => {
  it('accepts 1–7 whole numbers, spaces optional', () => {
    expect(parseBonuses('1,1,1,2,2')).toEqual({ ok: true, value: [1, 1, 1, 2, 2] });
    expect(parseBonuses(' 0 , 3 ')).toEqual({ ok: true, value: [0, 3] });
    expect(parseBonuses('1,1,1,1,1,1,1').ok).toBe(true);
  });
  it('rejects empty, too many, gaps, and non-whole numbers with a message', () => {
    expect(parseBonuses('   ')).toMatchObject({ ok: false, error: expect.stringMatching(/at least one/) });
    expect(parseBonuses('1,1,1,1,1,1,1,1')).toMatchObject({ ok: false, error: expect.stringMatching(/Max 7/) });
    expect(parseBonuses('1,,2')).toMatchObject({ ok: false, error: expect.stringMatching(/Empty/) });
    for (const bad of ['1.5', '-1', 'x', '2e1']) expect(parseBonuses(`1,${bad}`)).toMatchObject({ ok: false, error: expect.stringContaining(bad) });
  });
  it('round-trips with formatBonuses', () => {
    expect(formatBonuses([1, 1, 2])).toBe('1, 1, 2');
    expect(parseBonuses(formatBonuses([4, 0, 7])).value).toEqual([4, 0, 7]);
  });
});

describe('changedFields', () => {
  it('returns an empty set for identical tasks', () => {
    expect(changedFields(cardio(), cardio()).size).toBe(0);
  });
  it('reports top-level, nested, weekly and bonus-list changes', () => {
    const a = cardio();
    let b = setTaskField(cardio(), 'name', 'Running');
    b = setTaskField(b, 'target.points', 9);
    b = setTaskField(b, 'grace.days', 2);
    b = setTaskField(b, 'weekly.target.amount', 200);
    b = setTaskField(b, 'streak.bonuses', [1, 2, 4]);
    expect([...changedFields(a, b)].sort()).toEqual(['grace.days', 'name', 'streak.bonuses', 'target.points', 'weekly.target.amount']);
  });
  it('returns null when either side is missing (new or removed task)', () => {
    expect(changedFields(null, cardio())).toBeNull();
    expect(changedFields(cardio(), undefined)).toBeNull();
  });
});

describe('priority / effort', () => {
  it('every default and new task has 1–5 ratings', () => {
    for (const t of [...DEFAULT_TASKS, newTask()]) {
      for (const k of ['priority', 'effort']) {
        expect(t[k]).toBeGreaterThanOrEqual(1);
        expect(t[k]).toBeLessThanOrEqual(RATING_MAX);
      }
    }
    expect(newTask()).toMatchObject({ priority: 3, effort: 3 });
  });
  it('clampRating keeps values whole and within 1–5 (bad input → 3)', () => {
    expect([0, 1, 2.6, 5, 9, 'x', null].map(clampRating)).toEqual([3, 1, 3, 5, 5, 3, 3]);
  });
  it('migration adds missing ratings (default 3) and leaves rated tasks alone', () => {
    const t = { ...cardio() };
    delete t.priority;
    const [rs] = migrateRulesets([{ effectiveWeek: 'w', tasks: [t] }]);
    expect(rs.tasks[0]).toMatchObject({ priority: 3, effort: 2 });
    const rated = [{ effectiveWeek: 'w', tasks: [cardio()] }];
    expect(migrateRulesets(rated)).toBe(rated);
  });
  it('changedFields reports rating changes', () => {
    expect([...changedFields(cardio(), { ...cardio(), priority: 1, effort: 5 })].sort()).toEqual(['effort', 'priority']);
  });
});

describe('sortTasks', () => {
  const list = [
    { id: 'a', priority: 2, effort: 5 },
    { id: 'b', priority: 5, effort: 1 },
    { id: 'c', priority: 2, effort: 3 },
    { id: 'd', priority: 4 }, // missing effort counts as 3
  ];
  const ids = (xs) => xs.map(x => x.id).join('');
  it('keeps ruleset order by default (as a copy)', () => {
    const out = sortTasks(list);
    expect(ids(out)).toBe('abcd');
    expect(out).not.toBe(list);
  });
  it('sorts by priority or effort in either direction, ties in ruleset order', () => {
    expect(ids(sortTasks(list, { key: 'priority', dir: 'desc' }))).toBe('bdac');
    expect(ids(sortTasks(list, { key: 'priority', dir: 'asc' }))).toBe('acdb');
    expect(ids(sortTasks(list, { key: 'effort', dir: 'asc' }))).toBe('bcda');
    expect(ids(sortTasks(list, { key: 'effort', dir: 'desc' }))).toBe('acdb');
  });
  it('does not mutate the input', () => {
    sortTasks(list, { key: 'priority' });
    expect(ids(list)).toBe('abcd');
  });
});

describe('Strength counts finished workouts, not volume', () => {
  it('the default Strength task uses the workouts metric', () => {
    const t = DEFAULT_TASKS.find(x => x.name === 'Strength');
    expect(t).toMatchObject({ metric: 'workouts', unit: 'workouts' });
    expect(METRICS.workouts.unit).toBe('workouts');
    expect(scoreWeek(t, ['4', '1', '', '', '', '', '']).days.map(d => d.tier).slice(0, 3)).toEqual(['target', 'minimum', 'none']);
  });
  it('migrates an old volume-based Strength task (keeps RP, resets amounts to workout counts)', () => {
    const old = {
      ...cardio(), name: 'Strength', metric: 'volume', unit: 'lb·reps',
      minimum: { amount: 2000, points: 2 }, target: { amount: 6000, points: 6 },
      weekly: { minimum: { amount: 0, points: 0 }, target: { amount: 18000, points: 3 } },
    };
    const [rs] = migrateRulesets([{ effectiveWeek: 'w', tasks: [old] }]);
    const t = rs.tasks[0];
    expect(t).toMatchObject({ metric: 'workouts', unit: 'workouts' });
    expect(t.minimum).toEqual({ amount: 1, points: 2 });
    expect(t.target).toEqual({ amount: 4, points: 6 });
    expect(t.weekly).toEqual({ minimum: { amount: 0, points: 0 }, target: { amount: 16, points: 3 } });
    expect(migrateRulesets([rs])[0]).toBe(rs);
  });
  it('leaves other volume tasks alone', () => {
    const lift = { ...cardio(), name: 'Bench PRs', metric: 'volume' };
    const list = [{ effectiveWeek: 'w', tasks: [lift] }];
    expect(migrateRulesets(list)).toBe(list);
  });
});
