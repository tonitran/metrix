// Rewards wallet helpers (pure functions).
// Wallet persisted at /api/wallet → data/wallet.json.
// The ledger is the source of truth: balance = earned − spent, totalPoints = all-time earned.
export const EMPTY_WALLET = { goalAmount: 100, prizes: [], ledger: [] };

export function walletTotals(wallet) {
  let earned = 0, spent = 0;
  for (const e of wallet.ledger) {
    if (e.type === 'earn') earned += e.points;
    else if (e.type === 'spend') spent += e.points;
  }
  return { totalPoints: earned, spent, balance: earned - spent };
}

// Prizes can only be redeemed once the meter is at least the goal, and only if you have enough points.
export const canRedeem = (balance, goal, cost) => balance >= goal && balance >= cost;

// ── Timeline (RP earned over time) ─────────────────────────────────────
const isoAddDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const mondayOf = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return isoAddDays(iso, -((d.getDay() + 6) % 7));
};

// Per-day earned/spent sums from the ledger: { [date]: { earned, spent } }.
function byDay(ledger) {
  const out = {};
  for (const e of ledger) {
    if (!e?.date) continue;
    const d = (out[e.date] ??= { earned: 0, spent: 0 });
    if (e.type === 'earn') d.earned += e.points;
    else if (e.type === 'spend') d.spent += e.points;
  }
  return out;
}

/**
 * One row per Mon–Sun week, from the first ledger week through `throughISO`'s week (gaps filled
 * with zeros): { week, earned, spent, total } where total = all-time RP earned by the end of that week.
 */
export function weeklyEarnings(ledger, throughISO) {
  const days = byDay(ledger);
  const dates = Object.keys(days).sort();
  if (!dates.length) return [];
  const last = mondayOf(throughISO && throughISO > dates.at(-1) ? throughISO : dates.at(-1));
  const rows = [];
  let total = 0;
  for (let week = mondayOf(dates[0]); week <= last; week = isoAddDays(week, 7)) {
    let earned = 0, spent = 0;
    for (let i = 0; i < 7; i++) {
      const d = days[isoAddDays(week, i)];
      if (d) { earned += d.earned; spent += d.spent; }
    }
    total += earned;
    rows.push({ week, earned, spent, total });
  }
  return rows;
}

// The 7 days (Mon–Sun) of `weekISO`: { date, earned, spent, total } with total = all-time RP earned through that day.
export function dailyEarnings(ledger, weekISO) {
  const days = byDay(ledger);
  const monday = mondayOf(weekISO);
  let total = Object.entries(days).filter(([d]) => d < monday).reduce((s, [, v]) => s + v.earned, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const date = isoAddDays(monday, i);
    const d = days[date] ?? { earned: 0, spent: 0 };
    total += d.earned;
    return { date, earned: d.earned, spent: d.spent, total };
  });
}
