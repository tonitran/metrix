import { useEffect, useState } from 'react';
import { notifyDataSaved } from '../../lib/utils';
import EditableCell from '../../components/EditableCell';
import { todayISO } from '../../lib/constants';
import { weekStart } from '../rewards/rewards';
import {
  CARDIO_TYPES, EFFORT_LEVELS, EFFORT_LABELS, MAX_MINUTES, nextCardioId,
  applyCardioEdit, validateSession, sortNewestFirst, cardioTotals, formatBpm,
} from './cardio';

const SPECS = {
  date: { input: 'date' },
  type: { input: 'select', options: CARDIO_TYPES },
  minutes: { input: 'number' },
  effort: { input: 'select', options: EFFORT_LEVELS.map(String), labels: EFFORT_LABELS },
  bpm: { input: 'text' },
};

function EffortBadge({ effort }) {
  return (
    <span className="cardio-effort" title={EFFORT_LABELS[effort]}>
      {EFFORT_LEVELS.map(n => <i key={n} className={'rule-pip' + (n <= effort ? ' rule-pip--on' : '')} />)}
      <span>{EFFORT_LABELS[effort]?.split(' · ')[1]}</span>
    </span>
  );
}

export default function CardioView() {
  const [sessions, setSessions] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(() => ({ date: todayISO(), type: 'Walk', minutes: '', effort: '1', bpm: '' }));
  const [formError, setFormError] = useState(null);
  const [editing, setEditing] = useState(null); // { id, field }

  useEffect(() => {
    fetch('/api/cardio')
      .then(r => r.json())
      .then(d => { setSessions(Array.isArray(d) ? d : []); setLoaded(true); })
      .catch(e => { console.error('[cardio load]', e); setSessions([]); });
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      fetch('/api/cardio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sessions),
      }).then(notifyDataSaved).catch(e => console.error('[cardio save]', e));
    }, 500);
    return () => clearTimeout(t);
  }, [sessions, loaded]);

  if (!sessions) return <div className="practice-loading">Loading cardio…</div>;

  const totals = cardioTotals(sessions, weekStart());

  const add = (ev) => {
    ev.preventDefault();
    const r = validateSession({ id: nextCardioId(sessions), ...form });
    if (!r.ok) {
      setFormError(r.field === 'minutes' ? `Duration must be 1–${MAX_MINUTES} whole minutes`
        : r.field === 'bpm' ? 'BPM is "avg / max" (30–250, max ≥ avg), either one, or blank' : `Check the ${r.field}`);
      return;
    }
    setSessions(prev => [...prev, r.value]);
    setForm(f => ({ ...f, minutes: '', bpm: '' })); // keep date, type and effort for quick entry
    setFormError(null);
  };

  const cell = (s, field) => ({
    spec: SPECS[field],
    text: field === 'bpm' ? formatBpm(s).replaceAll('—', '').trim().replace(/^\/\s*$/, '') : String(s[field]),
    editing: editing?.id === s.id && editing.field === field,
    onEdit: () => setEditing({ id: s.id, field }),
    onSave: (raw) => {
      setSessions(prev => prev.map(x => (x.id === s.id ? applyCardioEdit(x, field, raw) : x)));
      setEditing(null);
    },
    onCancel: () => setEditing(null),
    inputProps: field === 'minutes' ? { min: 1, max: MAX_MINUTES } : field === 'bpm' ? { placeholder: 'avg / max' } : undefined,
  });

  const remove = (s) => {
    if (!window.confirm(`Delete the ${s.minutes}-min ${s.type} on ${s.date}?`)) return;
    setSessions(prev => prev.filter(x => x.id !== s.id));
  };

  return (
    <div className="practice cardio">
      <div className="practice-tiles">
        <div className="stat-item"><span className="stat-value">{totals.weekSessions}</span><span className="stat-label">Sessions this week</span></div>
        <div className="stat-item"><span className="stat-value">{totals.weekMinutes}</span><span className="stat-label">Minutes this week</span></div>
        <div className="stat-item"><span className="stat-value">{totals.sessions}</span><span className="stat-label">Total sessions</span></div>
        <div className="stat-item"><span className="stat-value">{totals.minutes}</span><span className="stat-label">Total minutes</span></div>
      </div>

      <section className="practice-card">
        <div className="practice-card-header"><h2>Cardio log</h2></div>

        <form className="cardio-add" onSubmit={add}>
          <label>Date<input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></label>
          <label>Type
            <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
              {CARDIO_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label>Duration
            <span className="cardio-minutes">
              <input type="number" min="1" max={MAX_MINUTES} placeholder="30" value={form.minutes}
                onChange={e => { setForm(f => ({ ...f, minutes: e.target.value })); setFormError(null); }} />
              min
            </span>
          </label>
          <label>Effort
            <select value={form.effort} onChange={e => setForm(f => ({ ...f, effort: e.target.value }))}>
              {EFFORT_LEVELS.map(n => <option key={n} value={n}>{EFFORT_LABELS[n]}</option>)}
            </select>
          </label>
          <label>Avg / Max BPM
            <input className="cardio-bpm-input" placeholder="150 / 175" value={form.bpm}
              onChange={e => { setForm(f => ({ ...f, bpm: e.target.value })); setFormError(null); }} />
          </label>
          <button type="submit" className="btn-add">+ Add</button>
          {formError && <span className="rule-error" role="alert">{formError}</span>}
        </form>

        {sessions.length === 0 ? (
          <p className="practice-note">No cardio logged yet — add your first session above.</p>
        ) : (
          <div className="practice-table-wrap">
            <table className="practice-table cardio-table">
              <thead>
                <tr><th>Date</th><th>Type</th><th>Duration</th><th>Effort</th><th>Avg / Max BPM</th><th aria-label="Delete" /></tr>
              </thead>
              <tbody>
                {sortNewestFirst(sessions).map(s => (
                  <tr key={s.id}>
                    <EditableCell {...cell(s, 'date')} className="nowrap">{s.date}</EditableCell>
                    <EditableCell {...cell(s, 'type')} className="nowrap">{s.type}</EditableCell>
                    <EditableCell {...cell(s, 'minutes')} className="nowrap">{s.minutes} min</EditableCell>
                    <EditableCell {...cell(s, 'effort')}><EffortBadge effort={s.effort} /></EditableCell>
                    <EditableCell {...cell(s, 'bpm')} className="nowrap cardio-bpm">{formatBpm(s)}</EditableCell>
                    <td className="cardio-del"><button type="button" className="rule-remove" title="Delete session" onClick={() => remove(s)}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
