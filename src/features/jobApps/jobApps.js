// Job application helpers (pure functions).
import { toLocalISODate } from '../../lib/utils';

// Purge: applications still sitting at Active/Applied this many days after applying get marked Ghosted.
export const PURGE_DAYS = 30;

// Applications dated before this (YYYY-MM-DD) are old enough to purge.
export function purgeCutoff(now = new Date(), days = PURGE_DAYS) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - days);
  return toLocalISODate(d);
}

// Only apps you never heard back from: still Active and never past the Applied stage.
export const isStale = (app, cutoff) => app.status === 'Active' && app.stage === 'Applied' && app.date < cutoff;

export const staleApplications = (apps, now = new Date()) => {
  const cutoff = purgeCutoff(now);
  return apps.filter(a => isStale(a, cutoff));
};

// Newest application first; same date → most recently added (higher id) first.
export const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.id - a.id;

// Stages that no longer exist → where their apps go. Applied on load so stale data
// (e.g. written back by an old open tab) is always normalized.
export const RETIRED_STAGES = { Recruited: 'Applied' };

export const migrateApplications = (apps) =>
  apps.map(a => (RETIRED_STAGES[a.stage] ? { ...a, stage: RETIRED_STAGES[a.stage] } : a));
