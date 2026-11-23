import { useEffect, useMemo, useState } from 'react';
import { notifyDataSaved, toLocalISODate } from '../../lib/utils';
import RewardsMeter from './RewardsMeter';
import {
  METRICS, SECTIONS, DEFAULT_TASKS, migrateRulesets, DAY_LABELS, newTask, setTaskField,
  weekStart, addWeeks, formatWeek, rulesetFor, scoreWeek, changedFields,
  minEffortHitDays, guaranteedBonuses, minEffortRP, maxRP, parseBonuses, formatBonuses,
  RATING_MAX, clampRating, SORT_KEYS, sortTasks, SOURCES,
} from './rewards';
import { useRewards } from './RewardsProvider';
import { amountsFor, rulesForWeek, autoId, weekDates } from './tracking';

const TIER_CLASS = { target: 'tier--target', minimum: 'tier--minimum', none: '' };

export default function RewardsView() {
  const [rulesets, setRulesets] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState('current'); // 'current' | 'upcoming'
  // Card sort (priority / effort), remembered per browser.
  const [sort, setSortState] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem('rewards.sort'));
      return SORT_KEYS[v?.key] ? { key: v.key, dir: v.dir === 'asc' ? 'asc' : 'desc' } : { key: 'default', dir: 'desc' };
    } catch { return { key: 'default', dir: 'desc' }; }
  });
  const setSort = (next) => {
    setSortState(next);
    try { localStorage.setItem('rewards.sort', JSON.stringify(next)); } catch { /* storage unavailable */ }
  };

  const thisWeek = weekStart();
  const nextWeek = addWeeks(thisWeek, 1);

  useEffect(() => {
    fetch('/api/rewards')
      .then(r => r.json())
      .then(d => {
        const list = Array.isArray(d) && d.length ? migrateRulesets(d)
          // First run: seed defaults as the ruleset already in force this week
          : [{ effectiveWeek: thisWeek, tasks: DEFAULT_TASKS }];
        setRulesets(list);
        setLoaded(true);
      })
      .catch(e => { console.error('[rewards load]', e); setRulesets([{ effectiveWeek: thisWeek, tasks: DEFAULT_TASKS }]); });
  }, [thisWeek]);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      fetch('/api/rewards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rulesets),
      }).then(notifyDataSaved).catch(e => console.error('[rewards save]', e));
    }, 500);
    return () => clearTimeout(t);
  }, [rulesets, loaded]);

  const current = useMemo(() => rulesets && rulesetFor(rulesets, thisWeek), [rulesets, thisWeek]);
  const { byDay, wallet } = useRewards() ?? {};
  // Live "this week so far" for tracked tasks, scored with the rules that will credit this week.
  const liveFor = (t) => {
    if (!t.source || !byDay?.[t.source]) return null;
    const rs = rulesForWeek(rulesets, thisWeek);
    const rule = rs?.tasks.find(x => x.id === t.id) ?? t;
    const amounts = amountsFor(byDay[t.source], thisWeek);
    // Only days up to today count: future days aren't misses yet (they'd wrongly break the streak).
    const dates = weekDates(thisWeek);
    const elapsed = dates.filter(d => d <= toLocalISODate()).length;
    const result = scoreWeek(rule, amounts.slice(0, elapsed));
    const lastCredit = wallet?.ledger.find(e => e.id === autoId(addWeeks(thisWeek, -1), t.id)) ?? null;
    return { amounts, result, elapsed, lastCredit, dates, rulesWeek: rs && rs.effectiveWeek !== current?.effectiveWeek ? rs.effectiveWeek : null };
  };
  const draft = rulesets?.find(r => r.effectiveWeek === nextWeek) ?? null;

  if (!rulesets) return <div className="practice-loading">Loading rewards rules…</div>;

  const currentTasks = current?.tasks ?? [];
  const upcomingTasks = draft?.tasks ?? currentTasks;
  const editable = mode === 'upcoming';
  const tasks = editable ? upcomingTasks : currentTasks;
  const currentById = Object.fromEntries(currentTasks.map(t => [t.id, t]));
  const removed = editable ? currentTasks.filter(t => !upcomingTasks.some(u => u.id === t.id)) : [];

  // Every edit writes to next week's ruleset, creating it from the current one if needed.
  const editUpcoming = (fn) => setRulesets(prev => {
    const base = prev.find(r => r.effectiveWeek === nextWeek)?.tasks ?? rulesetFor(prev, thisWeek)?.tasks ?? [];
    const others = prev.filter(r => r.effectiveWeek !== nextWeek);
    return [...others, { effectiveWeek: nextWeek, tasks: fn(structuredClone(base)) }];
  });
  const updateTask = (id, path, value) => editUpcoming(ts => ts.map(t => (t.id === id ? setTaskField(t, path, value) : t)));
  const discardDraft = () => {
    if (confirm('Discard all upcoming rule changes?')) setRulesets(prev => prev.filter(r => r.effectiveWeek !== nextWeek));
  };

  const pendingCount = draft
    ? upcomingTasks.filter(t => { const c = changedFields(currentById[t.id], t); return !c || c.size; }).length + removed.length
    : 0;
  const weeklyMax = tasks.reduce((sum, t) => sum + maxRP(t), 0);
  const weeklyMinEffort = tasks.reduce((sum, t) => sum + minEffortRP(t), 0);

  return (
    <div className="practice rewards">
      <div className="practice-tiles">
        <div className="view-toggle" role="group" aria-label="Ruleset">
          <button className={mode === 'current' ? 'active' : ''} onClick={() => setMode('current')}>
            Current · wk of {formatWeek(thisWeek)}
          </button>
          <button className={mode === 'upcoming' ? 'active' : ''} onClick={() => setMode('upcoming')}>
            Upcoming · wk of {formatWeek(nextWeek)}{pendingCount > 0 && <span className="rewards-pending-dot">{pendingCount}</span>}
          </button>
        </div>
        <div className="stat-item"><span className="stat-value">{tasks.length}</span><span className="stat-label">Tasks</span></div>
        <div className="stat-item"><span className="stat-value">{weeklyMinEffort}</span><span className="stat-label">Min-effort RP / week</span></div>
        <div className="stat-item"><span className="stat-value">{weeklyMax}</span><span className="stat-label">Max RP / week</span></div>
        <div className="stat-item"><span className="stat-value">{pendingCount}</span><span className="stat-label">Pending changes</span></div>
        <div className="rewards-sort">
          <label>
            Sort
            <select value={sort.key} onChange={e => setSort({ ...sort, key: e.target.value })} aria-label="Sort cards">
              {Object.entries(SORT_KEYS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {sort.key !== 'default' && (
            <button
              className="rewards-sort-dir" onClick={() => setSort({ ...sort, dir: sort.dir === 'desc' ? 'asc' : 'desc' })}
              title={sort.dir === 'desc' ? 'Highest first (click for lowest first)' : 'Lowest first (click for highest first)'}
            >
              {sort.dir === 'desc' ? '5 → 1 ↓' : '1 → 5 ↑'}
            </button>
          )}
        </div>
        <div className="rewards-actions">
          {editable && draft && <button className="btn-cancel" onClick={discardDraft}>Discard changes</button>}
          {editable && <button className="btn-add" onClick={() => editUpcoming(ts => [...ts, newTask()])}>+ Add Task</button>}
        </div>
      </div>

      <RewardsMeter />

      <p className="rewards-banner">
        {editable
          ? <>✏️ Editing next week's rules. Changes take effect <b>Monday, {formatWeek(nextWeek)}</b> — this week's rules stay locked.</>
          : <>🔒 Rules in force this week (since {formatWeek(current?.effectiveWeek ?? thisWeek)}). Switch to <b>Upcoming</b> to adjust them.</>}
        {' '}Tracked tasks are credited automatically each week; the “Preview a week” grid is scratch only.
      </p>

      {removed.length > 0 && (
        <p className="rewards-removed">Removed next week: {removed.map(t => t.name).join(', ')}</p>
      )}

      <div className="rewards-grid">
        {sortTasks(tasks, sort).map(t => (
          <RuleCard
            key={t.id}
            task={t}
            editable={editable}
            changes={editable && draft ? changedFields(currentById[t.id], t) : new Set()}
            isNew={editable && !currentById[t.id]}
            onChange={(path, v) => updateTask(t.id, path, v)}
            onRemove={() => editUpcoming(ts => ts.filter(x => x.id !== t.id))}
            live={editable ? null : liveFor(t)}
          />
        ))}
      </div>
    </div>
  );
}

// "X out of 5" rating as five pips. Read-only unless editable.
function Rating({ label, value, editable, changed, onChange }) {
  const v = clampRating(value);
  return (
    <span className={'rule-rating' + (changed ? ' rule-field--changed' : '')} role="radiogroup" aria-label={label}>
      <span className="rule-rating-label">{label}</span>
      {Array.from({ length: RATING_MAX }, (_, i) => i + 1).map(n => (
        <button
          key={n} type="button" role="radio" aria-checked={n === v} aria-label={`${label} ${n} of ${RATING_MAX}`}
          className={'rule-pip' + (n <= v ? ' rule-pip--on' : '')} disabled={!editable}
          onClick={() => onChange(n)}
        />
      ))}
      <span className="rule-rating-value">{v}/{RATING_MAX}</span>
    </span>
  );
}

// Streak bonus list, e.g. "1, 1, 1, 2, 2". Validated with parseBonuses on blur/Enter; saved only when valid.
function BonusesInput({ bonuses, editable, changed, onSave }) {
  const [draft, setDraft] = useState(formatBonuses(bonuses));
  const [error, setError] = useState(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) { setDraft(formatBonuses(bonuses)); setError(null); } }, [bonuses, focused]);

  const commit = () => {
    const r = parseBonuses(draft);
    if (!r.ok) { setError(r.error); return false; }
    setError(null);
    if (formatBonuses(r.value) !== formatBonuses(bonuses)) onSave(r.value);
    setDraft(formatBonuses(r.value));
    return true;
  };
  return (
    <span className="rule-bonuses-edit">
      <input
        className={'rule-input rule-bonuses-input' + (changed ? ' rule-field--changed' : '') + (error ? ' rule-input--error' : '')}
        value={draft} disabled={!editable} placeholder="1, 1, 2" aria-label="Streak bonuses (RP per hit)"
        aria-invalid={!!error}
        onFocus={() => setFocused(true)}
        onChange={e => { setDraft(e.target.value); if (error) setError(null); }}
        onBlur={() => { commit(); setFocused(false); }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); if (commit()) e.currentTarget.blur(); }
          if (e.key === 'Escape') { setDraft(formatBonuses(bonuses)); setError(null); e.currentTarget.blur(); }
        }}
      />
      {error && <span className="rule-error" role="alert">{error} — not saved</span>}
    </span>
  );
}

function RuleCard({ task: t, editable, changes, isNew, onChange, onRemove, live }) {
  const [sim, setSim] = useState(() => Array(7).fill(''));
  const [simOpen, setSimOpen] = useState(false); // scratch preview is hidden until asked for
  const result = scoreWeek(t, sim);
  const ch = (k) => (changes?.has(k) ? ' rule-field--changed' : '');

  const num = (path, value, props = {}) => (
    <input
      type="number" min="0" className={'rule-input' + ch(path)} value={value} disabled={!editable}
      onChange={e => onChange(path, e.target.value === '' ? 0 : Number(e.target.value))} {...props}
    />
  );
  const tierRow = (label, dotClass, base) => {
    const [g, k] = base.split('.').length === 2 ? base.split('.') : [base];
    const v = k ? t[g][k] : t[g];
    return (
      <div className="rule-row">
        <span className="rule-label">{dotClass && <i className={`tier-dot ${dotClass}`} />}{label}</span>
        {num(`${base}.amount`, v.amount)} <span className="rule-unit-text">{t.unit}</span>
        <span className="rule-arrow">→</span>
        {num(`${base}.points`, v.points)} <span className="rule-unit-text">RP</span>
      </div>
    );
  };

  const s = t.streak;
  const sure = guaranteedBonuses(t);
  // Live highlight: bonuses earned by the streak that's still alive this week (cleared if it breaks).
  const streakNow = live && s.enabled ? live.result.streak.streak : 0;
  // Bold (no fill): the highest bonus reached this week — capped at the last pill.
  const bestIdx = live && s.enabled && live.result.streak.best > 0 ? Math.min(live.result.streak.best, s.bonuses.length) - 1 : -1;
  const hitDays = minEffortHitDays(t);
  const sureRP = s.bonuses.slice(0, sure).reduce((a, b) => a + b, 0);
  const allRP = s.bonuses.reduce((a, b) => a + b, 0);

  return (
    <div className="practice-card rule-card">
      <div className="rule-card-head">
        {editable
          ? <input className={'rule-name-input' + ch('name')} value={t.name} onChange={e => onChange('name', e.target.value)} />
          : <h3 className="rule-name">{t.name}</h3>}
        {isNew && <span className="rule-badge">New</span>}
        {editable && <button className="rule-remove" title="Remove task" onClick={onRemove}>×</button>}
      </div>

      <div className="rule-meta">
        <select className={'rule-select' + ch('section')} value={t.section} disabled={!editable} onChange={e => onChange('section', e.target.value)}>
          {SECTIONS.map(x => <option key={x}>{x}</option>)}
        </select>
        <select className={'rule-select' + ch('metric')} value={t.metric} disabled={!editable || !!t.source} title={t.source ? 'Set by the tracked source' : undefined} onChange={e => onChange('metric', e.target.value)}>
          {Object.entries(METRICS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
        </select>
        <input className={'rule-input rule-unit' + ch('unit')} value={t.unit} disabled={!editable} onChange={e => onChange('unit', e.target.value)} title="Unit" />
      </div>

      <label className="rule-source">
        <span>Tracked from</span>
        <select className={'rule-select' + ch('source')} value={t.source ?? ''} disabled={!editable} onChange={e => onChange('source', e.target.value || null)}>
          <option value="">Not tracked (manual)</option>
          {Object.entries(SOURCES).map(([k, src]) => <option key={k} value={k}>{src.label}</option>)}
        </select>
      </label>

      {live && (
        <div className="rule-live">
          <div className="rule-live-head">
            <span>This week so far</span>
            <span>
              <b>{live.result.total} RP</b> if the week ended now
              {live.rulesWeek && <span className="rule-live-note" title="One-time exception: weeks Sep 21 – Nov 22 are scored with these rules"> · {formatWeek(live.rulesWeek)} rules</span>}
            </span>
          </div>
          <div className="rule-live-days">
            {DAY_LABELS.map((d, i) => (
              <span key={d} className={'rule-live-day ' + (i < live.elapsed ? TIER_CLASS[live.result.days[i].tier] : 'rule-live-day--future')} title={`${live.dates[i]}: ${live.amounts[i]} ${t.unit}`}>
                <small>{d}</small>{i < live.elapsed ? live.amounts[i] || '·' : ''}
              </span>
            ))}
          </div>
          {live.lastCredit && (
            <div className="rule-live-last">Last week credited: <b>{live.lastCredit.points >= 0 ? '+' : ''}{live.lastCredit.points} RP</b></div>
          )}
        </div>
      )}

      <div className="rule-ratings">
        <Rating label="Priority" value={t.priority} editable={editable} changed={changes?.has('priority')} onChange={v => onChange('priority', v)} />
        <Rating label="Effort" value={t.effort} editable={editable} changed={changes?.has('effort')} onChange={v => onChange('effort', v)} />
      </div>

      <div className="rule-rows">
        {tierRow('Minimum / day', 'tier--minimum', 'minimum')}
        {tierRow('Target / day', 'tier--target', 'target')}
        <div className="rule-row">
          <span className="rule-label">Grace</span>
          {num('grace.days', t.grace.days, { max: 6 })} <span className="rule-unit-text">day(s)</span>
          <span className="rule-arrow">→</span>
          {num('grace.penalty', t.grace.penalty)} <span className="rule-unit-text">RP penalty</span>
        </div>
        {tierRow('Minimum / week', 'tier--minimum', 'weekly.minimum')}
        {tierRow('Target / week', 'tier--target', 'weekly.target')}
        <div className="rule-row rule-row--streak">
          <label className={'rule-label' + ch('streak.enabled')}>
            <input type="checkbox" checked={s.enabled} disabled={!editable}
              onChange={e => onChange('streak.enabled', e.target.checked)} />
            {s.enabled ? (
              <span className="rule-tip-anchor" tabIndex={0} aria-describedby={`streak-tip-${t.id}`}>
                <span className="rule-tip-text">Streak bonus</span>
                <span className="rule-tip" role="tooltip" id={`streak-tip-${t.id}`}>
                  Grace {t.grace.days}: hit target on <b>{hitDays.map(d => DAY_LABELS[d]).join(' · ')}</b> to keep the streak alive all week
                  → that guarantees the first {sure} bonus{sure === 1 ? '' : 'es'} (<b>{sureRP} RP</b>).
                  {live && <> Filled = your current streak; <b>bold</b> = the highest bonus reached this week.</>}
                  {s.bonuses.length > 1 && <> {s.bonuses.length} hits in a row earns all <b>{allRP} RP</b>.</>}
                  {t.grace.penalty > 0 && <> Missing more than {t.grace.days} day(s) in a row resets the streak and costs {t.grace.penalty} RP.</>}
                </span>
              </span>
            ) : 'Streak bonus'}
          </label>
          {s.enabled && (
            <BonusesInput bonuses={s.bonuses} editable={editable} changed={changes?.has('streak.bonuses')} onSave={v => onChange('streak.bonuses', v)} />
          )}
        </div>
        {s.enabled && (
          <div className="rule-streak">
            <div className="rule-bonus-chips">
              {s.bonuses.map((b, i) => (
                <span key={i} className={'rule-bonus-chip' + (i < streakNow ? ' rule-bonus-chip--earned' : '') + (i === bestIdx ? ' rule-bonus-chip--best' : '')}
                  title={`Target hit #${i + 1} of a streak${i < streakNow ? ' — current streak' : ''}${i === bestIdx ? ' — best this week' : ''}`}>
                  +{b}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {t.target.amount < t.minimum.amount && (
        <p className="rule-warning">Daily target is lower than the daily minimum — the minimum tier will never apply.</p>
      )}
      {t.weekly.target.amount > 0 && t.weekly.target.amount < t.weekly.minimum.amount && (
        <p className="rule-warning">Weekly target is lower than the weekly minimum — the weekly minimum will never apply.</p>
      )}

      <div className="rule-range">
        <span>Min-effort <b>{minEffortRP(t)} RP</b></span>
        <span>Max <b>{maxRP(t)} RP</b> / week</span>
      </div>

      {!simOpen ? (
        <div className="rule-sim rule-sim--closed">
          <button type="button" className="rule-sim-toggle" aria-expanded="false" onClick={() => setSimOpen(true)}>[Preview]</button>
        </div>
      ) : (
      <div className="rule-sim">
        <div className="rule-sim-head">
          <span>Preview a week <span className="rule-sim-note">(scratch, not saved)</span></span>
          <span className="rule-sim-actions">
            <button className="rule-sim-clear" onClick={() => setSim(Array(7).fill(''))}>clear</button>
            <button className="rule-sim-clear" aria-expanded="true" onClick={() => setSimOpen(false)}>hide</button>
          </span>
        </div>
        <div className="rule-sim-days">
          {DAY_LABELS.map((d, i) => {
            const day = result.days[i];
            const st = result.streak.perDay[i];
            return (
              <div key={d} className={'rule-sim-day ' + TIER_CLASS[day.tier]}>
                <span className="rule-sim-label">{d}</span>
                <input
                  value={sim[i]} placeholder={t.metric === 'volume' ? 'WxSxR' : '0'}
                  title={METRICS[t.metric].hint}
                  onChange={e => setSim(v => v.map((x, j) => (j === i ? e.target.value : x)))}
                />
                <span className="rule-sim-pts">{day.points ? `+${day.points}` : '·'}</span>
                {st.bonus > 0 && <span className="rule-sim-bonus">+{st.bonus}★</span>}
                {st.penalty > 0 && <span className="rule-sim-penalty">−{st.penalty}</span>}
                {st.trace && st.trace !== 'miss' && <span className={`rule-trace rule-trace--${st.trace}`}>{st.trace}</span>}
              </div>
            );
          })}
        </div>
        <div className="rule-sim-total">
          {result.daily} daily
          {' + '}<span className={result.weekly.points ? 'bonus-earned' : 'bonus-missed'}>{result.weekly.points} weekly</span>
          {s.enabled && <>{' + '}<span className={result.streak.bonus ? 'bonus-earned' : 'bonus-missed'}>{result.streak.bonus} streak</span></>}
          {result.streak.penalty > 0 && <>{' − '}<span className="rule-sim-penalty">{result.streak.penalty} penalty</span></>}
          {' '}= <b>{result.total} RP</b>
        </div>
      </div>
      )}
    </div>
  );
}
