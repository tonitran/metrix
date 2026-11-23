// Behavioral question prep helpers (pure functions; lists are never mutated).
// Question: { id, category, question, status, deepDive, pinnedAt? }

export const PREP_STATUSES = ['Not Started', 'Drafted', 'Ready'];

// Sortable columns. Clicking a header cycles: ascending → descending → original order.
export const SORTERS = {
  category: (a, b) => a.category.localeCompare(b.category),
  question: (a, b) => a.question.localeCompare(b.question),
  status:   (a, b) => PREP_STATUSES.indexOf(a.status) - PREP_STATUSES.indexOf(b.status),
};

// Next header-click sort state: asc → desc → off (key null = saved order).
export const nextSort = (sort, key) =>
  sort.key !== key ? { key, dir: 1 } : sort.dir === 1 ? { key, dir: -1 } : { key: null, dir: 1 };

export const filterQuestions = (list, { status = 'All', search = '' } = {}) => {
  const term = search.trim().toLowerCase();
  return list
    .filter(q => status === 'All' || q.status === status)
    .filter(q => !term || [q.category, q.question, q.deepDive].join(' ').toLowerCase().includes(term));
};

// Pinned first, then the rest. Within each group: the column sort, or saved order when none.
export function visibleOrder(list, sort = { key: null, dir: 1 }) {
  const sorted = sort.key ? [...list].sort((a, b) => sort.dir * SORTERS[sort.key](a, b)) : list;
  return [...sorted.filter(q => q.pinnedAt), ...sorted.filter(q => !q.pinnedAt)];
}

export const nextId = (list) => Math.max(0, ...list.map(q => q.id)) + 1;

// Copy a question (all fields) right below the original. Returns { list, newId }.
export function duplicateQuestion(list, id) {
  const i = list.findIndex(q => q.id === id);
  if (i < 0) return { list, newId: null };
  const newId = nextId(list);
  return { list: [...list.slice(0, i + 1), { ...list[i], id: newId }, ...list.slice(i + 1)], newId };
}

// Pinning moves the question to the front of the saved order; unpinning leaves it in place.
export function togglePin(list, id, now = Date.now()) {
  const q = list.find(x => x.id === id);
  if (!q) return list;
  const next = { ...q, pinnedAt: q.pinnedAt ? null : now };
  return next.pinnedAt ? [next, ...list.filter(x => x.id !== id)] : list.map(x => (x.id === id ? next : x));
}

// Move `id` to just before/after `targetId` in the saved order.
export function moveQuestion(list, id, targetId, after) {
  if (id === targetId) return list;
  const item = list.find(q => q.id === id);
  const rest = list.filter(q => q.id !== id);
  const i = rest.findIndex(q => q.id === targetId);
  if (!item || i < 0) return list;
  const at = i + (after ? 1 : 0);
  return [...rest.slice(0, at), item, ...rest.slice(at)];
}

// Rows can only be reordered within their group (no dragging across the pinned divider).
export const sameGroup = (a, b) => !!a?.pinnedAt === !!b?.pinnedAt;

// Keyboard ↑/↓: the visible neighbour to swap with, or null at a group edge / list end.
export function neighborInGroup(visible, id, dir) {
  const i = visible.findIndex(x => x.id === id);
  if (i < 0) return null;
  const n = visible[i + dir];
  return n && sameGroup(visible[i], n) ? n : null;
}
