import { describe, it, expect } from 'vitest';
import { mondayOf, weeklyEarnings, dailyEarnings } from '../src/features/rewards/wallet';

const earn = (date, points) => ({ id: date + points, date, type: 'earn', points });
const spend = (date, points) => ({ id: date + 's' + points, date, type: 'spend', points });

describe('mondayOf', () => {
  it('returns the Monday of the week (Sun belongs to the week before)', () => {
    expect(mondayOf('2026-11-16')).toBe('2026-11-16'); // Mon
    expect(mondayOf('2026-11-22')).toBe('2026-11-16'); // Sun
    expect(mondayOf('2026-11-23')).toBe('2026-11-23');
    expect(mondayOf('2026-01-01')).toBe('2025-12-29'); // across a year boundary
  });
});

describe('weeklyEarnings', () => {
  it('is empty without ledger entries', () => {
    expect(weeklyEarnings([], '2026-11-22')).toEqual([]);
  });
  it('sums per Mon–Sun week, fills gap weeks with zeros, and tracks the all-time total', () => {
    const ledger = [earn('2026-11-02', 5), earn('2026-11-08', 3), spend('2026-11-08', 4), earn('2026-11-17', 10)];
    expect(weeklyEarnings(ledger, '2026-11-22')).toEqual([
      { week: '2026-11-02', earned: 8, spent: 4, total: 8 },
      { week: '2026-11-09', earned: 0, spent: 0, total: 8 },
      { week: '2026-11-16', earned: 10, spent: 0, total: 18 },
    ]);
  });
  it('extends through the given week so the current week shows even with no entries yet', () => {
    const rows = weeklyEarnings([earn('2026-11-02', 1)], '2026-11-18');
    expect(rows.map(r => r.week)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(rows.at(-1)).toMatchObject({ earned: 0, total: 1 });
  });
  it('ignores entries without a date', () => {
    expect(weeklyEarnings([{ type: 'earn', points: 9 }, earn('2026-11-16', 2)], '2026-11-16')).toEqual([
      { week: '2026-11-16', earned: 2, spent: 0, total: 2 },
    ]);
  });
});

describe('dailyEarnings', () => {
  it('returns Mon–Sun with per-day sums and a running all-time total carried in from earlier weeks', () => {
    const ledger = [earn('2026-11-02', 5), earn('2026-11-17', 2), earn('2026-11-17', 1), spend('2026-11-19', 3), earn('2026-11-22', 4)];
    const days = dailyEarnings(ledger, '2026-11-19'); // any day of the week works
    expect(days.map(d => d.date)).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']);
    expect(days.map(d => d.earned)).toEqual([0, 3, 0, 0, 0, 0, 4]);
    expect(days[3].spent).toBe(3);
    expect(days.map(d => d.total)).toEqual([5, 8, 8, 8, 8, 8, 12]);
  });
});
