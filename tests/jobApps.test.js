import { describe, it, expect } from 'vitest';
import { PURGE_DAYS, purgeCutoff, isStale, staleApplications, newestFirst, migrateApplications } from '../src/features/jobApps/jobApps';
import { STAGES, STAGE_COLORS } from '../src/lib/constants';
import APPLICATIONS from '../data/data.json';

const NOW = new Date(2026, 10, 20, 15, 30); // Nov 20 2026, local time

describe('purgeCutoff', () => {
  it('is PURGE_DAYS (30) days before today', () => {
    expect(PURGE_DAYS).toBe(30);
    expect(purgeCutoff(NOW)).toBe('2026-10-21');
  });
  it('accepts a custom day count and crosses month/year boundaries', () => {
    expect(purgeCutoff(new Date(2026, 0, 5), 10)).toBe('2025-12-26');
  });
  it('ignores the time of day', () => {
    expect(purgeCutoff(new Date(2026, 10, 20, 0, 1))).toBe(purgeCutoff(new Date(2026, 10, 20, 23, 59)));
  });
});

describe('isStale', () => {
  const cutoff = '2026-10-21';
  const app = (over) => ({ status: 'Active', stage: 'Applied', date: '2026-10-01', ...over });

  it('flags Active/Applied apps dated before the cutoff', () => {
    expect(isStale(app(), cutoff)).toBe(true);
  });
  it('keeps apps on or after the cutoff', () => {
    expect(isStale(app({ date: cutoff }), cutoff)).toBe(false);
    expect(isStale(app({ date: '2026-11-01' }), cutoff)).toBe(false);
  });
  it('never touches apps past the Applied stage', () => {
    for (const stage of ['Screening', 'Technical', 'Full Loop', 'Offer']) {
      expect(isStale(app({ stage }), cutoff)).toBe(false);
    }
  });
  it('never touches non-Active statuses', () => {
    for (const status of ['Upcoming', 'Pending Results', 'Failed', 'Ghosted', 'Withdrawn', 'Offer Received']) {
      expect(isStale(app({ status }), cutoff)).toBe(false);
    }
  });
});

describe('staleApplications', () => {
  it('returns only stale apps relative to `now`', () => {
    const apps = [
      { id: 1, status: 'Active', stage: 'Applied', date: '2026-09-01' },
      { id: 2, status: 'Active', stage: 'Applied', date: '2026-11-15' },
      { id: 3, status: 'Upcoming', stage: 'Full Loop', date: '2026-08-01' },
    ];
    expect(staleApplications(apps, NOW).map(a => a.id)).toEqual([1]);
  });
  it('returns [] for no apps', () => {
    expect(staleApplications([], NOW)).toEqual([]);
  });
});

describe('newestFirst', () => {
  it('sorts by date descending, then id descending', () => {
    const apps = [
      { id: 1, date: '2026-10-01' },
      { id: 3, date: '2026-11-01' },
      { id: 2, date: '2026-11-01' },
      { id: 4, date: '2026-09-01' },
    ];
    expect([...apps].sort(newestFirst).map(a => a.id)).toEqual([3, 2, 1, 4]);
  });
});

describe('Recruited stage removal', () => {
  it('is gone from STAGES and STAGE_COLORS', () => {
    expect(STAGES).toEqual(['Applied', 'Screening', 'Technical', 'Full Loop', 'Offer']);
    expect(Object.keys(STAGE_COLORS)).toEqual(STAGES);
  });
  it('no seed application uses a stage outside STAGES', () => {
    expect(APPLICATIONS.filter(a => !STAGES.includes(a.stage))).toEqual([]);
  });
  it('migrateApplications moves Recruited to Applied and leaves others alone', () => {
    const apps = [
      { id: 1, stage: 'Recruited', status: 'Failed' },
      { id: 2, stage: 'Screening', status: 'Active' },
    ];
    const out = migrateApplications(apps);
    expect(out).toEqual([{ id: 1, stage: 'Applied', status: 'Failed' }, apps[1]]);
    expect(out[1]).toBe(apps[1]); // unchanged objects are reused
    expect(apps[0].stage).toBe('Recruited'); // input not mutated
  });
});
