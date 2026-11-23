import { describe, it, expect } from 'vitest';
import {
  PREP_STATUSES, SORTERS, nextSort, filterQuestions, visibleOrder, nextId,
  duplicateQuestion, togglePin, moveQuestion, sameGroup, neighborInGroup,
} from '../src/features/behavioral/behavioral';

const q = (id, over = {}) => ({ id, category: 'Cat', question: `Q${id}`, status: 'Not Started', deepDive: '', ...over });
const ids = (list) => list.map(x => x.id);

describe('PREP_STATUSES / SORTERS', () => {
  it('orders statuses by prep progress', () => {
    expect(PREP_STATUSES).toEqual(['Not Started', 'Drafted', 'Ready']);
    const list = [q(1, { status: 'Ready' }), q(2, { status: 'Not Started' }), q(3, { status: 'Drafted' })];
    expect(ids([...list].sort(SORTERS.status))).toEqual([2, 3, 1]);
  });
  it('sorts category and question alphabetically', () => {
    const list = [q(1, { category: 'b', question: 'z' }), q(2, { category: 'a', question: 'y' })];
    expect(ids([...list].sort(SORTERS.category))).toEqual([2, 1]);
    expect(ids([...list].sort(SORTERS.question))).toEqual([2, 1]);
  });
});

describe('nextSort', () => {
  it('cycles asc → desc → off on the same key', () => {
    let s = { key: null, dir: 1 };
    s = nextSort(s, 'status'); expect(s).toEqual({ key: 'status', dir: 1 });
    s = nextSort(s, 'status'); expect(s).toEqual({ key: 'status', dir: -1 });
    s = nextSort(s, 'status'); expect(s).toEqual({ key: null, dir: 1 });
  });
  it('switching keys starts ascending', () => {
    expect(nextSort({ key: 'status', dir: -1 }, 'category')).toEqual({ key: 'category', dir: 1 });
  });
});

describe('filterQuestions', () => {
  const list = [
    q(1, { status: 'Ready', question: 'Tell me about yourself' }),
    q(2, { status: 'Drafted', category: 'Conflict' }),
    q(3, { deepDive: 'The migration project' }),
  ];
  it('returns everything by default', () => {
    expect(ids(filterQuestions(list))).toEqual([1, 2, 3]);
  });
  it('filters by status', () => {
    expect(ids(filterQuestions(list, { status: 'Drafted' }))).toEqual([2]);
  });
  it('searches category, question and deep dive case-insensitively', () => {
    expect(ids(filterQuestions(list, { search: '  YOURSELF ' }))).toEqual([1]);
    expect(ids(filterQuestions(list, { search: 'conflict' }))).toEqual([2]);
    expect(ids(filterQuestions(list, { search: 'migration' }))).toEqual([3]);
  });
});

describe('visibleOrder', () => {
  const list = [q(1, { question: 'c' }), q(2, { question: 'a', pinnedAt: 5 }), q(3, { question: 'b' }), q(4, { question: 'd', pinnedAt: 9 })];
  it('puts pinned first, keeping saved order within groups', () => {
    expect(ids(visibleOrder(list))).toEqual([2, 4, 1, 3]);
  });
  it('applies the column sort within each group', () => {
    expect(ids(visibleOrder(list, { key: 'question', dir: 1 }))).toEqual([2, 4, 3, 1]);
    expect(ids(visibleOrder(list, { key: 'question', dir: -1 }))).toEqual([4, 2, 1, 3]);
  });
  it('does not mutate the input', () => {
    const copy = [...list];
    visibleOrder(list, { key: 'question', dir: 1 });
    expect(list).toEqual(copy);
  });
});

describe('nextId', () => {
  it('is max id + 1, or 1 for an empty list', () => {
    expect(nextId([q(3), q(7), q(5)])).toBe(8);
    expect(nextId([])).toBe(1);
  });
});

describe('duplicateQuestion', () => {
  it('inserts a full copy with a new id right below the original', () => {
    const list = [q(1), q(2, { status: 'Ready', deepDive: 'story', pinnedAt: 3 }), q(3)];
    const { list: out, newId } = duplicateQuestion(list, 2);
    expect(newId).toBe(4);
    expect(ids(out)).toEqual([1, 2, 4, 3]);
    expect(out[2]).toEqual({ ...list[1], id: 4 });
    expect(list).toHaveLength(3); // input untouched
  });
  it('is a no-op for an unknown id', () => {
    const list = [q(1)];
    expect(duplicateQuestion(list, 99)).toEqual({ list, newId: null });
  });
});

describe('togglePin', () => {
  it('pinning sets pinnedAt and moves the question to the front', () => {
    const out = togglePin([q(1), q(2), q(3)], 3, 1234);
    expect(ids(out)).toEqual([3, 1, 2]);
    expect(out[0].pinnedAt).toBe(1234);
  });
  it('unpinning clears pinnedAt and keeps the position', () => {
    const out = togglePin([q(1, { pinnedAt: 5 }), q(2)], 1);
    expect(ids(out)).toEqual([1, 2]);
    expect(out[0].pinnedAt).toBeNull();
  });
  it('is a no-op for an unknown id', () => {
    const list = [q(1)];
    expect(togglePin(list, 99)).toBe(list);
  });
});

describe('moveQuestion', () => {
  const list = [q(1), q(2), q(3), q(4)];
  it('moves before or after the target', () => {
    expect(ids(moveQuestion(list, 4, 2, false))).toEqual([1, 4, 2, 3]);
    expect(ids(moveQuestion(list, 1, 3, true))).toEqual([2, 3, 1, 4]);
    expect(ids(moveQuestion(list, 1, 4, true))).toEqual([2, 3, 4, 1]);
    expect(ids(moveQuestion(list, 4, 1, false))).toEqual([4, 1, 2, 3]);
  });
  it('is a no-op onto itself or with unknown ids', () => {
    expect(moveQuestion(list, 2, 2, true)).toBe(list);
    expect(moveQuestion(list, 99, 2, true)).toBe(list);
    expect(moveQuestion(list, 2, 99, true)).toBe(list);
  });
});

describe('sameGroup / neighborInGroup', () => {
  const visible = [q(1, { pinnedAt: 1 }), q(2, { pinnedAt: 2 }), q(3), q(4)];
  it('groups by pinned vs not', () => {
    expect(sameGroup(visible[0], visible[1])).toBe(true);
    expect(sameGroup(visible[1], visible[2])).toBe(false);
    expect(sameGroup(visible[2], visible[3])).toBe(true);
  });
  it('finds the neighbour within the same group', () => {
    expect(neighborInGroup(visible, 1, 1)?.id).toBe(2);
    expect(neighborInGroup(visible, 4, -1)?.id).toBe(3);
  });
  it('returns null across the pinned divider or past the ends', () => {
    expect(neighborInGroup(visible, 2, 1)).toBeNull();
    expect(neighborInGroup(visible, 3, -1)).toBeNull();
    expect(neighborInGroup(visible, 1, -1)).toBeNull();
    expect(neighborInGroup(visible, 4, 1)).toBeNull();
    expect(neighborInGroup(visible, 99, 1)).toBeNull();
  });
});
