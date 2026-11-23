import { describe, it, expect } from 'vitest';
import { serializeNav, applyNavOrder, moveGroup, moveView, isDefaultOrder } from '../src/lib/navOrder';

const D = [
  { label: 'A', views: [['a1', 'A1'], ['a2', 'A2'], ['a3', 'A3']] },
  { label: 'B', views: [['b1', 'B1'], ['b2', 'B2']] },
  { label: 'C', views: [['c1', 'C1']] },
];
const ids = (groups) => serializeNav(groups).map(g => `${g.label}:${g.views.join(',')}`).join(' | ');

describe('applyNavOrder', () => {
  it('returns defaults when nothing (or junk) is saved', () => {
    expect(applyNavOrder(D, null)).toBe(D);
    expect(applyNavOrder(D, 'x')).toBe(D);
    expect(ids(applyNavOrder(D, [{}, null]))).toBe('A:a1,a2,a3 | B:b1,b2 | C:c1');
  });
  it('round-trips a saved order', () => {
    const custom = moveView(moveGroup(D, 'C', 'A', false), 'a3', 'B', 'b1', false);
    expect(ids(applyNavOrder(D, serializeNav(custom)))).toBe('C:c1 | A:a1,a2 | B:a3,b1,b2');
  });
  it('drops unknown sections/views and duplicates', () => {
    const saved = [{ label: 'Z', views: ['a1'] }, { label: 'B', views: ['zz', 'b2', 'b2', 'b1'] }, { label: 'B', views: [] }];
    expect(ids(applyNavOrder(D, saved))).toBe('B:b2,b1 | A:a1,a2,a3 | C:c1');
  });
  it('appends new views to their default section and new sections at the end', () => {
    const saved = [{ label: 'B', views: ['b1'] }, { label: 'A', views: ['a2'] }];
    expect(ids(applyNavOrder(D, saved))).toBe('B:b1,b2 | A:a2,a1,a3 | C:c1');
  });
  it('drops sections that end up empty', () => {
    const saved = [{ label: 'A', views: ['a1', 'a2', 'a3', 'c1'] }, { label: 'C', views: [] }];
    expect(ids(applyNavOrder(D, saved))).toBe('A:a1,a2,a3,c1 | B:b1,b2');
  });
});

describe('moveGroup', () => {
  it('moves before / after a target', () => {
    expect(ids(moveGroup(D, 'C', 'A', false))).toBe('C:c1 | A:a1,a2,a3 | B:b1,b2');
    expect(ids(moveGroup(D, 'A', 'C', true))).toBe('B:b1,b2 | C:c1 | A:a1,a2,a3');
  });
  it('returns the same array for no-ops and unknown labels', () => {
    expect(moveGroup(D, 'A', 'A', true)).toBe(D);
    expect(moveGroup(D, 'A', 'B', false)).toBe(D); // already before B
    expect(moveGroup(D, 'X', 'B', false)).toBe(D);
    expect(moveGroup(D, 'A', 'X', false)).toBe(D);
  });
});

describe('moveView', () => {
  it('reorders within a section', () => {
    expect(ids(moveView(D, 'a3', 'A', 'a1', false))).toBe('A:a3,a1,a2 | B:b1,b2 | C:c1');
    expect(ids(moveView(D, 'a1', 'A', 'a3', true))).toBe('A:a2,a3,a1 | B:b1,b2 | C:c1');
  });
  it('moves across sections, before/after a view or to the end', () => {
    expect(ids(moveView(D, 'a2', 'B', 'b2', false))).toBe('A:a1,a3 | B:b1,a2,b2 | C:c1');
    expect(ids(moveView(D, 'a2', 'C', null, false))).toBe('A:a1,a3 | B:b1,b2 | C:c1,a2');
  });
  it("refuses to empty a section and ignores no-ops", () => {
    expect(moveView(D, 'c1', 'A', null, false)).toBe(D);
    expect(moveView(D, 'a1', 'A', 'a1', true)).toBe(D);
    expect(moveView(D, 'a1', 'A', 'a2', false)).toBe(D); // already before a2
    expect(moveView(D, 'zz', 'A', null, false)).toBe(D);
    expect(moveView(D, 'a1', 'X', null, false)).toBe(D);
  });
  it('does not mutate the input', () => {
    const before = ids(D);
    moveView(D, 'a2', 'B', null, false);
    expect(ids(D)).toBe(before);
  });
});

describe('isDefaultOrder', () => {
  it('detects a customized nav', () => {
    expect(isDefaultOrder(D, D)).toBe(true);
    expect(isDefaultOrder(moveGroup(D, 'C', 'A', false), D)).toBe(false);
  });
});
