import { useEffect, useState } from 'react';
import {
  EXERCISE_KINDS, GOAL_FIELDS, MUSCLE_GROUPS, hasGoal, weekGoalProgress, goalLabel,
} from './strength';
import { weekStart } from '../rewards/rewards';

const fmt = (n) => n.toLocaleString('en-US');
const shortDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' });
const COLS = 8;
const RECENT_DAYS = 30;  // window for "how often trained" in group headers
const NEGLECT_DAYS = 14; // no direct work for this long → flagged
const DAY_MS = 86400000;
const daysAgo = (iso) => Math.floor((Date.now() - new Date(iso + 'T00:00:00')) / DAY_MS);

// Exercise catalog table, grouped by primary muscle group:
// add / rename / retype exercises, set muscles, and set per-exercise goals.
// `summary` comes from exerciseSummary(workouts), keyed by lowercase name.
export default function ExerciseGoals({ exercises, summary, filter, onFilter, onUpdate, onRename, onAdd, onRemove }) {
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState('weighted');
  const [newGroup, setNewGroup] = useState('');
  const byName = Object.fromEntries(summary.map(s => [s.name.toLowerCase(), s]));
  const tracked = new Set(exercises.map(e => e.name.toLowerCase()));
  const untracked = summary.filter(s => !tracked.has(s.name.toLowerCase()));
  const lastOf = (ex) => byName[ex.name.toLowerCase()]?.last ?? '';

  const groups = MUSCLE_GROUPS
    .map(group => ({
      group,
      rows: exercises.filter(e => (MUSCLE_GROUPS.includes(e.group) ? e.group : 'Other') === group)
        .sort((a, b) => lastOf(b).localeCompare(lastOf(a)) || a.name.localeCompare(b.name)),
      // Exercises from other groups that also work this one
      helpers: exercises.filter(e => e.group !== group && e.secondary?.includes(group)),
    }))
    .filter(g => g.rows.length);

  const add = (ev) => {
    ev.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (tracked.has(name.toLowerCase())) { alert(`"${name}" already exists.`); return; }
    onAdd({ name, kind: newKind, group: newGroup || undefined });
    setNewName('');
  };

  return (
    <div className="practice-card">
      <div className="practice-card-header">
        <h2>Exercises & Goals</h2>
        <span className="practice-note">Grouped by primary muscle · tags are secondary muscles · a goal is met when one session has enough sets at the bar</span>
      </div>
      <div className="practice-table-wrap exgoal-wrap">
        <table className="practice-table exgoal-table">
          <thead>
            <tr>
              <th>Exercise</th><th>Type</th><th>Goal (per session)</th><th>Last session</th>
              <th title="Best session this week (Mon–Sun)">This week</th><th>Top</th><th>Sessions</th><th />
            </tr>
          </thead>
          {groups.map(({ group, rows, helpers }) => {
            const lastTrained = rows.map(lastOf).filter(Boolean).sort().pop();
            // Distinct workout days in the window: direct (primary) vs. only as a helper muscle
            const recentDates = (list) => new Set(list.flatMap(e => byName[e.name.toLowerCase()]?.history ?? [])
              .map(h => h.date).filter(d => daysAgo(d) <= RECENT_DAYS));
            const direct = recentDates(rows);
            const helperOnly = [...recentDates(helpers)].filter(d => !direct.has(d)).length;
            const sinceLast = lastTrained ? daysAgo(lastTrained) : null;
            const status = sinceLast == null || sinceLast > RECENT_DAYS ? 'stale'
              : sinceLast > NEGLECT_DAYS ? 'neglected' : null;
            return (
              <tbody key={group}>
                <tr className="exgoal-group">
                  <td colSpan={COLS}>
                    <div className="exgoal-group-inner">
                    <span className="exgoal-group-name">{group}</span>
                    <span className="exgoal-freq" title={`Distinct workout days in the last ${RECENT_DAYS} days`}>
                      <b>{direct.size}</b> day{direct.size === 1 ? '' : 's'} / {RECENT_DAYS}d
                      {helperOnly > 0 && <span className="exgoal-muted"> (+{helperOnly} as helper)</span>}
                    </span>
                    {status && (
                      <span className={`exgoal-status exgoal-status--${status}`}>
                        {status === 'stale' ? `Not trained in ${RECENT_DAYS}+ days` : `Neglected · ${sinceLast}d ago`}
                      </span>
                    )}
                    <span className="exgoal-muted">
                      {rows.length} exercise{rows.length === 1 ? '' : 's'}
                      {lastTrained && ` · last trained ${shortDate(lastTrained)}`}
                      {helpers.length > 0 && ` · also worked by ${helpers.map(h => h.name).join(', ')}`}
                    </span>
                    </div>
                  </td>
                </tr>
                {rows.map(ex => (
                  <ExerciseRow
                    key={ex.id} ex={ex} s={byName[ex.name.toLowerCase()]} filter={filter}
                    onFilter={onFilter} onUpdate={onUpdate} onRename={onRename} onRemove={onRemove}
                  />
                ))}
              </tbody>
            );
          })}
          {untracked.length > 0 && (
            <tbody>
              <tr className="exgoal-group"><td colSpan={COLS}><div className="exgoal-group-inner"><span className="exgoal-group-name">Untracked</span><span className="exgoal-muted">in workout history but not in the list</span></div></td></tr>
              {untracked.map(s => (
                <tr key={s.name} className="exgoal-row--untracked">
                  <td>{s.name}</td>
                  <td colSpan={COLS - 2} className="exgoal-muted">{s.sessions} session{s.sessions === 1 ? '' : 's'}, last {shortDate(s.last)}</td>
                  <td><button className="workout-btn" onClick={() => onAdd({ name: s.name })}>+ Track</button></td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
      <form className="exgoal-add" onSubmit={add}>
        <span className="prize-add-plus">+</span>
        <input className="rule-input" placeholder="New exercise" value={newName} onChange={e => setNewName(e.target.value)} />
        <select className="rule-select" value={newKind} onChange={e => setNewKind(e.target.value)}>
          {Object.entries(EXERCISE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="rule-select" value={newGroup} onChange={e => setNewGroup(e.target.value)} title="Primary muscle group">
          <option value="">Muscle (auto)</option>
          {MUSCLE_GROUPS.map(g => <option key={g}>{g}</option>)}
        </select>
        <button type="submit" className="meter-earn-btn">Add exercise</button>
      </form>
    </div>
  );
}

function ExerciseRow({ ex, s, filter, onFilter, onUpdate, onRename, onRemove }) {
  const key = ex.name.toLowerCase();
  const last = s?.history[s.history.length - 1];
  const goalOn = hasGoal(ex.kind, ex.goal);
  // Goals are tracked for the current week only.
  const week = weekGoalProgress(ex.kind, ex.goal, s?.history, weekStart());
  const secondary = ex.secondary ?? [];

  const setGroup = (group) => onUpdate(ex.id, { group, secondary: secondary.filter(m => m !== group) });
  const toggleSecondary = (m) => onUpdate(ex.id, {
    secondary: secondary.includes(m) ? secondary.filter(x => x !== m) : MUSCLE_GROUPS.filter(g => g === m || secondary.includes(g)),
  });

  return (
    <tr className={filter === key ? 'exgoal-row--active' : ''}>
      <td>
        <NameCell name={ex.name} onRename={(n) => onRename(ex.id, n)} />
        <MuscleEditor group={ex.group} secondary={secondary} onGroup={setGroup} onToggle={toggleSecondary} />
      </td>
      <td>
        <select className="rule-select" value={ex.kind} onChange={e => onUpdate(ex.id, { kind: e.target.value })}>
          {Object.entries(EXERCISE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </td>
      <td className="nowrap">
        <span className="exgoal-fields">
          {GOAL_FIELDS[ex.kind].map(([field, unit]) => (
            <label key={field} className="exgoal-field">
              <input
                type="number" min="0" className="rule-input" value={ex.goal?.[field] ?? ''} placeholder="–"
                onChange={e => onUpdate(ex.id, { goal: { ...ex.goal, [field]: e.target.value === '' ? null : Number(e.target.value) } })}
              />
              <span>{unit}</span>
            </label>
          ))}
        </span>
      </td>
      <td className="nowrap">
        {last ? <>{shortDate(last.date)} <span className="exercise-last-raw">{s.lastRaw}{s.lastVolume > 0 && ` · ${fmt(s.lastVolume)} lb·reps`}</span></> : <span className="exgoal-muted">never</span>}
      </td>
      <td className="nowrap">
        {!goalOn ? <span className="exgoal-muted">no goal</span> : week.sessions === 0 ? <span className="exgoal-muted">not yet this week</span> : (
          <span className="exgoal-progress" title={`${goalLabel(ex.kind, ex.goal)} · best of ${week.sessions} session${week.sessions === 1 ? '' : 's'} this week`}>
            <span className="exgoal-bar"><i style={{ width: `${Math.min(1, week.best / ex.goal.sets) * 100}%` }} className={week.met ? 'met' : ''} /></span>
            <span className={week.met ? 'exgoal-met' : ''}>{week.met ? `✓ Met ${shortDate(week.metOn)}` : `${week.best}/${ex.goal.sets} sets`}</span>
          </span>
        )}
      </td>
      <td className="nowrap">{s ? (s.topWeight ? `${s.topWeight} lb` : s.bestHold ? `${s.bestHold}s` : 'BW') : '—'}</td>
      <td>{s?.sessions ?? 0}</td>
      <td className="nowrap exgoal-actions">
        {s && (
          <button className="workout-btn" title="Show only workouts with this exercise"
            onClick={() => onFilter(f => (f === key ? null : key))}>{filter === key ? 'Unfilter' : 'Filter'}</button>
        )}
        <button className="workout-btn workout-btn--danger" title="Remove from list (workout history is kept)"
          onClick={() => confirm(`Remove "${ex.name}" from the exercise list? Logged workouts are kept.`) && onRemove(ex.id)}>×</button>
      </td>
    </tr>
  );
}

// Primary group select + secondary muscle tags. Click "+ muscle" to edit tags.
function MuscleEditor({ group, secondary, onGroup, onToggle }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="muscle-editor">
      <select className="muscle-primary" value={group} onChange={e => onGroup(e.target.value)} title="Primary muscle group (moves the row)">
        {MUSCLE_GROUPS.map(g => <option key={g}>{g}</option>)}
      </select>
      {secondary.map(m => <span key={m} className="muscle-tag">{m}</span>)}
      <button className="muscle-edit-btn" onClick={() => setOpen(o => !o)} title="Edit secondary muscles">
        {open ? 'done' : secondary.length ? 'edit' : '+ muscle'}
      </button>
      {open && (
        <div className="muscle-picker">
          {MUSCLE_GROUPS.filter(g => g !== group && g !== 'Other').map(g => (
            <label key={g} className={'muscle-option' + (secondary.includes(g) ? ' muscle-option--on' : '')}>
              <input type="checkbox" checked={secondary.includes(g)} onChange={() => onToggle(g)} />{g}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

// Rename commits on blur / Enter (renaming also rewrites workout history, so not per keystroke).
function NameCell({ name, onRename }) {
  const [value, setValue] = useState(name);
  useEffect(() => setValue(name), [name]);
  const commit = () => {
    const v = value.trim();
    if (!v || v === name) { setValue(name); return; }
    if (!onRename(v)) setValue(name); // rejected (duplicate)
  };
  return (
    <input
      className="rule-input exgoal-name" value={value} onChange={e => setValue(e.target.value)}
      onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setValue(name); e.currentTarget.blur(); } }}
      title="Rename (also renames it in past workouts)"
    />
  );
}
