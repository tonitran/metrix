// Generate fictional demo data in data/*.json, with dates relative to today (so the demo always
// looks current). Deterministic: the same day always produces the same data.
//
//   npm run seed            → overwrites data/*.json
//
// Everything here is made up — company names, stories, workouts and notes are samples.
import fs from 'node:fs';
import { DEFAULT_TASKS, weekStart, addWeeks } from '../src/features/rewards/rewards.js';
import { sourcesByDay, settleWeeks } from '../src/features/rewards/tracking.js';
import { RESUME_OPTIONS, COMPANY_SIZES } from '../src/lib/constants.js';
import { SD_TOPICS } from '../src/features/systemDesign/systemDesignBank.js';

// ── helpers ────────────────────────────────────────────────────────────
let seed = 20261122;
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (xs) => xs[Math.floor(rand() * xs.length)];
const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
const chance = (p) => rand() < p;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = new Date(); today.setHours(0, 0, 0, 0);
const daysAgo = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return iso(d); };
const write = (name, data) => fs.writeFileSync(`data/${name}.json`, JSON.stringify(data, null, 2) + '\n');
let idSeq = 1700000000000;
const nextId = () => ++idSeq;

// ── job applications ───────────────────────────────────────────────────
const COMPANIES = [
  'Northwind Analytics', 'Contoso Cloud', 'Fabrikam Robotics', 'Tailspin Data', 'Lumen Forge', 'Brightline Health',
  'Bluefin Payments', 'Cobalt Logistics', 'Ember Labs', 'Granite Security', 'Harbor AI', 'Ironwood Games',
  'Juniper Mobility', 'Keystone Fintech', 'Lattice Bio', 'Meridian Maps', 'Nimbus Storage', 'Orchid Commerce',
  'Pinecrest Media', 'Quarry Systems', 'Riverbend Energy', 'Sable Networks', 'Tidal Streaming', 'Upland Ag',
  'Vertex Search', 'Willow Edu', 'Xenon Devices', 'Yarrow Travel', 'Zephyr Weather', 'Acorn Insurance',
  'Beacon Hiring', 'Cedar Docs', 'Delta Observability', 'Evergreen Retail', 'Foxglove Music', 'Gale Mobility',
  'Helix Genomics', 'Indigo Ads', 'Jade Messaging', 'Kestrel Drones', 'Larkspur Legal', 'Mosaic Design',
  'Nova Telecom', 'Onyx Trading', 'Prism Vision', 'Quill Writing', 'Redwood Infra', 'Summit Fitness',
];
const NOTES = [
  '## Recruiter screen\n- Team owns the **ingestion pipeline**\n- Stack: Go, Kafka, Postgres\n- Next: technical with the hiring manager',
  '## Technical\n1. Design a rate limiter\n2. Follow-ups on *sliding window* vs token bucket\n\nFelt good about trade-offs.',
  '- Referral from a former teammate\n- Hybrid, 2 days in office',
  '## Full loop\n| Round | Focus |\n|---|---|\n| 1 | Coding |\n| 2 | System design |\n| 3 | Behavioral |',
  '',
];
const STAGES = ['Applied', 'Screening', 'Technical', 'Full Loop', 'Offer'];
const applications = [];
COMPANIES.forEach((company, i) => {
  // ~2 applications per company spread over the last ~20 weeks, denser recently
  const count = i % 3 === 0 ? 2 : 1;
  for (let k = 0; k < count; k++) {
    const r = rand();
    const stage = i === 7 && k === 0 ? 'Offer' // one offer, so the whole funnel shows
      : r < 0.76 ? 'Applied' : r < 0.89 ? 'Screening' : r < 0.96 ? 'Technical' : 'Full Loop';
    const s = STAGES.indexOf(stage);
    // later stages take time: an app can't be at stage s sooner than ~6 days per step
    const age = Math.max(Math.floor(Math.pow(rand(), 1.6) * 140), s * 6 + int(0, 6));
    const status = stage === 'Offer' ? 'Offer Received'
      : s === 0 ? (age < 21 ? 'Active' : pick(['Failed', 'Failed', 'Ghosted']))
      : age < 30 ? pick(['Active', 'Upcoming', 'Pending Results'])
      : pick(['Failed', 'Failed', 'Ghosted', s > 1 ? 'Withdrawn' : 'Failed']);
    applications.push({
      date: daysAgo(age),
      dateUpdated: s > 0 ? daysAgo(Math.max(0, age - s * int(3, 6))) : '',
      company,
      size: pick(COMPANY_SIZES.slice(0, 5)),
      stage, status,
      resume: pick(RESUME_OPTIONS),
      notes: s > 0 ? pick(NOTES) : chance(0.15) ? pick(NOTES.slice(2)) : '',
      id: nextId(),
    });
  }
});
// a few extra recent applications so this week looks busy
for (let d = 0; d < 6; d++) for (let k = 0; k < int(1, 4); k++) {
  applications.push({ date: daysAgo(d), dateUpdated: '', company: pick(COMPANIES), size: 'Unknown', stage: 'Applied', status: 'Active', resume: pick(RESUME_OPTIONS), notes: '', id: nextId() });
}
applications.sort((a, b) => a.date.localeCompare(b.date));
write('data', applications);
write('companySizes', Object.fromEntries(
  [...new Set(applications.filter(a => a.size !== 'Unknown').map(a => a.company))].slice(0, 12)
    .map(c => [c, { size: applications.find(a => a.company === c).size, employees: '~' + int(20, 9000), source: 'sample', checked: daysAgo(10) }]),
));

// ── algorithms / practice ──────────────────────────────────────────────
const PROBLEMS = [
  ['Two Sum', 'Arrays / Hashing', 'Easy'], ['Valid Parentheses', 'Stack', 'Easy'], ['Merge Intervals', 'Intervals / Sorting', 'Medium'],
  ['LRU Cache', 'Design / Linked List', 'Medium'], ['Number of Islands', 'Graphs / BFS', 'Medium'], ['Coin Change', 'Dynamic Programming', 'Medium'],
  ['Top K Frequent Elements', 'Heap / Hashing', 'Medium'], ['Course Schedule', 'Graphs / Topological Sort', 'Medium'],
  ['Longest Substring Without Repeating Characters', 'Sliding Window', 'Medium'], ['Median of Two Sorted Arrays', 'Binary Search', 'Hard'],
  ['Word Ladder', 'Graphs / BFS', 'Hard'], ['Kth Largest Element', 'Heap', 'Medium'], ['Binary Tree Level Order Traversal', 'Trees / BFS', 'Medium'],
  ['Trapping Rain Water', 'Two Pointers', 'Hard'], ['Search in Rotated Sorted Array', 'Binary Search', 'Medium'], ['Climbing Stairs', 'Dynamic Programming', 'Easy'],
];
const practice = [];
let pid = 0;
for (let age = 150; age >= 0; age--) {
  if (!chance(age < 30 ? 0.55 : 0.3)) continue;
  const type = pick(['LeetCode', 'LeetCode', 'LeetCode', 'Interview', 'Review', 'System Design', 'Prep']);
  const [problem, cats, rating] = pick(PROBLEMS);
  const coding = ['LeetCode', 'Interview', 'Review'].includes(type);
  practice.push({
    id: ++pid, type, date: daysAgo(age),
    problem: coding ? problem : '',
    description: type === 'System Design' ? pick(['Design a URL shortener', 'Design a news feed', 'Design a chat service']) : type === 'Prep' ? 'Behavioral story practice' : '',
    categories: coding ? cats.split(' / ') : type === 'System Design' ? ['System Design'] : ['Behavioral'],
    points: coding ? { Easy: 1, Medium: 2, Hard: 3 }[rating] : int(1, 3),
    rating: coding ? rating : '',
    usedSolution: coding ? (chance(0.25) ? 'Yes' : 'No') : '',
    comments: chance(0.2) ? pick(['Revisit the edge cases', 'Clean O(n) solution', 'Needed a hint for the DP state']) : '',
  });
}
write('practice', practice);

// ── behavioral ─────────────────────────────────────────────────────────
const STORY = (title, s, t, a, r) => `## ${title}\n- **Situation:** ${s}\n- **Task:** ${t}\n- **Action:** ${a}\n- **Result:** ${r}`;
write('behavioral', [
  { id: 1, category: 'Leadership', question: 'Tell me about a time you led a project without formal authority.', status: 'Ready', pinnedAt: Date.now() - 1000,
    deepDive: STORY('Migrating the billing service', 'Three teams depended on a legacy billing service with frequent outages.', 'Coordinate a migration to the new platform without a dedicated PM.', 'Wrote the RFC, ran weekly syncs, and split the work into reversible steps.', 'Cut billing incidents by **70%** and finished a sprint early.') },
  { id: 2, category: 'Conflict', question: 'Describe a disagreement with a teammate and how you resolved it.', status: 'Drafted',
    deepDive: STORY('Cache vs. denormalize', 'A teammate and I disagreed on how to speed up a slow dashboard.', 'Reach a decision the team could commit to.', 'Prototyped both options and compared p95 latency and complexity.', 'Picked the cache; the data made the call easy for both of us.') },
  { id: 3, category: 'Failure', question: 'Tell me about a time something you built failed in production.', status: 'Drafted', deepDive: '' },
  { id: 4, category: 'Impact', question: 'What is the most impactful thing you shipped?', status: 'Ready',
    deepDive: STORY('Search relevance', 'Users could not find items with typos.', 'Improve search quality.', 'Added fuzzy matching and offline evaluation.', 'Search click-through up **12%**.') },
  { id: 5, category: 'Ambiguity', question: 'Tell me about a project with unclear requirements.', status: 'Not Started', deepDive: '' },
  { id: 6, category: 'Mentorship', question: 'How have you helped a junior engineer grow?', status: 'Not Started', deepDive: '' },
  { id: 7, category: 'Technical Judgment', question: 'What part of a feature did you cut during scoping, and why?', status: 'Drafted', deepDive: '' },
]);

// ── system design progress ─────────────────────────────────────────────
const sdIds = SD_TOPICS.flatMap(t => t.questions.map(q => q.id));
const sd = {};
sdIds.slice(0, 18).forEach((id, i) => { sd[id] = { status: i % 3 === 0 ? 'Shaky' : 'Confident', notes: i === 0 ? '## My summary\nA queue **decouples** producers from consumers so each can scale and fail independently.' : '' }; });
write('systemDesign', sd);

// ── projects ───────────────────────────────────────────────────────────
write('projects', [
  { id: 1, name: 'Real-time order pipeline', context: 'Example Co · Senior Engineer · 2023–2024', stack: 'Go, Kafka, Postgres, AWS',
    pitch: 'Replaced a synchronous checkout flow with an event-driven pipeline, cutting p99 latency from **2s to 300ms**.',
    situation: 'Checkout called five services synchronously:\n- p99 of **2s** at peak\n- three outages in one quarter',
    task: 'Lead the redesign across three teams without pausing feature work.',
    action: '1. Proposed the outbox pattern\n2. Migrated one consumer at a time behind a flag\n\n| Option | Chosen |\n|---|:--:|\n| Queue service | |\n| Kafka | ✓ |',
    result: 'p99 down to **300ms**, zero checkout outages for two quarters.',
    notes: '- Likely follow-up: exactly-once vs. at-least-once\n- Numbers to double-check before interviews', status: 'Ready' },
  { id: 2, name: 'Internal feature-flag service', context: 'Sample Inc · Engineer · 2021', stack: 'TypeScript, Redis', pitch: '', situation: 'Every release needed a deploy to toggle features.', task: '', action: '', result: '', notes: '', status: 'Drafted' },
]);

// ── strength ───────────────────────────────────────────────────────────
const EXERCISES = [
  ['Squat', 'weighted', { weight: 95, reps: 8, sets: 3 }, 'Legs', ['Glutes']],
  ['Deadlift', 'weighted', { weight: 135, reps: 5, sets: 3 }, 'Back', ['Legs', 'Glutes']],
  ['Bench', 'weighted', { weight: 75, reps: 8, sets: 3 }, 'Chest', ['Arms', 'Shoulders']],
  ['Rows', 'weighted', { weight: 50, reps: 10, sets: 3 }, 'Back', ['Arms']],
  ['Split Lunge', 'weighted', { weight: 25, reps: 10, sets: 2 }, 'Legs', ['Glutes']],
  ['Push-ups', 'bodyweight', { reps: 15, sets: 3 }, 'Chest', ['Arms', 'Core']],
  ['Plank', 'timed', { seconds: 60, sets: 2 }, 'Core', ['Shoulders']],
];
write('exercises', EXERCISES.map(([name, kind, goal, group, secondary], i) => ({ id: `ex${i + 1}`, name, kind, goal, group, secondary })));
const workouts = [];
for (let age = 70; age >= 1; age--) {
  if (!chance(0.3)) continue;
  const prog = (70 - age) / 70; // gets stronger over time
  const w = (base) => Math.round((base * (0.7 + 0.4 * prog)) / 5) * 5;
  const sets = (n, f) => Array.from({ length: n }, f).join(' ');
  workouts.push({
    id: nextId(), date: daysAgo(age),
    exercises: [
      { name: 'Squat', raw: sets(3, () => `${w(95)}x${int(6, 10)}`) },
      { name: pick(['Deadlift', 'Bench']), raw: sets(int(2, 3), () => `${w(110)}x${int(5, 8)}`) },
      { name: 'Rows', raw: sets(3, () => `${w(50)}x${int(8, 12)}`) },
      { name: 'Push-ups', raw: sets(3, () => `x${int(10, 18)}`) },
      { name: 'Plank', raw: sets(2, () => `${int(40, 75)}s`) },
    ],
  });
}
write('workouts', workouts);

// ── cardio ─────────────────────────────────────────────────────────────
const cardio = [];
let cid = 0;
for (let age = 90; age >= 0; age--) {
  if (!chance(0.4)) continue;
  const type = pick(['Walk', 'Walk', 'Jog', 'Jog', 'Run', 'Static HIIT']);
  const effort = type === 'Walk' ? 1 : type === 'Run' || type === 'Static HIIT' ? pick([2, 3]) : pick([1, 2]);
  const avg = chance(0.5) ? int(110, 160) + effort * 5 : null;
  cardio.push({ id: ++cid, date: daysAgo(age), type, effort, minutes: pick([15, 20, 25, 30, 30, 45]), avgBpm: avg, maxBpm: avg && chance(0.5) ? avg + int(10, 30) : null });
}
write('cardio', cardio);

// ── rewards rules + wallet (finished weeks pre-credited, like the app does on load) ──
const rulesStart = addWeeks(weekStart(today), -10);
const rulesets = [{ effectiveWeek: rulesStart, tasks: DEFAULT_TASKS }];
write('rewards', rulesets);
const byDay = sourcesByDay({ applications, practice, workouts, exercises: JSON.parse(fs.readFileSync('data/exercises.json', 'utf8')), cardio });
const credits = settleWeeks({ rulesets, byDay, ledger: [], today: iso(today), from: rulesStart, overrides: [] });
write('wallet', {
  goalAmount: 60,
  prizes: [
    { id: 1, category: 'Treats', name: 'Fancy dinner', cost: 40 },
    { id: 2, category: 'Treats', name: 'Bubble tea run', cost: 10 },
    { id: 3, category: 'Gear', name: 'New headphones', cost: 120 },
    { id: 4, category: 'Fun', name: 'Concert ticket', cost: 80 },
    { id: 5, category: 'Fun', name: 'New video game', cost: 60 },
  ],
  ledger: [
    { id: 11, date: daysAgo(40), type: 'earn', points: 5, note: 'Manual' },
    ...credits,
    { id: 12, date: daysAgo(12), type: 'spend', points: 10, note: 'Bubble tea run', prizeId: 2 },
  ],
});

console.log(`Seeded demo data relative to ${iso(today)}:`);
console.log(`  ${applications.length} applications · ${practice.length} practice entries · ${workouts.length} workouts · ${cardio.length} cardio sessions`);
console.log(`  rules from ${rulesStart} · ${credits.length} weekly RP credits (${credits.reduce((n, c) => n + c.points, 0)} RP)`);
