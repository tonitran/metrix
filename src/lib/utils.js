// Format a Date as YYYY-MM-DD in the user's local timezone (toISOString uses UTC)
export function toLocalISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Views call this after a successful save to disk, so Rewards auto-tracking can re-check.
export const DATA_SAVED_EVENT = 'metrix:data-saved';
export const notifyDataSaved = () => window.dispatchEvent(new Event(DATA_SAVED_EVENT));
