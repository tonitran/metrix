import { describe, it, expect } from 'vitest';
import {
  STAR, blankProject, nextProjectId, starFilled, filterProjects, moveProject, projectTotals,
} from '../src/features/projects/projects';

const p = (id, extra = {}) => ({ ...blankProject(id), ...extra });

describe('projects', () => {
  it('STAR has the four sections in order', () => {
    expect(STAR.map(s => s.key)).toEqual(['situation', 'task', 'action', 'result']);
  });

  it('blankProject starts empty and Not Started', () => {
    const b = blankProject(7);
    expect(b.id).toBe(7);
    expect(b.status).toBe('Not Started');
    expect(b.notes).toBe('');
    expect(starFilled(b)).toBe(0);
  });

  it('nextProjectId is max + 1 (1 for an empty list)', () => {
    expect(nextProjectId([])).toBe(1);
    expect(nextProjectId([p(3), p(9), p(2)])).toBe(10);
  });

  it('starFilled ignores whitespace-only sections', () => {
    expect(starFilled(p(1, { situation: 'x', task: '   ', action: 'y' }))).toBe(2);
  });

  it('filterProjects by status and search across text fields', () => {
    const list = [
      p(1, { name: 'Payments queue', status: 'Ready', stack: 'Kafka' }),
      p(2, { name: 'Search', result: 'cut p99 latency by 40%' }),
      p(3, { name: 'Other' }),
    ];
    expect(filterProjects(list).map(x => x.id)).toEqual([1, 2, 3]);
    expect(filterProjects(list, { status: 'Ready' }).map(x => x.id)).toEqual([1]);
    expect(filterProjects(list, { search: 'kafka' }).map(x => x.id)).toEqual([1]);
    expect(filterProjects(list, { search: ' P99 ' }).map(x => x.id)).toEqual([2]);
    expect(filterProjects([...list, p(4, { notes: 'ask about sharding' })], { search: 'sharding' }).map(x => x.id)).toEqual([4]);
  });

  it('moveProject swaps neighbors and refuses out-of-range moves', () => {
    const list = [p(1), p(2), p(3)];
    expect(moveProject(list, 2, -1).map(x => x.id)).toEqual([2, 1, 3]);
    expect(moveProject(list, 2, 1).map(x => x.id)).toEqual([1, 3, 2]);
    expect(moveProject(list, 1, -1)).toBe(list);
    expect(moveProject(list, 3, 1)).toBe(list);
    expect(moveProject(list, 99, 1)).toBe(list);
  });

  it('projectTotals counts projects, ready, and STAR sections', () => {
    expect(projectTotals([])).toEqual({ projects: 0, ready: 0, sectionsFilled: 0, sectionsTotal: 0 });
    const list = [p(1, { status: 'Ready', situation: 'a', task: 'b', action: 'c', result: 'd' }), p(2, { task: 'x' })];
    expect(projectTotals(list)).toEqual({ projects: 2, ready: 1, sectionsFilled: 5, sectionsTotal: 8 });
  });
});
