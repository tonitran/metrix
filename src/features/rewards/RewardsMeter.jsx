import { useEffect, useRef, useState } from 'react';
import { toLocalISODate } from '../../lib/utils';
import { walletTotals, canRedeem } from './wallet';
import { useRewards } from './RewardsProvider';
import PointsTimeline from './PointsTimeline';

export default function RewardsMeter() {
  const { wallet, setWallet } = useRewards() ?? {}; // the wallet is owned (loaded + saved) by RewardsProvider
  const [hover, setHover] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [earnAmount, setEarnAmount] = useState('');

  if (!wallet) return null;

  const { goalAmount: goal, prizes, ledger } = wallet;
  const { totalPoints, spent, balance } = walletTotals(wallet);
  const pct = goal > 0 ? Math.min(1, balance / goal) : 1;
  const over = balance - goal;
  const ready = balance >= goal;

  const addLedger = (entry) => setWallet(w => ({
    ...w, ledger: [...w.ledger, { id: Date.now(), date: toLocalISODate(), ...entry }],
  }));

  const earn = (ev) => {
    ev.preventDefault();
    const n = Number(earnAmount);
    if (!Number.isFinite(n) || n <= 0) return;
    addLedger({ type: 'earn', points: n, note: 'Manual' });
    setEarnAmount('');
  };

  const redeem = (prize) => {
    if (!canRedeem(balance, goal, prize.cost)) return;
    if (!confirm(`Spend ${prize.cost} RP on "${prize.name}"?`)) return;
    addLedger({ type: 'spend', points: prize.cost, note: prize.name, prizeId: prize.id });
  };

  // Label sits inside the fill near its end; it moves outside when the fill is too short.
  const labelInside = pct >= 0.12;

  return (
    <div className="meter-wrap">
      <div className="meter-row">
        <div
          className={'meter' + (ready ? ' meter--ready' : '')}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          role="meter" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={balance}
          aria-label={`${balance} of ${goal} RP`}
        >
          <div className="meter-fill" style={{ width: `${pct * 100}%` }}>
            {/* over > 0 means the fill is full, so the label is always inside; the tag sits just left of it */}
            {over > 0 && <span className="meter-over">+{over} over</span>}
            {labelInside && <span className="meter-label meter-label--inside">{balance}</span>}
          </div>
          {!labelInside && <span className="meter-label" style={{ left: `calc(${pct * 100}% + 8px)` }}>{balance}</span>}
          {hover && (
            <div className="meter-tooltip">
              <b>{balance}</b> of {goal}
              <div className="meter-tooltip-sub">
                {ready ? 'Goal reached — you can redeem a prize!' : `${goal - balance} more to unlock prizes`}
              </div>
            </div>
          )}
        </div>

        <button
          className={'gift-btn timeline-btn' + (timelineOpen ? ' timeline-btn--open' : '')}
          onClick={() => setTimelineOpen(o => !o)}
          title="RP over time" aria-pressed={timelineOpen}
        >
          <ChartIcon />
        </button>
        <div className="gift-anchor">
          <button
            className={'gift-btn' + (ready ? ' gift-btn--ready' : '')}
            onClick={() => setShopOpen(o => !o)}
            title="Prizes"
            aria-expanded={shopOpen}
          >
            <GiftIcon />
          </button>
          {shopOpen && (
            <PrizeShop
              prizes={prizes}
              balance={balance}
              goal={goal}
              onRedeem={redeem}
              onClose={() => setShopOpen(false)}
              onAdd={(p) => setWallet(w => ({ ...w, prizes: [...w.prizes, { id: Date.now(), ...p }] }))}
              onRemove={(id) => setWallet(w => ({ ...w, prizes: w.prizes.filter(p => p.id !== id) }))}
            />
          )}
        </div>
      </div>

      {timelineOpen && <PointsTimeline ledger={ledger} />}

      <div className="meter-caption">
        <label className="meter-goal">
          Goal
          <input
            type="number" min="1" value={goal}
            onChange={e => setWallet(w => ({ ...w, goalAmount: Math.max(1, Number(e.target.value) || 1) }))}
          />
          RP
        </label>
        <span>All-time <b>{totalPoints}</b></span>
        <span>Spent <b>{spent}</b></span>
        <span>Unspent <b>{balance}</b></span>
        <form className="meter-earn" onSubmit={earn} title="Manual RP until activity tracking exists">
          <input type="number" min="1" placeholder="RP" value={earnAmount} onChange={e => setEarnAmount(e.target.value)} />
          <button type="submit" className="meter-earn-btn">+ Add RP</button>
        </form>
      </div>

      {ledger.some(e => e.type === 'spend') && (
        <div className="meter-history">
          Recent prizes: {ledger.filter(e => e.type === 'spend').slice(-3).reverse()
            .map(e => `${e.note} (−${e.points}, ${e.date})`).join(' · ')}
        </div>
      )}
    </div>
  );
}

function PrizeShop({ prizes, balance, goal, onRedeem, onAdd, onRemove, onClose }) {
  const ref = useRef(null);
  const [form, setForm] = useState({ category: '', name: '', cost: '' });

  // Close on outside click / Escape
  useEffect(() => {
    const onDown = (e) => { if (ref.current && !ref.current.closest('.gift-anchor').contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const categories = [...new Set(prizes.map(p => p.category))];

  const submit = (ev) => {
    ev.preventDefault();
    const name = form.name.trim();
    const cost = Number(form.cost);
    if (!name || !Number.isFinite(cost) || cost < 0) return;
    onAdd({ category: form.category.trim() || 'General', name, cost });
    setForm(f => ({ ...f, name: '', cost: '' })); // keep category for quick entry
  };

  return (
    <div className="prize-shop" ref={ref}>
      {!prizes.length && <p className="prize-empty">No prizes yet — add one below.</p>}
      {categories.map(cat => (
        <div key={cat} className="prize-cat">
          <div className="prize-cat-name">{cat}</div>
          <ul>
            {prizes.filter(p => p.category === cat).map(p => {
              const ok = canRedeem(balance, goal, p.cost);
              return (
                <li key={p.id} className="prize-item">
                  <button className="prize-remove" title="Remove prize"
                    onClick={() => confirm(`Remove "${p.name}"?`) && onRemove(p.id)}>×</button>
                  <span className="prize-name">{p.name}</span>
                  <button
                    className="prize-cost" disabled={!ok} onClick={() => onRedeem(p)}
                    title={ok ? 'Redeem' : balance < goal ? `Reach the ${goal} RP goal first` : `Need ${p.cost - balance} more RP`}
                  >
                    {p.cost}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <form className="prize-add" onSubmit={submit}>
        <datalist id="prize-cats">{categories.map(c => <option key={c} value={c} />)}</datalist>
        <span className="prize-add-plus">+</span>
        <input list="prize-cats" placeholder="Category" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} />
        <input placeholder="Item" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        <input type="number" min="0" placeholder="RP" value={form.cost} onChange={e => setForm(f => ({ ...f, cost: e.target.value }))} />
        <button type="submit" hidden />
      </form>
    </div>
  );
}

function ChartIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h16" />
      <rect x="5" y="12" width="3" height="8" rx="1" />
      <rect x="10.5" y="8" width="3" height="12" rx="1" />
      <rect x="16" y="4" width="3" height="16" rx="1" />
    </svg>
  );
}

function GiftIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" />
      <path d="M12 8v13" />
      <path d="M12 8c-1.5-3-5-4-5.5-1.8C6 8 9.5 8 12 8z" />
      <path d="M12 8c1.5-3 5-4 5.5-1.8C18 8 14.5 8 12 8z" />
    </svg>
  );
}
