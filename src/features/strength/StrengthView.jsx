import { useEffect, useMemo, useState } from 'react';
import { toLocalISODate, notifyDataSaved } from '../../lib/utils';
import { weekStart } from '../rewards/rewards';
import ExerciseGoals from './ExerciseGoals';
import {
  parseWorkout, parseSets, workoutToText, formatSet, normalizeRaw,
  exerciseVolume, exerciseSeconds, exerciseSummary, catalogFromHistory, defaultMuscles, withMuscles,
} from './strength';

const DAY_MS = 86400000;
const daysAgo = (iso) => Math.floor((Date.now() - new Date(iso + 'T00:00:00')) / DAY_MS);
const fmt = (n) => n.toLocaleString('en-US');
const fmtDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

const PLACEHOLDER = `'Squat'       45x10  45x10
'Split Lunge' 25 x10 x10 x10    <- 25 lb, 3 sets of 10
'Rows'        45 x5  25 x20  25 x10 x10
'Plank'       55s 60s 30s
'Push-ups'    x15 x12           <- no weight = bodyweight`;

// Load + debounced autosave of a JSON array endpoint, once `ready`.
function useAutosave(url, data, ready) {
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(notifyDataSaved).catch(e => console.error(`[save ${url}]`, e));
    }, 500);
    return () => clearTimeout(t);
  }, [url, data, ready]);
}

export default function StrengthView() {
  const [workouts, setWorkouts] = useState(null);
  const [exercises, setExercises] = useState(null); // catalog: [{ id, name, kind, goal }]
  const [loaded, setLoaded] = useState(false);
  const [editor, setEditor] = useState(null); // null | { id?: number, date, text }
  const [exerciseFilter, setExerciseFilter] = useState(null);

  useEffect(() => {
    const get = (url) => fetch(url).then(r => r.json()).then(d => (Array.isArray(d) ? d : [])).catch(e => { console.error(`[load ${url}]`, e); return null; });
    Promise.all([get('/api/workouts'), get('/api/exercises')]).then(([w, ex]) => {
      setWorkouts(w ?? []);
      // First run: seed the catalog from exercises already in the workout history
      setExercises((ex?.length ? ex : catalogFromHistory(w ?? [])).map(withMuscles));
      if (w && ex) setLoaded(true); // never autosave over a file that failed to load
    });
  }, []);

  useAutosave('/api/workouts', workouts, loaded);
  useAutosave('/api/exercises', exercises, loaded);

  const summary = useMemo(() => (workouts ? exerciseSummary(workouts) : []), [workouts]);

  if (!workouts || !exercises) return <div className="practice-loading">Loading workouts…</div>;

  const thisWeek = weekStart();
  const thisWeekCount = workouts.filter(w => w.date >= thisWeek).length;
  const last30 = workouts.filter(w => daysAgo(w.date) <= 30).length;
  const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const lastDate = sorted[0]?.date;
  const shown = exerciseFilter
    ? sorted.filter(w => w.exercises.some(e => e.name.toLowerCase() === exerciseFilter))
    : sorted;
  const knownNames = new Set(exercises.map(e => e.name.toLowerCase()));

  const openNew = () => setEditor({ date: toLocalISODate(), text: '' });
  // Editor text omits the 'Date' line; the date input covers it.
  const openEdit = (w) => setEditor({ id: w.id, date: w.date, text: workoutToText(w).split('\n').slice(1).join('\n') });

  const saveWorkout = (date, parsed) => {
    const clean = parsed.map(({ name, raw }) => ({ name, raw: normalizeRaw(raw) })); // store one token per set
    const nextWorkouts = editor.id
      ? workouts.map(w => (w.id === editor.id ? { ...w, date, exercises: clean } : w))
      : [...workouts, { id: Date.now(), date, exercises: clean }];
    setWorkouts(nextWorkouts);
    // New exercise names get added to the catalog automatically
    const added = catalogFromHistory(nextWorkouts, exercises);
    if (added.length) setExercises(prev => [...prev, ...added]);
    setEditor(null);
  };

  const deleteWorkout = (w) => {
    if (confirm(`Delete the workout from ${fmtDate(w.date)}?`)) setWorkouts(prev => prev.filter(x => x.id !== w.id));
  };

  // ── Catalog actions ──
  const updateExercise = (id, patch) => setExercises(prev => prev.map(e => {
    if (e.id !== id) return e;
    const next = { ...e, ...patch };
    if (patch.kind && patch.kind !== e.kind) next.goal = null; // goal fields differ per kind
    return next;
  }));

  // Renames the catalog entry and every past use of the old name. Returns false if rejected.
  const renameExercise = (id, newName) => {
    const ex = exercises.find(e => e.id === id);
    const oldKey = ex.name.toLowerCase();
    const newKey = newName.toLowerCase();
    if (newKey !== oldKey && knownNames.has(newKey)) { alert(`"${newName}" already exists.`); return false; }
    setExercises(prev => prev.map(e => (e.id === id ? { ...e, name: newName } : e)));
    setWorkouts(prev => prev.map(w => ({
      ...w, exercises: w.exercises.map(e => (e.name.toLowerCase() === oldKey ? { ...e, name: newName } : e)),
    })));
    if (exerciseFilter === oldKey) setExerciseFilter(newKey);
    return true;
  };

  const addExercise = ({ name, kind, group }) => {
    // Tracking a name from history keeps its logged spelling and inferred kind
    const fromHistory = catalogFromHistory(workouts, exercises).find(c => c.name.toLowerCase() === name.toLowerCase());
    setExercises(prev => [...prev, fromHistory ?? { id: `ex${Date.now()}`, name, kind: kind ?? 'weighted', goal: null, ...defaultMuscles(name), ...(group ? { group } : {}) }]);
  };

  return (
    <div className="practice strength">
      <div className="practice-tiles">
        <div className="stat-item"><span className="stat-value">{workouts.length}</span><span className="stat-label">Workouts</span></div>
        <div className="stat-item stat-item--rate"><span className="stat-value">{last30}</span><span className="stat-label">Last 30 days</span></div>
        <div className="stat-item"><span className="stat-value">{thisWeekCount}</span><span className="stat-label">This week</span></div>
        <div className="stat-item"><span className="stat-value">{lastDate ? `${daysAgo(lastDate)}d` : '—'}</span><span className="stat-label">Since last workout</span></div>
        <button className="btn-add practice-add" onClick={openNew}>+ Log Workout</button>
      </div>

      <ExerciseGoals
        exercises={exercises}
        summary={summary}
        filter={exerciseFilter}
        onFilter={setExerciseFilter}
        onUpdate={updateExercise}
        onRename={renameExercise}
        onAdd={addExercise}
        onRemove={(id) => setExercises(prev => prev.filter(e => e.id !== id))}
      />

      <div className="practice-card">
        <div className="practice-card-header">
          <h2>
            Workouts
            {exerciseFilter && (
              <button className="topic-filter-chip" onClick={() => setExerciseFilter(null)}>
                {summary.find(s => s.name.toLowerCase() === exerciseFilter)?.name} ✕
              </button>
            )}
          </h2>
        </div>
        {!shown.length && <p className="practice-note">No workouts yet — log one to get started.</p>}
        <div className="workout-list">
          {shown.map(w => <WorkoutCard key={w.id} workout={w} highlight={exerciseFilter} onEdit={() => openEdit(w)} onDelete={() => deleteWorkout(w)} />)}
        </div>
      </div>

      {editor && <WorkoutEditor editor={editor} knownNames={knownNames} onClose={() => setEditor(null)} onSave={saveWorkout} />}
    </div>
  );
}

function SetChips({ sets }) {
  return (
    <span className="set-chips">
      {sets.map((x, i) => (
        <span key={i} className={'set-chip' + (x.seconds != null ? ' set-chip--timed' : '')}>{formatSet(x)}</span>
      ))}
    </span>
  );
}

function WorkoutCard({ workout: w, highlight, onEdit, onDelete }) {
  return (
    <div className="workout-card">
      <div className="workout-card-head">
        <span className="workout-date">{fmtDate(w.date)}</span>
        <button className="workout-btn" onClick={onEdit}>Edit</button>
        <button className="workout-btn workout-btn--danger" onClick={onDelete}>Delete</button>
      </div>
      <ul className="workout-exercises">
        {w.exercises.map((e, i) => {
          const { sets } = parseSets(e.raw);
          const vol = exerciseVolume(sets);
          const secs = exerciseSeconds(sets);
          return (
            <li key={i} className={highlight === e.name.toLowerCase() ? 'workout-ex--hl' : ''}>
              <span className="workout-ex-name">{e.name}</span>
              <SetChips sets={sets} />
              <span className="workout-ex-vol">{vol ? fmt(vol) : secs ? `${secs}s` : ''}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function WorkoutEditor({ editor, knownNames, onClose, onSave }) {
  const [date, setDate] = useState(editor.date);
  const [text, setText] = useState(editor.text);
  const parsed = parseWorkout(text);
  const effectiveDate = parsed.date ?? date; // a 'Date' line in the text wins
  const canSave = parsed.exercises.length > 0 && parsed.exercises.every(e => e.sets.length > 0);

  const submit = (ev) => {
    ev.preventDefault();
    if (canSave) onSave(effectiveDate, parsed.exercises);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--wide" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editor.id ? 'Edit Workout' : 'Log Workout'}</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <form className="modal-form" onSubmit={submit}>
          <div className="form-row">
            <label>Date {parsed.date && <span className="workout-hint">(from the 'Date' line)</span>}</label>
            <input type="date" value={effectiveDate} disabled={!!parsed.date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="form-row">
            <label>Exercises</label>
            <span className="workout-hint">One per line: <code>Name  weight xReps xReps …</code> · <code>55s</code> for timed holds · reps with no weight = bodyweight · a <code>'Date' 11/20</code> line sets the date</span>
            <textarea className="workout-textarea" rows={10} value={text} placeholder={PLACEHOLDER}
              onChange={e => setText(e.target.value)} spellCheck={false} autoFocus />
          </div>

          {parsed.exercises.length > 0 && (
            <div className="workout-preview">
              <div className="workout-preview-head">Preview</div>
              <ul className="workout-exercises">
                {parsed.exercises.map((e, i) => (
                  <li key={i}>
                    <span className="workout-ex-name">
                      {e.name}
                      {!knownNames.has(e.name.toLowerCase()) && <span className="rule-badge workout-new" title="Will be added to Exercises & Goals">New</span>}
                    </span>
                    {e.sets.length ? <SetChips sets={e.sets} /> : <span className="workout-warn">No sets found</span>}
                    <span className="workout-ex-vol">{exerciseVolume(e.sets) ? fmt(exerciseVolume(e.sets)) : exerciseSeconds(e.sets) ? `${exerciseSeconds(e.sets)}s` : ''}</span>
                    {e.warnings.length > 0 && <span className="workout-warn workout-warn--line">{e.warnings.join(' · ')}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-save" disabled={!canSave}>Save</button>
          </div>
        </form>
      </div>
    </div>
  );
}
