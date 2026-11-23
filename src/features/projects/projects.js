// Projects (Interviews → Projects): STAR write-ups of projects to talk about in interviews.
// Pure helpers, tested in tests/projects.test.js. Data: data/projects.json via /api/projects.
import { PREP_STATUSES } from '../behavioral/behavioral';

export { PREP_STATUSES };

// The four STAR sections, in order, with a prompt shown as the empty-state hint.
export const STAR = [
  { key: 'situation', label: 'Situation', hint: 'Context: company/team, scale, the problem, and why it mattered.' },
  { key: 'task',      label: 'Task',      hint: 'Your responsibility and the goal. Constraints: deadline, budget, SLAs, team size.' },
  { key: 'action',    label: 'Action',    hint: 'What YOU did (say "I"): design choices, trade-offs considered, how you led or influenced.' },
  { key: 'result',    label: 'Result',    hint: 'Outcome in numbers (latency, $, users, time saved), plus what you learned or would change.' },
];

export const blankProject = (id) => ({
  id,
  name: '',
  context: '', // company · role · dates
  stack: '',
  pitch: '',   // 30-second summary
  situation: '',
  task: '',
  action: '',
  result: '',
  notes: '',   // free-form, below the STAR grid
  status: 'Not Started',
});

export const nextProjectId = (list) => Math.max(0, ...list.map(p => p.id)) + 1;

// Number of STAR sections with any text (0–4).
export const starFilled = (p) => STAR.filter(s => p[s.key]?.trim()).length;

export function filterProjects(list, { status = 'All', search = '' } = {}) {
  const q = search.trim().toLowerCase();
  return list.filter(p =>
    (status === 'All' || p.status === status) &&
    (!q || ['name', 'context', 'stack', 'pitch', ...STAR.map(s => s.key), 'notes'].some(k => p[k]?.toLowerCase().includes(q))),
  );
}

// Swap a project with its neighbor (dir -1 = up, +1 = down). Same array if it can't move.
export function moveProject(list, id, dir) {
  const i = list.findIndex(p => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export const projectTotals = (list) => ({
  projects: list.length,
  ready: list.filter(p => p.status === 'Ready').length,
  sectionsFilled: list.reduce((n, p) => n + starFilled(p), 0),
  sectionsTotal: list.length * STAR.length,
});
