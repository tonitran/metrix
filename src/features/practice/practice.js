// Shared helpers for the Leetcode / algo / system design practice tracker.

export const PRACTICE_TYPES = [
  'LeetCode', 'Interview', 'Review', 'Prep',
  'Algorithms', 'Data Structures', 'CrackingCode', 'System Design',
];

export const RATINGS = ['Easy', 'Medium', 'Hard'];

// The core interview topics used to measure coverage & gaps.
export const CORE_TOPICS = [
  'Arrays',
  'Strings',
  'Hashing',
  'Two Pointers',
  'Sliding Window',
  'Stack / Queue',
  'Linked List',
  'Binary Search',
  'Trees',
  'Heap',
  'Graphs',
  'Union Find',
  'Recursion / Backtracking',
  'Dynamic Programming',
  'Greedy',
  'Intervals',
  'Bit Manipulation',
  'Math',
  'Sorting',
  'Design',
  'System Design',
];

// Raw category spellings → canonical topic
const ALIASES = {
  'linkedlist': 'Linked List',
  'linked list': 'Linked List',
  'heap': 'Heap',
  'heaps': 'Heap',
  'priority queue': 'Heap',
  'data structures': 'Design',
  'caches': 'Design',
  'caching': 'Design',
  'design': 'Design',
  'encoding': 'Strings',
  'string': 'Strings',
  'strings': 'Strings',
  'array': 'Arrays',
  'arrays': 'Arrays',
  'greedy': 'Greedy',
  'hashing': 'Hashing',
  'hash map': 'Hashing',
  'tree': 'Trees',
  'trees': 'Trees',
  'bst': 'Trees',
  'graph': 'Graphs',
  'graphs': 'Graphs',
  'dp': 'Dynamic Programming',
  'dynamic programming': 'Dynamic Programming',
  'binary search': 'Binary Search',
  'sliding window': 'Sliding Window',
  'two pointers': 'Two Pointers',
  'recursion': 'Recursion / Backtracking',
  'backtracking': 'Recursion / Backtracking',
  'scheduling': 'Intervals',
  'intervals': 'Intervals',
  'databases': 'System Design',
  'system design': 'System Design',
  'union find': 'Union Find',
  'stack': 'Stack / Queue',
  'queue': 'Stack / Queue',
  'bit manipulation': 'Bit Manipulation',
  'math': 'Math',
  'sorting': 'Sorting',
};

export function normalizeCategory(raw) {
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  if (ALIASES[key]) return ALIASES[key];
  const core = CORE_TOPICS.find(t => t.toLowerCase() === key);
  return core ?? raw.trim();
}

// "Arrays / Greedy" → ['Arrays', 'Greedy']
export function parseCategories(str) {
  if (!str) return [];
  const out = str.split(/[\/,]/).map(normalizeCategory).filter(Boolean);
  return [...new Set(out)];
}

// Entries the user flagged to come back to
const REVISIT_RE = /again|used (the )?(hint|solution|answer)|looked at solution|research|come back|improve|need|choked|fumbled|snagged|incomplete|slow|faster|speed/i;

export function needsRevisit(entry) {
  return entry.usedSolution === 'Yes' || REVISIT_RE.test(entry.comments || '');
}

// Inline-editable log columns (id is never editable). `input` picks the editor widget.
export const EDITABLE_FIELDS = {
  date:         { input: 'date' },
  type:         { input: 'select', options: PRACTICE_TYPES },
  problem:      { input: 'text' },
  description:  { input: 'text' },
  categories:   { input: 'text' },
  points:       { input: 'number' },
  rating:       { input: 'select', options: ['', ...RATINGS] },
  usedSolution: { input: 'select', options: ['', 'Yes', 'No'] },
  comments:     { input: 'textarea' },
};

// Raw editor text for a field (categories join back to "A / B").
export const fieldText = (entry, field) =>
  field === 'categories' ? entry.categories.join(' / ')
  : entry[field] == null ? '' : String(entry[field]);

// Apply an edited raw string to one field. Returns the same entry when nothing changes
// or the value is invalid (bad date / negative points), so callers can skip the update.
export function applyPracticeEdit(entry, field, raw) {
  if (!(field in EDITABLE_FIELDS)) return entry;
  let value;
  const text = String(raw ?? '');
  if (field === 'categories') value = parseCategories(text);
  else if (field === 'points') {
    if (text.trim() === '') value = null;
    else {
      const n = Number(text);
      if (!Number.isFinite(n) || n < 0) return entry;
      value = n;
    }
  } else if (field === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return entry;
    value = text;
  } else if (field === 'comments') value = text.trim();
  else value = text.trim();
  if (field === 'description' && !value) return entry; // description is required
  if (JSON.stringify(entry[field]) === JSON.stringify(value)) return entry;
  return { ...entry, [field]: value };
}
