// Funnel / Sankey data for job applications. Pure functions (tested in tests/funnel.test.js).
//
// An app's `stage` is the furthest stage it reached, so it "passed through" every earlier
// stage. Each stage flows either into the next stage or into an outcome (from `status`).
import { STAGES } from '../../lib/constants';

// Outcome order doubles as the fixed categorical color order (slot 1..5).
export const OUTCOMES = ['Offer', 'In progress', 'Rejected', 'Ghosted', 'Withdrawn'];

const STATUS_OUTCOME = {
  'Offer Received': 'Offer',
  Active: 'In progress',
  Upcoming: 'In progress',
  'Pending Results': 'In progress',
  Failed: 'Rejected',
  Ghosted: 'Ghosted',
  Withdrawn: 'Withdrawn',
};
export const outcomeOf = (app) => STATUS_OUTCOME[app.status] ?? 'In progress';

// Filters applied before building the funnel. `since` is a YYYY-MM-DD lower bound on app.date.
export const filterFunnelApps = (apps, { since = null, resume = 'All' } = {}) =>
  apps.filter(a => (!since || a.date >= since) && (resume === 'All' || (a.resume || 'not-given') === resume));

/**
 * @returns {{
 *   total: number,
 *   stages: { stage, reached, advanced, ended: Record<outcome, number>, pctOfTotal, stepRate }[],
 *   outcomes: { outcome, count }[],
 *   links: { source: string, target: string, value: number, kind: 'advance'|'outcome' }[]
 * }}
 * Node ids: stage names, and outcomes prefixed with "→ " so "Offer" (stage) ≠ "→ Offer" (outcome).
 */
export function buildFunnel(apps) {
  const idx = (a) => Math.max(0, STAGES.indexOf(a.stage)); // unknown stage → Applied
  const total = apps.length;
  const stages = STAGES.map((stage, i) => {
    const here = apps.filter(a => idx(a) >= i);
    const endedApps = here.filter(a => idx(a) === i);
    const ended = Object.fromEntries(OUTCOMES.map(o => [o, endedApps.filter(a => outcomeOf(a) === o).length]));
    return { stage, reached: here.length, advanced: here.length - endedApps.length, ended };
  });
  stages.forEach((s, i) => {
    s.pctOfTotal = total ? s.reached / total : 0;
    s.stepRate = i === 0 ? 1 : stages[i - 1].reached ? s.reached / stages[i - 1].reached : 0;
  });

  const links = [];
  stages.forEach((s, i) => {
    if (i < STAGES.length - 1 && s.advanced > 0) links.push({ source: s.stage, target: STAGES[i + 1], value: s.advanced, kind: 'advance' });
    for (const o of OUTCOMES) if (s.ended[o] > 0) links.push({ source: s.stage, target: `→ ${o}`, value: s.ended[o], kind: 'outcome' });
  });

  const outcomes = OUTCOMES.map(o => ({ outcome: o, count: stages.reduce((n, s) => n + s.ended[o], 0) }));
  return { total, stages, outcomes, links };
}

// Sankey layout in a W×H box. Stage nodes are columns 0..n-1 (top-aligned, so drop-off is
// visible as shrinking height); outcomes stack in the last column. Returns node rects and
// link bands with y-ranges at both ends.
export function layoutFunnel(funnel, { width = 900, height = 360, nodeWidth = 14, outcomeGap = 14, top = 28, right = 130 } = {}) {
  const cols = STAGES.length + 1;
  const usable = width - right - nodeWidth;
  const x = (c) => (usable * c) / (cols - 1);
  const totalGaps = outcomeGap * (OUTCOMES.length - 1);
  const k = funnel.total ? (height - top - totalGaps) / funnel.total : 0;

  const nodes = {};
  funnel.stages.forEach((s, i) => {
    nodes[s.stage] = { id: s.stage, kind: 'stage', x: x(i), y: top, h: s.reached * k, value: s.reached };
  });
  let y = top;
  for (const o of funnel.outcomes) {
    nodes[`→ ${o.outcome}`] = { id: `→ ${o.outcome}`, label: o.outcome, kind: 'outcome', x: x(cols - 1), y, h: o.count * k, value: o.count };
    y += o.count * k + (o.count ? outcomeGap : 0);
  }

  // Stack links on each node: outgoing in link order, incoming in source-stage order.
  const outY = {}, inY = {};
  const bands = funnel.links.map(l => {
    const s = nodes[l.source], t = nodes[l.target];
    const h = l.value * k;
    const y0 = s.y + (outY[l.source] ?? 0);
    const y1 = t.y + (inY[l.target] ?? 0);
    outY[l.source] = (outY[l.source] ?? 0) + h;
    inY[l.target] = (inY[l.target] ?? 0) + h;
    return { ...l, x0: s.x + nodeWidth, x1: t.x, y0, y1, h };
  });
  return { nodes: Object.values(nodes), bands, nodeWidth };
}

// Closed SVG path for a link band (two cubic curves).
export function bandPath({ x0, x1, y0, y1, h }) {
  const mx = (x0 + x1) / 2;
  return `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1} L${x1},${y1 + h} C${mx},${y1 + h} ${mx},${y0 + h} ${x0},${y0 + h} Z`;
}
