import { describe, it, expect } from 'vitest';
import { buildFunnel, filterFunnelApps, layoutFunnel, outcomeOf, bandPath } from '../src/features/jobApps/funnel';

const app = (stage, status, extra = {}) => ({ stage, status, date: '2026-11-01', ...extra });
const apps = [
  app('Applied', 'Failed'), app('Applied', 'Failed'), app('Applied', 'Active'), app('Applied', 'Ghosted'),
  app('Screening', 'Failed'), app('Screening', 'Ghosted'),
  app('Technical', 'Failed'),
  app('Full Loop', 'Upcoming'),
];

describe('funnel', () => {
  it('maps statuses to outcomes', () => {
    expect(outcomeOf({ status: 'Failed' })).toBe('Rejected');
    expect(outcomeOf({ status: 'Upcoming' })).toBe('In progress');
    expect(outcomeOf({ status: 'Offer Received' })).toBe('Offer');
    expect(outcomeOf({ status: 'weird' })).toBe('In progress');
  });

  it('counts each app at every stage up to its furthest', () => {
    const f = buildFunnel(apps);
    expect(f.total).toBe(8);
    expect(f.stages.map(s => s.reached)).toEqual([8, 4, 2, 1, 0]);
    expect(f.stages.map(s => s.advanced)).toEqual([4, 2, 1, 0, 0]);
    expect(f.stages[0].ended).toMatchObject({ Rejected: 2, 'In progress': 1, Ghosted: 1 });
    expect(f.stages[1].stepRate).toBe(0.5);
    expect(f.stages[4].stepRate).toBe(0);
  });

  it('flow is conserved: every stage = advanced + ended', () => {
    const f = buildFunnel(apps);
    for (const s of f.stages) expect(s.advanced + Object.values(s.ended).reduce((a, b) => a + b, 0)).toBe(s.reached);
    expect(f.outcomes.reduce((n, o) => n + o.count, 0)).toBe(f.total);
  });

  it('only emits non-zero links, with outcome targets prefixed', () => {
    const f = buildFunnel(apps);
    expect(f.links.every(l => l.value > 0)).toBe(true);
    expect(f.links).toContainEqual({ source: 'Applied', target: 'Screening', value: 4, kind: 'advance' });
    expect(f.links).toContainEqual({ source: 'Full Loop', target: '→ In progress', value: 1, kind: 'outcome' });
  });

  it('filters by date and resume (missing resume = not-given)', () => {
    const list = [app('Applied', 'Failed', { date: '2026-01-01', resume: 'resume-b' }), app('Applied', 'Failed', { date: '2026-11-10' })];
    expect(filterFunnelApps(list, { since: '2026-06-01' })).toHaveLength(1);
    expect(filterFunnelApps(list, { resume: 'not-given' })).toEqual([list[1]]);
  });

  it('layout bands fill each node exactly', () => {
    const f = buildFunnel(apps);
    const { nodes, bands } = layoutFunnel(f, { width: 900, height: 360 });
    for (const n of nodes) {
      const out = bands.filter(b => b.source === n.id).reduce((s, b) => s + b.h, 0);
      const inn = bands.filter(b => b.target === n.id).reduce((s, b) => s + b.h, 0);
      if (n.kind === 'outcome') expect(inn).toBeCloseTo(n.h);
      else if (n.value) expect(out).toBeCloseTo(n.h);
    }
    expect(bandPath(bands[0])).toMatch(/^M[\d.]+,[\d.]+ C/);
  });

  it('handles no apps', () => {
    const f = buildFunnel([]);
    expect(f.total).toBe(0);
    expect(layoutFunnel(f).bands).toEqual([]);
  });
});
