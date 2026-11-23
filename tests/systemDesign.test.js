import { describe, it, expect } from 'vitest';
import { SD_TOPICS, SD_LEVELS, allQuestions, categoriesOf, statusOf, filterSD, sdCounts, setProgress } from '../src/features/systemDesign/systemDesignBank';

describe('system design bank', () => {
  const qs = allQuestions();
  it('has unique, stable question ids', () => {
    expect(new Set(qs.map(q => q.id)).size).toBe(qs.length);
  });
  it('every question has text, answer, category and a valid level', () => {
    for (const q of qs) {
      expect(q.q.length).toBeGreaterThan(5);
      expect(q.answer.length).toBeGreaterThan(20);
      expect(q.category).toBeTruthy();
      expect(SD_LEVELS).toContain(q.level);
    }
  });
  it('message queues covers benefits, drawbacks, safety and redundancy', () => {
    const cats = categoriesOf(SD_TOPICS.find(t => t.id === 'mq'));
    for (const c of ['Benefits', 'Drawbacks', 'Delivery & Safety', 'Redundancy & Availability']) expect(cats).toContain(c);
  });
});

describe('progress helpers', () => {
  const qs = [
    { id: 'a', q: 'What is Kafka', answer: 'a log', category: 'X', level: 'Core' },
    { id: 'b', q: 'Retries', answer: 'backoff', category: 'Y', level: 'Senior' },
  ];
  it('statusOf defaults to New', () => {
    expect(statusOf({}, 'a')).toBe('New');
    expect(statusOf({ a: { status: 'Shaky' } }, 'a')).toBe('Shaky');
  });
  it('filters by category, level, status and search (incl. notes)', () => {
    const p = { b: { status: 'Confident', notes: 'jitter!' } };
    expect(filterSD(qs, p, { category: 'X' }).map(q => q.id)).toEqual(['a']);
    expect(filterSD(qs, p, { level: 'Senior' }).map(q => q.id)).toEqual(['b']);
    expect(filterSD(qs, p, { status: 'New' }).map(q => q.id)).toEqual(['a']);
    expect(filterSD(qs, p, { search: 'JITTER' }).map(q => q.id)).toEqual(['b']);
    expect(filterSD(qs, p, { search: 'log' }).map(q => q.id)).toEqual(['a']);
  });
  it('counts statuses', () => {
    expect(sdCounts(qs, { a: { status: 'Shaky' } })).toEqual({ New: 1, Shaky: 1, Confident: 0 });
  });
  it('setProgress merges immutably and prunes defaults', () => {
    const p0 = {};
    const p1 = setProgress(p0, 'a', { status: 'Shaky' });
    expect(p0).toEqual({});
    expect(p1).toEqual({ a: { status: 'Shaky' } });
    const p2 = setProgress(p1, 'a', { notes: 'hi' });
    expect(p2).toEqual({ a: { status: 'Shaky', notes: 'hi' } });
    expect(setProgress(setProgress(p2, 'a', { notes: '' }), 'a', { status: 'New' })).toEqual({});
  });
});
