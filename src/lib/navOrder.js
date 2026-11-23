// Custom header-nav order (sections + sub-sections), saved per browser. Pure helpers,
// tested in tests/navOrder.test.js.
//
// Nav shape (same as NAV_GROUPS in App.jsx): [{ label, views: [[id, title], ...] }]
// Saved shape: [{ label, views: [id, ...] }]

export const serializeNav = (groups) => groups.map(g => ({ label: g.label, views: g.views.map(([id]) => id) }));

/**
 * Rebuild the nav from `defaults` using a saved order. Robust to code changes:
 * unknown sections/views are dropped, and anything new in `defaults` is appended
 * (a new view goes at the end of its default section, or of the first section if that
 * section is gone). Sections left empty are dropped.
 */
export function applyNavOrder(defaults, saved) {
  if (!Array.isArray(saved)) return defaults;
  const viewById = new Map(defaults.flatMap(g => g.views.map(v => [v[0], v])));
  const knownLabels = new Set(defaults.map(g => g.label));
  const used = new Set();
  const out = [];
  for (const g of saved) {
    if (!g || !knownLabels.has(g.label) || out.some(o => o.label === g.label)) continue;
    const views = [];
    for (const id of Array.isArray(g.views) ? g.views : []) {
      if (!viewById.has(id) || used.has(id)) continue;
      used.add(id);
      views.push(viewById.get(id));
    }
    out.push({ label: g.label, views });
  }
  for (const d of defaults) if (!out.some(o => o.label === d.label)) out.push({ label: d.label, views: [] });
  for (const d of defaults) {
    for (const v of d.views) {
      if (used.has(v[0])) continue;
      used.add(v[0]);
      (out.find(o => o.label === d.label) ?? out[0]).views.push(v);
    }
  }
  return out.filter(g => g.views.length > 0);
}

// Move section `from` before/after section `to`. Returns the same array for a no-op.
export function moveGroup(groups, from, to, after) {
  if (from === to) return groups;
  const moving = groups.find(g => g.label === from);
  if (!moving || !groups.some(g => g.label === to)) return groups;
  const rest = groups.filter(g => g.label !== from);
  const i = rest.findIndex(g => g.label === to) + (after ? 1 : 0);
  const next = [...rest.slice(0, i), moving, ...rest.slice(i)];
  return next.every((g, k) => g === groups[k]) ? groups : next;
}

/**
 * Move view `id` into section `toLabel`, before/after view `toId` (or at the end when
 * `toId` is null). A section's last view can't leave it (sections never go empty).
 * Returns the same array for a no-op or a refused move.
 */
export function moveView(groups, id, toLabel, toId, after) {
  if (id === toId) return groups;
  const src = groups.find(g => g.views.some(v => v[0] === id));
  const dst = groups.find(g => g.label === toLabel);
  if (!src || !dst) return groups;
  if (src !== dst && src.views.length === 1) return groups;
  const view = src.views.find(v => v[0] === id);
  const next = groups.map(g => ({ ...g, views: g.views.filter(v => v[0] !== id) }));
  const target = next.find(g => g.label === toLabel);
  let i = toId == null ? target.views.length : target.views.findIndex(v => v[0] === toId);
  if (i < 0) return groups;
  if (toId != null && after) i += 1;
  target.views.splice(i, 0, view);
  return sameOrder(next, groups) ? groups : next;
}

const sameOrder = (a, b) => JSON.stringify(serializeNav(a)) === JSON.stringify(serializeNav(b));
export const isDefaultOrder = (groups, defaults) => sameOrder(groups, defaults);
