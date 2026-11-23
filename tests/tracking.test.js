import { describe, it, expect } from 'vitest';
import {
  TRACKING_START, RULE_OVERRIDES, LEETCODE_TYPES, jobAppsByDay, leetcodePointsByDay, sourcesByDay,
  weekDates, amountsFor, rulesForWeek, ruleHash, autoId, creditFor, finishedWeeks,
  settleWeeks, findStale, staleKey, recalculate,
} from '../src/features/rewards/tracking';
import { DEFAULT_TASKS, migrateRulesets, setTaskField, defaultSourceFor, SOURCES } from '../src/features/rewards/rewards';
import { walletTotals } from '../src/features/rewards/wallet';

const clone = (x) => structuredClone(x);
// Job Applications default: 5 apps → 1 RP/day, week 10 → 3 / 25 → 5, grace 2, streak [1,1,1,2,2].
const jobs = () => clone(DEFAULT_TASKS.find(t => t.name === 'Job Applications'));
const OV = []; // most tests run without the one-time override

describe('sources', () => {
  it('jobAppsByDay counts applications per date', () => {
    expect(jobAppsByDay([{ date: '2026-11-16' }, { date: '2026-11-16' }, { date: '2026-11-17' }, {}])).toEqual({ '2026-11-16': 2, '2026-11-17': 1 });
  });
  it('leetcodePointsByDay sums LeetCode, Interview and Review points only', () => {
    expect(LEETCODE_TYPES).toEqual(['LeetCode', 'Interview', 'Review']);
    const practice = [
      { date: '2026-11-16', type: 'LeetCode', points: 2 },
      { date: '2026-11-16', type: 'Interview', points: '3' },
      { date: '2026-11-17', type: 'Review', points: 1 },
      { date: '2026-11-17', type: 'System Design', points: 9 },
      { date: '2026-11-17', type: 'Prep', points: 9 },
      { date: '2026-11-18', type: 'LeetCode', points: null },
    ];
    expect(leetcodePointsByDay(practice)).toEqual({ '2026-11-16': 5, '2026-11-17': 1 });
  });
  it('sourcesByDay marks unavailable sources as null', () => {
    const s = sourcesByDay({ applications: [{ date: '2026-11-16' }], cardio: [{ date: '2026-11-16', minutes: 20 }] });
    expect(s).toEqual({ jobApps: { '2026-11-16': 1 }, leetcode: null, strength: null, cardio: { '2026-11-16': 20 } });
    const st = sourcesByDay({ workouts: [{ date: '2026-11-17', exercises: [{ name: 'Rows', raw: '25x10 25x10' }] }], exercises: [] });
    expect(st.strength).toEqual({ '2026-11-17': 1 });
  });
});

describe('task sources (rewards.js)', () => {
  it('defaults map by name and lock the metric', () => {
    expect(['Job Applications', 'LeetCode', 'Strength', 'Cardio', 'Piano', 'Japanese'].map(defaultSourceFor))
      .toEqual(['jobApps', 'leetcode', 'strength', 'cardio', null, null]);
    expect(DEFAULT_TASKS.find(t => t.name === 'Piano').source).toBeNull();
    const t = setTaskField({ ...jobs(), metric: 'minutes', unit: 'min' }, 'source', 'cardio');
    expect(t).toMatchObject({ source: 'cardio', metric: SOURCES.cardio.metric, unit: 'min' });
    expect(setTaskField(jobs(), 'source', null).metric).toBe('count');
  });
  it('migration adds source by name once', () => {
    const old = { ...jobs() };
    delete old.source;
    const once = migrateRulesets([{ effectiveWeek: 'w', tasks: [old, { ...old, id: 'x', name: 'Piano' }] }]);
    expect(once[0].tasks.map(t => t.source)).toEqual(['jobApps', null]);
    expect(migrateRulesets(once)).toBe(once);
  });
});

describe('weeks & rules', () => {
  it('weekDates / amountsFor cover Mon–Sun', () => {
    expect(weekDates('2026-11-16')).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']);
    expect(amountsFor({ '2026-11-17': 3, '2026-11-22': 1, '2026-11-23': 9 }, '2026-11-16')).toEqual([0, 3, 0, 0, 0, 0, 1]);
    expect(amountsFor(null, '2026-11-16')).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
  it('finishedWeeks stops before the current week', () => {
    expect(finishedWeeks('2026-11-22', '2026-11-02')).toEqual(['2026-11-02', '2026-11-09']); // Sunday: Nov 16 week not done
    expect(finishedWeeks('2026-11-23', '2026-11-02')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(finishedWeeks('2026-09-21')).toEqual([]);
  });
  it('one-time exception: Sep 21 → Nov 15 use the Nov 16 rules; later weeks are normal', () => {
    expect(TRACKING_START).toBe('2026-09-21');
    expect(RULE_OVERRIDES).toEqual([{ from: '2026-09-21', to: '2026-11-15', useRulesetOf: '2026-11-16' }]);
    const rulesets = [{ effectiveWeek: '2026-11-16', tasks: [] }, { effectiveWeek: '2026-11-30', tasks: [] }];
    expect(rulesForWeek(rulesets, '2026-09-21').effectiveWeek).toBe('2026-11-16');
    expect(rulesForWeek(rulesets, '2026-11-09').effectiveWeek).toBe('2026-11-16');
    expect(rulesForWeek(rulesets, '2026-11-16').effectiveWeek).toBe('2026-11-16');
    expect(rulesForWeek(rulesets, '2026-11-23').effectiveWeek).toBe('2026-11-16');
    expect(rulesForWeek(rulesets, '2026-11-30').effectiveWeek).toBe('2026-11-30');
    expect(rulesForWeek(rulesets, '2026-09-14')).toBeNull();
    // if the Nov 16 ruleset is gone, fall back to the normal lookup
    expect(rulesForWeek([rulesets[1]], '2026-10-05')).toBeNull();
  });
});

describe('creditFor', () => {
  it('scores the week with the engine and records inputs + rules fingerprint', () => {
    const t = jobs();
    const c = creditFor(t, '2026-11-16', [5, 5, 0, 5, 0, 0, 1]);
    // daily 3×1; week 16 apps → weekly min 3 RP; streak Mon,Tue,Thu = 1+1+1
    expect(c).toMatchObject({
      id: autoId('2026-11-16', t.id), type: 'earn', auto: true, week: '2026-11-16', date: '2026-11-22',
      taskId: t.id, taskName: 'Job Applications', section: 'Job Apps', points: 9,
      breakdown: { daily: 3, weekly: 3, streak: 3, penalty: 0 }, inputs: [5, 5, 0, 5, 0, 0, 1], rules: ruleHash(t),
    });
  });
  it('can be negative when the penalty outweighs earnings', () => {
    const t = { ...jobs(), grace: { days: 0, penalty: 10 } };
    expect(creditFor(t, '2026-11-16', [5, 0, 0, 0, 0, 0, 0]).points).toBe(1 + 0 + 1 - 10);
  });
});

describe('settleWeeks', () => {
  const t = jobs();
  const rulesets = [{ effectiveWeek: '2026-11-02', tasks: [t, { ...jobs(), id: 'manual', name: 'Piano', source: null }] }];
  const byDay = { jobApps: { '2026-11-03': 5 }, leetcode: null, strength: null, cardio: null };
  const args = { rulesets, byDay, today: '2026-11-23', from: '2026-10-26', overrides: OV };

  it('credits each finished week once per tracked task, skipping weeks without rules and untracked tasks', () => {
    const add = settleWeeks({ ...args, ledger: [] });
    expect(add.map(e => e.id)).toEqual([autoId('2026-11-02', t.id), autoId('2026-11-09', t.id), autoId('2026-11-16', t.id)]);
    expect(add[0].points).toBe(1 + 0 + 1); // Tue: target day + streak b1; 5 apps < weekly min 10
    expect(settleWeeks({ ...args, ledger: add })).toEqual([]); // idempotent
  });
  it('skips sources that are not loaded', () => {
    expect(settleWeeks({ ...args, byDay: { ...byDay, jobApps: null }, ledger: [] })).toEqual([]);
  });
  it('never credits the current week', () => {
    expect(settleWeeks({ ...args, today: '2026-11-22', ledger: [] }).map(e => e.week)).toEqual(['2026-11-02', '2026-11-09']);
  });
});

describe('findStale / recalculate', () => {
  const t = jobs();
  const rulesets = [{ effectiveWeek: '2026-11-02', tasks: [t] }];
  const byDay = { jobApps: { '2026-11-03': 5, '2026-11-10': 5 }, leetcode: null, strength: null, cardio: null };
  const base = { rulesets, today: '2026-11-23', from: '2026-11-02', overrides: OV };
  const manual = { id: 1, type: 'earn', points: 4, note: 'Manual', date: '2026-11-04' };
  const spend = { id: 2, type: 'spend', points: 3, note: 'Prize', date: '2026-11-05' };
  const ledger = [manual, spend, ...settleWeeks({ ...base, byDay, ledger: [] })];

  it('reports nothing when data and rules match', () => {
    expect(findStale({ ...base, byDay, ledger })).toEqual([]);
  });
  it('flags only the task, from the earliest week whose data changed', () => {
    const changed = { ...byDay, jobApps: { ...byDay.jobApps, '2026-11-11': 7 } };
    const stale = findStale({ ...base, byDay: changed, ledger });
    expect(stale).toEqual([{ taskId: t.id, taskName: 'Job Applications', section: 'Job Apps', fromWeek: '2026-11-09', reasons: new Set(['data']) }]);
    expect(staleKey(stale)).toBe(`${t.id}@2026-11-09:data`);
  });
  it('flags rule changes for credited weeks', () => {
    const edited = [{ effectiveWeek: '2026-11-02', tasks: [setTaskField(t, 'target.points', 4)] }];
    expect(findStale({ ...base, rulesets: edited, byDay, ledger })[0]).toMatchObject({ fromWeek: '2026-11-02', reasons: new Set(['rules']) });
  });
  it('flags credits whose task disappeared from the rules; ignores unloaded sources', () => {
    expect(findStale({ ...base, rulesets: [{ effectiveWeek: '2026-11-02', tasks: [] }], byDay, ledger })[0].reasons).toEqual(new Set(['rules']));
    expect(findStale({ ...base, byDay: { ...byDay, jobApps: null }, ledger })).toEqual([]);
  });
  it('recalculate re-credits affected weeks and keeps manual entries and spends', () => {
    const changed = { ...byDay, jobApps: { ...byDay.jobApps, '2026-11-11': 7 } };
    const stale = findStale({ ...base, byDay: changed, ledger });
    const next = recalculate({ ...base, byDay: changed, ledger, stale });
    expect(next).toContain(manual);
    expect(next).toContain(spend);
    expect(next.find(e => e.week === '2026-11-02')).toBe(ledger.find(e => e.week === '2026-11-02')); // before fromWeek: untouched
    const nov9 = next.find(e => e.week === '2026-11-09');
    expect(nov9.inputs).toEqual([0, 5, 7, 0, 0, 0, 0]);
    expect(nov9.points).toBe(2 + 3 + 2); // Tue + Wed targets; 12 apps ≥ weekly min 10 → 3; streak 1+1
    expect(findStale({ ...base, byDay: changed, ledger: next })).toEqual([]);
    expect(next.filter(e => e.auto)).toHaveLength(3);
    expect(walletTotals({ ledger: next }).spent).toBe(3);
  });
  it('recalculate drops credits whose task no longer exists', () => {
    const empty = [{ effectiveWeek: '2026-11-02', tasks: [] }];
    const stale = findStale({ ...base, rulesets: empty, byDay, ledger });
    expect(recalculate({ ...base, rulesets: empty, byDay, ledger, stale })).toEqual([manual, spend]);
  });
});
