// Single owner of the wallet + Rewards auto-tracking (see tracking.js).
// - Loads and autosaves data/wallet.json (the only place that writes it).
// - Reads the tracked sources (applications come live from App; practice, workouts, exercises,
//   cardio and the rules come from disk) and re-reads them on tab switch, window focus, and
//   whenever a view reports a save (notifyDataSaved).
// - Credits finished weeks automatically, and shows a Toast when past data or rules changed,
//   with a button to recalculate the affected tasks from that week onward.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import Toast from '../../components/Toast';
import { toLocalISODate, DATA_SAVED_EVENT } from '../../lib/utils';
import { EMPTY_WALLET } from './wallet';
import { formatWeek, migrateRulesets } from './rewards';
import { sourcesByDay, settleWeeks, findStale, staleKey, recalculate } from './tracking';

const RewardsContext = createContext(null);
export const useRewards = () => useContext(RewardsContext);

const DISMISS_KEY = 'rewards.staleDismissed';
const getJson = (url) => fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null);
const arr = (x) => (Array.isArray(x) ? x : null);

export function RewardsProvider({ applications, view, children }) {
  // ── Wallet (load + debounced autosave) ──
  const [wallet, setWallet] = useState(null);
  const [walletLoaded, setWalletLoaded] = useState(false);
  useEffect(() => {
    fetch('/api/wallet')
      .then(r => r.json())
      .then(d => { setWallet({ ...EMPTY_WALLET, ...(d && !Array.isArray(d) ? d : {}) }); setWalletLoaded(true); })
      .catch(e => { console.error('[wallet load]', e); setWallet(EMPTY_WALLET); });
  }, []);
  useEffect(() => {
    if (!walletLoaded) return;
    const t = setTimeout(() => {
      fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(wallet) })
        .catch(e => console.error('[wallet save]', e));
    }, 500);
    return () => clearTimeout(t);
  }, [wallet, walletLoaded]);

  // ── Tracked sources + rules from disk ──
  const [disk, setDisk] = useState(null);
  const refresh = useCallback(async () => {
    const [practice, workouts, exercises, cardio, rules] = await Promise.all(
      ['/api/practice', '/api/workouts', '/api/exercises', '/api/cardio', '/api/rewards'].map(getJson),
    );
    setDisk({
      practice: arr(practice), workouts: arr(workouts), exercises: arr(exercises), cardio: arr(cardio),
      rulesets: Array.isArray(rules) ? migrateRulesets(rules) : [],
    });
  }, []);
  useEffect(() => { refresh(); }, [refresh, view]);
  useEffect(() => {
    let t;
    const soon = () => { clearTimeout(t); t = setTimeout(refresh, 300); };
    window.addEventListener('focus', soon);
    window.addEventListener(DATA_SAVED_EVENT, soon);
    return () => { clearTimeout(t); window.removeEventListener('focus', soon); window.removeEventListener(DATA_SAVED_EVENT, soon); };
  }, [refresh]);

  const byDay = useMemo(() => (disk ? sourcesByDay({ ...disk, applications: applications ?? undefined }) : null), [disk, applications]);
  const rulesets = disk?.rulesets;
  const today = toLocalISODate();

  // ── Credit finished weeks (idempotent; computed against the latest ledger) ──
  useEffect(() => {
    if (!walletLoaded || !byDay || !rulesets?.length) return;
    setWallet(w => {
      const add = settleWeeks({ rulesets, byDay, ledger: w.ledger, today });
      return add.length ? { ...w, ledger: [...w.ledger, ...add] } : w;
    });
  }, [walletLoaded, byDay, rulesets, today]);

  // ── Past data / rules changed? ──
  const stale = useMemo(
    () => (wallet && byDay && rulesets ? findStale({ rulesets, byDay, ledger: wallet.ledger }) : []),
    [wallet, byDay, rulesets],
  );
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(DISMISS_KEY); } catch { return null; } });
  const key = staleKey(stale);
  const dismiss = () => {
    setDismissed(key);
    try { localStorage.setItem(DISMISS_KEY, key); } catch { /* storage unavailable */ }
  };
  const recalc = () => setWallet(w => {
    const s = findStale({ rulesets, byDay, ledger: w.ledger });
    return s.length ? { ...w, ledger: recalculate({ rulesets, byDay, ledger: w.ledger, stale: s, today }) } : w;
  });

  const value = useMemo(() => ({ wallet, setWallet, byDay, rulesets, stale, recalc }), [wallet, byDay, rulesets, stale]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <RewardsContext.Provider value={value}>
      {children}
      {stale.length > 0 && key !== dismissed && (
        <Toast
          title="⚠️ Past data changed"
          onClose={dismiss}
          actions={[{ label: 'Recalculate', primary: true, onClick: recalc }, { label: 'Dismiss', onClick: dismiss }]}
        >
          Rewards already credited for these no longer match:
          <ul className="toast-list">
            {stale.map(s => (
              <li key={s.taskId}>
                <b>{s.section} · {s.taskName}</b> from week of {formatWeek(s.fromWeek)}
                <span className="toast-reason"> ({[...s.reasons].map(r => (r === 'data' ? 'data changed' : 'rules changed')).join(', ')})</span>
              </li>
            ))}
          </ul>
        </Toast>
      )}
    </RewardsContext.Provider>
  );
}
