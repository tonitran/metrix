import { describe, it, expect } from 'vitest';
import {
  CARDIO_TYPES, EFFORT_LEVELS, EFFORT_LABELS, newSession, nextCardioId, parseField,
  applyCardioEdit, validateSession, sortNewestFirst, cardioTotals, cardioMinutesByDay,
} from '../src/features/cardio/cardio';
import { formatBpm } from '../src/features/cardio/cardio';
import { parseCsv, parseLegacyCardioCell, legacyDates, importLegacyCardio } from '../src/features/cardio/legacyImport';

const s = (id, date, minutes, extra = {}) => ({ id, date, type: 'Run', effort: 2, minutes, ...extra });

describe('constants & defaults', () => {
  it('has the four types and efforts 1–3 (3 = hardest)', () => {
    expect(CARDIO_TYPES).toEqual(['Walk', 'Jog', 'Run', 'Static HIIT']);
    expect(EFFORT_LEVELS).toEqual([1, 2, 3]);
    expect(EFFORT_LABELS[3]).toMatch(/Hard/);
  });
  it('newSession defaults to a 30-min easy walk', () => {
    expect(newSession(4, '2026-11-20')).toEqual({ id: 4, date: '2026-11-20', type: 'Walk', effort: 1, minutes: 30, avgBpm: null, maxBpm: null });
    expect(newSession(1).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('nextCardioId is max + 1', () => {
    expect(nextCardioId([])).toBe(1);
    expect(nextCardioId([s(3, 'x', 1), s(8, 'x', 1)])).toBe(9);
  });
});

describe('parseField / applyCardioEdit', () => {
  const e = s(1, '2026-11-20', 30);
  it('accepts valid values per field', () => {
    expect(applyCardioEdit(e, 'date', '2026-11-21').date).toBe('2026-11-21');
    expect(applyCardioEdit(e, 'type', 'Static HIIT').type).toBe('Static HIIT');
    expect(applyCardioEdit(e, 'effort', '3').effort).toBe(3);
    expect(applyCardioEdit(e, 'minutes', ' 45 ').minutes).toBe(45);
  });
  it('returns the same object for invalid or unchanged input', () => {
    for (const [f, raw] of [
      ['date', '2026-02-30'], ['date', '11/20/2026'], ['date', ''],
      ['type', 'Swim'], ['effort', '0'], ['effort', '4'], ['effort', '1.5'],
      ['minutes', '0'], ['minutes', '-5'], ['minutes', '12.5'], ['minutes', '601'], ['minutes', ''],
      ['minutes', '30'], ['type', 'Run'], ['id', '9'],
    ]) expect(applyCardioEdit(e, f, raw)).toBe(e);
  });
  it('parseField rejects unknown fields', () => {
    expect(parseField('nope', 'x')).toEqual({ ok: false });
  });
});

describe('validateSession', () => {
  it('normalizes a valid add-row form', () => {
    expect(validateSession({ id: 2, date: '2026-11-20', type: 'Jog', effort: '2', minutes: '25' }))
      .toEqual({ ok: true, value: { id: 2, date: '2026-11-20', type: 'Jog', effort: 2, minutes: 25, avgBpm: null, maxBpm: null } });
  });
  it('names the first invalid field', () => {
    expect(validateSession({ id: 2, date: '2026-11-20', type: 'Jog', effort: 2, minutes: '' })).toEqual({ ok: false, field: 'minutes' });
    expect(validateSession({ id: 2, date: 'bad', type: 'Jog', effort: 2, minutes: 5 })).toEqual({ ok: false, field: 'date' });
  });
});

describe('sortNewestFirst', () => {
  it('sorts by date desc, then newest id first, without mutating', () => {
    const list = [s(1, '2026-11-18', 10), s(2, '2026-11-20', 10), s(3, '2026-11-18', 10)];
    expect(sortNewestFirst(list).map(x => x.id)).toEqual([2, 3, 1]);
    expect(list.map(x => x.id)).toEqual([1, 2, 3]);
  });
});

describe('cardioTotals', () => {
  it('counts all-time and the Mon–Sun week only', () => {
    const list = [s(1, '2026-11-15', 20), s(2, '2026-11-16', 30), s(3, '2026-11-22', 15), s(4, '2026-11-23', 40)];
    expect(cardioTotals(list, '2026-11-16')).toEqual({ sessions: 4, minutes: 105, weekSessions: 2, weekMinutes: 45 });
    expect(cardioTotals([], '2026-11-16')).toEqual({ sessions: 0, minutes: 0, weekSessions: 0, weekMinutes: 0 });
  });
});

describe('cardioMinutesByDay', () => {
  it('adds up sessions on the same day', () => {
    expect(cardioMinutesByDay([s(1, '2026-11-20', 20), s(2, '2026-11-20', 15), s(3, '2026-11-21', 30)]))
      .toEqual({ '2026-11-20': 35, '2026-11-21': 30 });
  });
});

describe('BPM (avg / max)', () => {
  const e = s(1, '2026-11-20', 30);
  it('parses "avg / max", either side alone, or blank', () => {
    expect(applyCardioEdit(e, 'bpm', '151 / 181')).toMatchObject({ avgBpm: 151, maxBpm: 181 });
    expect(applyCardioEdit(e, 'bpm', '140')).toMatchObject({ avgBpm: 140, maxBpm: null });
    expect(applyCardioEdit(e, 'bpm', '/175')).toMatchObject({ avgBpm: null, maxBpm: 175 });
    const withBpm = { ...e, avgBpm: 150, maxBpm: 170 };
    expect(applyCardioEdit(withBpm, 'bpm', '')).toMatchObject({ avgBpm: null, maxBpm: null });
  });
  it('rejects out-of-range, max below avg, and junk (same object back)', () => {
    for (const raw of ['20', '151 / 300', '170 / 150', 'fast', '150 160']) expect(applyCardioEdit(e, 'bpm', raw)).toBe(e);
    const withBpm = { ...e, avgBpm: 150, maxBpm: null };
    expect(applyCardioEdit(withBpm, 'bpm', '150')).toBe(withBpm); // unchanged
  });
  it('formats for the table', () => {
    expect(formatBpm({ avgBpm: 151, maxBpm: 181 })).toBe('151 / 181');
    expect(formatBpm({ avgBpm: 151, maxBpm: null })).toBe('151 / —');
    expect(formatBpm({ avgBpm: null, maxBpm: null })).toBe('');
    expect(formatBpm({})).toBe('');
  });
  it('validateSession accepts optional BPM from the add row', () => {
    const base = { id: 1, date: '2026-11-20', type: 'Run', effort: '3', minutes: '20' };
    expect(validateSession(base).value).toMatchObject({ avgBpm: null, maxBpm: null });
    expect(validateSession({ ...base, bpm: '160/185' }).value).toMatchObject({ avgBpm: 160, maxBpm: 185 });
    expect(validateSession({ ...base, bpm: '999' })).toEqual({ ok: false, field: 'bpm' });
  });
});

describe('legacy CSV import', () => {
  it('parseCsv handles quotes, escaped quotes and newlines inside quotes', () => {
    expect(parseCsv('a,"b, c","d ""e""",\n"x\ny",z\n')).toEqual([['a', 'b, c', 'd "e"', ''], ['x\ny', 'z']]);
  });
  it('parses cells with defaults (15 min, Walk, effort 1)', () => {
    expect(parseLegacyCardioCell('15m,136-181 bpm,151 bpm avg')).toEqual({ type: 'Walk', minutes: 15, effort: 1, avgBpm: 151, maxBpm: 181 });
    expect(parseLegacyCardioCell('25,N/A,156 bpm avg,Effort 3')).toEqual({ type: 'Walk', minutes: 25, effort: 3, avgBpm: 156, maxBpm: null });
    expect(parseLegacyCardioCell('25m,N/A,?,Effort 1')).toMatchObject({ minutes: 25, effort: 1, avgBpm: null });
    expect(parseLegacyCardioCell('37m Powerwalk')).toMatchObject({ type: 'Walk', minutes: 37 });
    expect(parseLegacyCardioCell('Arcade')).toEqual({ type: 'Walk', minutes: 15, effort: 1, avgBpm: null, maxBpm: null });
    expect(parseLegacyCardioCell('Hiked')).toMatchObject({ type: 'Walk', minutes: 15 });
  });
  it('picks the hardest type mentioned', () => {
    expect(parseLegacyCardioCell('Walked / Jogged').type).toBe('Jog');
    expect(parseLegacyCardioCell('Walked / Jogged / Sprinted').type).toBe('Run');
    expect(parseLegacyCardioCell("Sprinted - Don't do this.").type).toBe('Run');
    expect(parseLegacyCardioCell('45m Ran')).toMatchObject({ type: 'Run', minutes: 45 });
    expect(parseLegacyCardioCell('30m jog + stretch')).toMatchObject({ type: 'Jog', minutes: 30 });
    expect(parseLegacyCardioCell('Jogged 15m')).toMatchObject({ type: 'Jog', minutes: 15 });
    expect(parseLegacyCardioCell('Park + Arcade').type).toBe('Walk');
  });
  it('skips empty and "0m / 20m" (nothing done)', () => {
    expect(parseLegacyCardioCell('')).toBeNull();
    expect(parseLegacyCardioCell('0m / 20m')).toBeNull();
  });
  it('legacyDates rolls the year over Dec → Jan', () => {
    expect(legacyDates(['Monday, January 19', 'Thursday, December 31', 'Friday, January 1', 'nope'], 2026))
      .toEqual(['2026-01-19', '2026-12-31', '2027-01-01', null]);
  });
  it('importLegacyCardio reads only the Cardio column and reports skips', () => {
    const csv = [
      ',,,Fitness,,Piano',
      ',Sleep,Comment,Cardio,Strength,',
      '"Monday, January 19",8h,note,"15m,136-181 bpm,151 bpm avg",Light HIIT,',
      '"Tuesday, January 20",,,,"Squats\n3x10",',
      '"Monday, January 26",,,0m / 20m,,',
      '"Thursday, December 31",,,Walked / Jogged,,',
      '"Friday, January 1",,,20m,,',
    ].join('\n');
    const { sessions, skipped } = importLegacyCardio(csv, 2026);
    expect(sessions).toEqual([
      { date: '2026-01-19', type: 'Walk', minutes: 15, effort: 1, avgBpm: 151, maxBpm: 181 },
      { date: '2026-12-31', type: 'Jog', minutes: 15, effort: 1, avgBpm: null, maxBpm: null },
      { date: '2027-01-01', type: 'Walk', minutes: 20, effort: 1, avgBpm: null, maxBpm: null },
    ]);
    expect(skipped).toEqual([{ label: 'Monday, January 26', cell: '0m / 20m', reason: '0 minutes' }]);
  });
});
