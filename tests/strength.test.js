import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseDate, parseSets, parseWorkout, workoutToText,
  exerciseVolume, exerciseSeconds, formatSet, formatSets, normalizeRaw, exerciseSummary,
  EXERCISE_KINDS, GOAL_FIELDS, inferKind, hasGoal, setsAtGoal, goalMet, goalLabel, catalogFromHistory,
  MUSCLE_GROUPS, defaultMuscles, withMuscles,
  exerciseFinished, finishedWorkoutsByDay, DEFAULT_FINISH_SETS,
} from '../src/features/strength/strength';

afterEach(() => vi.useRealTimers());

const sets = (raw) => parseSets(raw).sets;

describe('parseDate', () => {
  it('accepts ISO dates as-is', () => {
    expect(parseDate('2026-11-20')).toBe('2026-11-20');
    expect(parseDate('  2026-11-20 ')).toBe('2026-11-20');
  });
  it('parses M/D/YYYY and M/D/YY', () => {
    expect(parseDate('11/20/2026')).toBe('2026-11-20');
    expect(parseDate('6/1/26')).toBe('2026-06-01');
  });
  it('uses the current year for M/D', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 20, 12));
    expect(parseDate('6/11')).toBe('2026-06-11');
  });
  it('returns null for unrecognised input', () => {
    expect(parseDate('SomeDate')).toBeNull();
    expect(parseDate('2026-1-2')).toBeNull();
    expect(parseDate('')).toBeNull();
  });
});

describe('parseSets', () => {
  it('parses weight × reps sets', () => {
    expect(sets('45x10 45x10')).toEqual([
      { weight: 45, reps: 10, bodyweight: false },
      { weight: 45, reps: 10, bodyweight: false },
    ]);
  });
  it('applies one weight to several following rep counts', () => {
    expect(sets('25 x10 x10 x10').map(s => [s.weight, s.reps])).toEqual([[25, 10], [25, 10], [25, 10]]);
  });
  it('switches weight mid-line', () => {
    expect(sets('45 x5   25 x20  25 x10 x10').map(s => [s.weight, s.reps]))
      .toEqual([[45, 5], [25, 20], [25, 10], [25, 10]]);
  });
  it('tolerates spacing variants', () => {
    expect(sets('25x 15')).toEqual([{ weight: 25, reps: 15, bodyweight: false }]);
    expect(sets('50x10 ')).toEqual([{ weight: 50, reps: 10, bodyweight: false }]);
  });
  it('parses timed holds', () => {
    expect(sets('55s 60s')).toEqual([{ seconds: 55 }, { seconds: 60 }]);
  });
  it('treats reps with no weight as bodyweight', () => {
    expect(sets('x15 x12')).toEqual([
      { weight: 0, reps: 15, bodyweight: true },
      { weight: 0, reps: 12, bodyweight: true },
    ]);
  });
  it('supports decimal weights', () => {
    expect(sets('2.5x10')[0].weight).toBe(2.5);
  });
  it('warns about a weight with no reps and stray characters', () => {
    const r = parseSets('45 x');
    expect(r.sets).toEqual([]);
    expect(r.warnings).toEqual(['Ignored "x"', '45 has no reps']);
  });
  it('warns for each bare number', () => {
    expect(parseSets('45 60').warnings).toEqual(['45 has no reps', '60 has no reps']);
  });
  it('returns nothing for empty input', () => {
    expect(parseSets('')).toEqual({ sets: [], warnings: [] });
  });
});

describe('parseWorkout', () => {
  const text = `
'Date'        11/20/2026
'Squat'       45x10  45x10
'Split Lunge' 25 x10 x10 x10    <- 25 lbs, 3 sets
Leg Lift 10s 10s
# a comment line

Push-ups x15 // bodyweight
`;
  it('reads the date line and each exercise', () => {
    const w = parseWorkout(text);
    expect(w.date).toBe('2026-11-20');
    expect(w.exercises.map(e => e.name)).toEqual(['Squat', 'Split Lunge', 'Leg Lift', 'Push-ups']);
  });
  it('strips comments and keeps trimmed raw set text', () => {
    const w = parseWorkout(text);
    expect(w.exercises[1].raw).toBe('25 x10 x10 x10');
    expect(w.exercises[3].raw).toBe('x15');
  });
  it('parses sets per exercise', () => {
    const w = parseWorkout(text);
    expect(w.exercises[2].sets).toEqual([{ seconds: 10 }, { seconds: 10 }]);
    expect(w.exercises[3].sets[0].bodyweight).toBe(true);
  });
  it('returns a null date without a valid date line', () => {
    expect(parseWorkout("'Date' SomeDate\nSquat 45x10").date).toBeNull();
    expect(parseWorkout('Squat 45x10').date).toBeNull();
  });
  it('keeps a name-only line with no sets', () => {
    const w = parseWorkout('Plank');
    expect(w.exercises).toEqual([{ name: 'Plank', raw: '', sets: [], warnings: [] }]);
  });
  it('accepts double-quoted names', () => {
    expect(parseWorkout('"Side Lunge" 25x5').exercises[0].name).toBe('Side Lunge');
  });
});

describe('workoutToText', () => {
  const w = { date: '2026-11-13', exercises: [{ name: 'Squat', raw: '25x10' }, { name: 'Split Lunge', raw: '25x10 25x10' }] };
  it('starts with a Date line', () => {
    expect(workoutToText(w).split('\n')[0]).toMatch(/^'Date'\s+2026-11-13$/);
  });
  it('round-trips through parseWorkout', () => {
    const back = parseWorkout(workoutToText(w));
    expect(back.date).toBe(w.date);
    expect(back.exercises.map(({ name, raw }) => ({ name, raw }))).toEqual(w.exercises);
  });
});

describe('exerciseVolume / exerciseSeconds', () => {
  it('sums weight × reps, ignoring holds and bodyweight', () => {
    expect(exerciseVolume(sets('45x10 50x10'))).toBe(950);
    expect(exerciseVolume(sets('x15 60s'))).toBe(0);
    expect(exerciseVolume([])).toBe(0);
  });
  it('sums hold seconds only', () => {
    expect(exerciseSeconds(sets('55s 60s 25x10'))).toBe(115);
    expect(exerciseSeconds(sets('25x10'))).toBe(0);
  });
});

describe('formatSet / formatSets', () => {
  it('formats each kind of set', () => {
    expect(formatSet({ weight: 25, reps: 20, bodyweight: false })).toBe('25x20');
    expect(formatSet({ weight: 0, reps: 15, bodyweight: true })).toBe('x15');
    expect(formatSet({ seconds: 60 })).toBe('60s');
  });
  it('joins sets with single spaces', () => {
    expect(formatSets(sets('25 x20 x10'))).toBe('25x20 25x10');
    expect(formatSets([])).toBe('');
  });
});

describe('normalizeRaw', () => {
  it('rewrites shorthand to one token per set', () => {
    expect(normalizeRaw('25 x20 x10')).toBe('25x20 25x10');
    expect(normalizeRaw('25 x10 x10 x10')).toBe('25x10 25x10 25x10');
    expect(normalizeRaw('55s  60s')).toBe('55s 60s');
  });
  it('is idempotent', () => {
    const once = normalizeRaw('45 x5   25 x20  25 x10 x10');
    expect(normalizeRaw(once)).toBe(once);
  });
  it('preserves the parsed sets exactly', () => {
    const raw = '45 x15 x15 x15  45 x15 90 x10';
    expect(sets(normalizeRaw(raw))).toEqual(sets(raw));
  });
  it('leaves text with warnings or no sets untouched', () => {
    expect(normalizeRaw('45 x')).toBe('45 x');
    expect(normalizeRaw('45 60')).toBe('45 60');
    expect(normalizeRaw('')).toBe('');
  });
});

describe('exerciseSummary', () => {
  const workouts = [
    { id: 2, date: '2026-11-13', exercises: [{ name: 'Squat', raw: '25x10' }, { name: 'Plank', raw: '45s 60s' }] },
    { id: 1, date: '2026-06-11', exercises: [{ name: 'squat', raw: '45x10 45x10' }, { name: 'Bridge', raw: '45x15' }] },
  ];
  const summary = exerciseSummary(workouts);
  const squat = summary.find(s => s.name === 'Squat');

  it('merges names case-insensitively, keeping the latest spelling', () => {
    expect(summary.filter(s => s.name.toLowerCase() === 'squat')).toHaveLength(1);
    expect(squat.sessions).toBe(2);
  });
  it('tracks first/last dates and last session details', () => {
    expect(squat).toMatchObject({ first: '2026-06-11', last: '2026-11-13', lastRaw: '25x10', lastVolume: 250 });
  });
  it('tracks top weight and best hold across all sessions', () => {
    expect(squat.topWeight).toBe(45);
    expect(summary.find(s => s.name === 'Plank').bestHold).toBe(60);
  });
  it('keeps history in chronological order', () => {
    expect(squat.history.map(h => h.date)).toEqual(['2026-06-11', '2026-11-13']);
  });
  it('sorts by most recent first, then name', () => {
    expect(summary.map(s => s.name)).toEqual(['Plank', 'Squat', 'Bridge']);
  });
  it('returns [] for no workouts', () => {
    expect(exerciseSummary([])).toEqual([]);
  });
});

describe('goal helpers', () => {
  it('GOAL_FIELDS covers every exercise kind', () => {
    expect(Object.keys(GOAL_FIELDS).sort()).toEqual(Object.keys(EXERCISE_KINDS).sort());
  });

  it('inferKind', () => {
    expect(inferKind(sets('55s'))).toBe('timed');
    expect(inferKind(sets('25x10'))).toBe('weighted');
    expect(inferKind(sets('x15'))).toBe('bodyweight');
    expect(inferKind([])).toBe('bodyweight');
  });

  it('hasGoal requires every field for the kind to be > 0', () => {
    expect(hasGoal('weighted', null)).toBe(false);
    expect(hasGoal('weighted', { weight: 50, reps: 10 })).toBe(false);
    expect(hasGoal('weighted', { weight: 50, reps: 10, sets: 0 })).toBe(false);
    expect(hasGoal('weighted', { weight: 50, reps: 10, sets: 2 })).toBe(true);
    expect(hasGoal('timed', { seconds: 60, sets: 2 })).toBe(true);
    expect(hasGoal('bodyweight', { reps: 15, sets: 3 })).toBe(true);
  });

  it('setsAtGoal: weighted needs both weight and reps', () => {
    const g = { weight: 50, reps: 10, sets: 2 };
    expect(setsAtGoal('weighted', g, sets('50x10 50x10'))).toBe(2);
    expect(setsAtGoal('weighted', g, sets('25x10 50x10'))).toBe(1);
    expect(setsAtGoal('weighted', g, sets('50x9 60x12'))).toBe(1);
  });
  it('setsAtGoal: bodyweight counts reps at any weight', () => {
    expect(setsAtGoal('bodyweight', { reps: 15, sets: 2 }, sets('x15 x12 25x20'))).toBe(2);
  });
  it('setsAtGoal: timed counts holds', () => {
    expect(setsAtGoal('timed', { seconds: 60, sets: 2 }, sets('60s 60s 30s'))).toBe(2);
  });
  it('setsAtGoal is 0 without a complete goal', () => {
    expect(setsAtGoal('weighted', null, sets('50x10'))).toBe(0);
  });

  it('goalMet', () => {
    const g = { weight: 50, reps: 10, sets: 2 };
    expect(goalMet('weighted', g, sets('50x10 50x10'))).toBe(true);
    expect(goalMet('weighted', g, sets('50x10'))).toBe(false);
    expect(goalMet('weighted', null, sets('50x10 50x10'))).toBe(false);
  });

  it('goalLabel', () => {
    expect(goalLabel('weighted', { weight: 50, reps: 10, sets: 3 })).toBe('3 × 10 @ 50 lb');
    expect(goalLabel('bodyweight', { reps: 15, sets: 2 })).toBe('2 × 15');
    expect(goalLabel('timed', { seconds: 60, sets: 2 })).toBe('2 × 60s');
    expect(goalLabel('timed', null)).toBe('');
  });
});

describe('catalogFromHistory', () => {
  const workouts = [
    { id: 1, date: '2026-11-13', exercises: [{ name: 'Squat', raw: '25x10' }, { name: 'Plank', raw: '60s' }, { name: 'Mystery', raw: 'x10' }] },
  ];
  it('builds entries with inferred kind, default muscles, and no goal', () => {
    const cat = catalogFromHistory(workouts);
    const byName = Object.fromEntries(cat.map(c => [c.name, c]));
    expect(byName.Squat).toMatchObject({ kind: 'weighted', goal: null, group: 'Legs', secondary: ['Glutes', 'Core'] });
    expect(byName.Plank).toMatchObject({ kind: 'timed', group: 'Core' });
    expect(byName.Mystery).toMatchObject({ kind: 'bodyweight', group: 'Other', secondary: [] });
    expect(cat.every(c => typeof c.id === 'string' && c.id.startsWith('ex'))).toBe(true);
  });
  it('skips names already in the catalog (case-insensitive)', () => {
    const cat = catalogFromHistory(workouts, [{ name: 'SQUAT' }, { name: 'plank' }]);
    expect(cat.map(c => c.name)).toEqual(['Mystery']);
  });
  it('returns [] when everything is known', () => {
    expect(catalogFromHistory([], [])).toEqual([]);
  });
});

describe('muscle groups', () => {
  it('defaultMuscles matches known names case/whitespace-insensitively', () => {
    expect(defaultMuscles('  Bench ')).toEqual({ group: 'Chest', secondary: ['Shoulders', 'Arms'] });
    expect(defaultMuscles('ROWS')).toEqual({ group: 'Back', secondary: ['Arms'] });
  });
  it('defaultMuscles falls back to Other', () => {
    expect(defaultMuscles('Kettlebell Swing')).toEqual({ group: 'Other', secondary: [] });
  });
  it('defaultMuscles returns a fresh array each call', () => {
    defaultMuscles('Squat').secondary.push('Arms');
    expect(defaultMuscles('Squat').secondary).toEqual(['Glutes', 'Core']);
  });
  it('defaults only use known muscle groups', () => {
    for (const name of ['squat', 'deadlift', 'bridge', 'rows', 'bench', 'push-ups', 'overhead press', 'curls', 'plank', 'twists']) {
      const { group, secondary } = defaultMuscles(name);
      expect(MUSCLE_GROUPS).toContain(group);
      for (const m of secondary) expect(MUSCLE_GROUPS).toContain(m);
      expect(secondary).not.toContain(group);
    }
  });
  it('withMuscles fills in missing muscle fields', () => {
    expect(withMuscles({ id: 'a', name: 'Bridge' })).toMatchObject({ group: 'Glutes', secondary: ['Legs'] });
  });
  it('withMuscles keeps an existing group and adds missing secondary', () => {
    expect(withMuscles({ name: 'Deadlift', group: 'Back' })).toEqual({ name: 'Deadlift', group: 'Back', secondary: [] });
    const full = { name: 'Squat', group: 'Glutes', secondary: ['Core'] };
    expect(withMuscles(full)).toEqual(full);
  });
});

describe('parseSets: x, × and * are interchangeable', () => {
  it('reads 25x10, 25×10 and 25*10 as one set of 10 at 25 lb', async () => {
    const { parseSets } = await import('../src/features/strength/strength');
    for (const raw of ['25x10', '25×10', '25*10', '25 × 10', '25 X10']) {
      expect(parseSets(raw)).toEqual({ sets: [{ weight: 25, reps: 10, bodyweight: false }], warnings: [] });
    }
  });
  it('mixes separators across sets and supports bodyweight ×N', async () => {
    const { parseSets, formatSets } = await import('../src/features/strength/strength');
    const { sets, warnings } = parseSets('25×10 ×12 50*5 ×8');
    expect(warnings).toEqual([]);
    expect(formatSets(sets)).toBe('25x10 25x12 50x5 50x8');
    expect(formatSets(parseSets('×15 ×12').sets)).toBe('x15 x12');
  });
  it('still warns on a stray separator with no reps', async () => {
    const { parseSets } = await import('../src/features/strength/strength');
    expect(parseSets('45 ×').warnings).toEqual(['Ignored "×"', '45 has no reps']);
  });
  it('parseWorkout splits names before × sets', async () => {
    const { parseWorkout } = await import('../src/features/strength/strength');
    const { exercises } = parseWorkout('Push-ups ×15 ×12\nBench 25×10');
    expect(exercises.map(e => e.name)).toEqual(['Push-ups', 'Bench']);
    expect(exercises[0].sets).toHaveLength(2);
  });
});

describe('weekGoalProgress (goals tracked for the current week only)', async () => {
  const { weekGoalProgress, parseSets: ps } = await import('../src/features/strength/strength');
  const g = { weight: 25, reps: 10, sets: 2 };
  const h = (date, raw) => ({ date, sets: ps(raw).sets });
  const history = [h('2026-11-05', '25x10 25x10 25x10'), h('2026-11-17', '25x10 20x10'), h('2026-11-19', '25x12 25x10')];

  it('ignores sessions before the week (11/5 does not count for week of 11/16)', () => {
    const p = weekGoalProgress('weighted', g, [history[0]], '2026-11-16');
    expect(p).toEqual({ sessions: 0, best: 0, met: false, metOn: null });
  });
  it('uses the best session within the week and the first date it was met', () => {
    expect(weekGoalProgress('weighted', g, history, '2026-11-16')).toEqual({ sessions: 2, best: 2, met: true, metOn: '2026-11-19' });
  });
  it('partial progress within the week', () => {
    expect(weekGoalProgress('weighted', g, history.slice(0, 2), '2026-11-16')).toMatchObject({ sessions: 1, best: 1, met: false });
  });
  it('excludes the next Monday', () => {
    expect(weekGoalProgress('weighted', g, [h('2026-11-23', '25x10 25x10')], '2026-11-16').sessions).toBe(0);
  });
  it('returns null without a goal', () => {
    expect(weekGoalProgress('weighted', null, history, '2026-11-16')).toBeNull();
  });
});

describe('finished workouts (Rewards Strength metric)', () => {
  const catalog = [
    { name: 'Deadlift', kind: 'weighted', goal: { weight: 50, reps: 10, sets: 2 } },
    { name: 'Plank', kind: 'timed', goal: { seconds: 60, sets: 2 } },
    { name: 'Push-ups', kind: 'bodyweight', goal: null },
  ];
  it('with a goal: finished only when goal.sets sets clear the bar', () => {
    const dl = catalog[0];
    expect(exerciseFinished(dl, parseSets('25x10 50x10').sets)).toBe(false); // 1 set at the bar
    expect(exerciseFinished(dl, parseSets('50x10 55x12').sets)).toBe(true);
    expect(exerciseFinished(catalog[1], parseSets('60s 75s').sets)).toBe(true);
    expect(exerciseFinished(catalog[1], parseSets('45s 60s').sets)).toBe(false);
  });
  it(`without a goal (or not in the catalog): finished at ${DEFAULT_FINISH_SETS}+ sets logged`, () => {
    expect(DEFAULT_FINISH_SETS).toBe(2);
    expect(exerciseFinished(catalog[2], parseSets('x15').sets)).toBe(false);
    expect(exerciseFinished(catalog[2], parseSets('x15 x12').sets)).toBe(true);
    expect(exerciseFinished(undefined, parseSets('25x10 25x10').sets)).toBe(true);
  });
  it('counts per day, matching names case-insensitively and adding up sessions on the same date', () => {
    const workouts = [
      { date: '2026-11-13', exercises: [
        { name: 'deadlift', raw: '25x10 50x10' },   // goal not met
        { name: 'Plank', raw: '60s 60s' },          // met
        { name: 'Rows', raw: '25x10 50x10' },       // no catalog entry, 2 sets → finished
      ] },
      { date: '2026-11-13', exercises: [{ name: 'Push-ups', raw: 'x10 x10 x10' }] },
      { date: '2026-11-14', exercises: [{ name: 'Squat', raw: '25x10' }] },
      { exercises: [{ name: 'Rows', raw: '1x1 1x1' }] }, // no date → ignored
    ];
    expect(finishedWorkoutsByDay(workouts, catalog)).toEqual({
      '2026-11-13': { count: 3, finished: ['Plank', 'Rows', 'Push-ups'] },
    });
    expect(finishedWorkoutsByDay([], catalog)).toEqual({});
  });
});
