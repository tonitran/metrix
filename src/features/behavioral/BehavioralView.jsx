import { useEffect, useState } from 'react';
import { renderMarkdown } from '../../lib/markdown';
import {
  PREP_STATUSES, nextSort, filterQuestions, visibleOrder, nextId,
  duplicateQuestion, togglePin as togglePinIn, moveQuestion as moveIn, sameGroup, neighborInGroup,
} from './behavioral';

export { PREP_STATUSES };

const STATUS_STYLE = {
  'Not Started': { bg: '#f8fafc', text: '#64748b', border: '#e2e8f0' },
  'Drafted':     { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  'Ready':       { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
};

const DEEP_DIVE_PLACEHOLDER =
  '## Story title\n- **Situation:** \n- **Task:** \n- **Action:** \n- **Result:** ';

function DeepDiveCell({ value, onChange }) {
  const [mode, setMode] = useState('preview'); // 'edit' | 'preview'

  return (
    <div className="deepdive">
      <div className="pipeline-notes-tabs deepdive-tabs">
        <button type="button" className={`pipeline-notes-tab ${mode === 'edit' ? 'active' : ''}`} onClick={() => setMode('edit')}>Edit</button>
        <button type="button" className={`pipeline-notes-tab ${mode === 'preview' ? 'active' : ''}`} onClick={() => setMode('preview')}>Preview</button>
      </div>
      {mode === 'edit' ? (
        <div className="deepdive-edit">
          <div className="deepdive-pane">
            <div className="pipeline-notes-live-label">Markdown input</div>
            <textarea
              autoFocus
              value={value}
              placeholder={DEEP_DIVE_PLACEHOLDER}
              rows={Math.max(6, Math.min(20, value.split('\n').length + 1))}
              onChange={e => onChange(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') setMode('preview'); }}
            />
          </div>
          <div className="deepdive-pane">
            <div className="pipeline-notes-live-label">Live preview</div>
            <div className="markdown-preview deepdive-preview" dangerouslySetInnerHTML={{ __html: renderMarkdown(value, 'Start typing to see a preview…') }} />
          </div>
        </div>
      ) : (
        <div
          className="markdown-preview deepdive-preview deepdive-preview--clickable"
          title="Click to edit"
          onClick={() => setMode('edit')}
          dangerouslySetInnerHTML={{ __html: renderMarkdown(value, 'No deep dive yet — click to write your story ✍️') }}
        />
      )}
    </div>
  );
}

// Question text: click to edit; Enter/blur saves, Escape cancels.
function QuestionCell({ value, editing, onEdit, onSave, onCancel }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (editing) setDraft(value); }, [editing, value]);
  if (!editing) {
    return <span className="behavioral-question-text" title="Click to edit" onClick={onEdit}>{value}</span>;
  }
  const commit = () => (draft.trim() ? onSave(draft.trim()) : onCancel());
  return (
    <textarea
      className="behavioral-question-input" autoFocus value={draft} rows={2}
      onFocus={e => e.target.select()}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(); }
        if (e.key === 'Escape') onCancel();
      }}
    />
  );
}

export default function BehavioralView() {
  const [questions, setQuestions] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [newQ, setNewQ] = useState({ category: '', question: '' });
  const [editingId, setEditingId] = useState(null); // question whose text is being edited
  const [sort, setSort] = useState({ key: null, dir: 1 }); // key null = original order
  const [drag, setDrag] = useState({ armedId: null, id: null, overId: null, after: false }); // row drag-and-drop

  useEffect(() => {
    fetch('/api/behavioral')
      .then(r => r.json())
      .then(d => { setQuestions(Array.isArray(d) ? d : []); setLoaded(true); })
      .catch(e => { console.error('[behavioral load]', e); setQuestions([]); });
  }, []);

  // Disarm row dragging whenever the mouse is released without a drag having started.
  useEffect(() => {
    const disarm = () => setDrag(d => (d.id || !d.armedId ? d : { ...d, armedId: null }));
    document.addEventListener('mouseup', disarm);
    return () => document.removeEventListener('mouseup', disarm);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      fetch('/api/behavioral', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(questions),
      }).catch(e => console.error('[behavioral save]', e));
    }, 500);
    return () => clearTimeout(t);
  }, [questions, loaded]);

  if (!questions) return <div className="practice-loading">Loading behavioral prep…</div>;

  const update = (id, patch) =>
    setQuestions(prev => prev.map(q => (q.id === id ? { ...q, ...patch } : q)));

  const remove = (id) => {
    if (confirm('Delete this question?')) setQuestions(prev => prev.filter(q => q.id !== id));
  };

  // Insert a copy (same category, question, status, deep dive) right below the original,
  // and open its question text for editing so it can be reworded.
  const duplicate = (id) => {
    const { list, newId } = duplicateQuestion(questions, id);
    setQuestions(list);
    setEditingId(newId);
  };

  const addQuestion = (ev) => {
    ev.preventDefault();
    if (!newQ.question.trim()) return;
    setQuestions(prev => [...prev, {
      id: nextId(prev),
      category: newQ.category.trim() || 'Other',
      question: newQ.question.trim(),
      status: 'Not Started',
      deepDive: '',
    }]);
    setNewQ(n => ({ ...n, question: '' }));
  };

  const categories = [...new Set(questions.map(q => q.category))];
  const counts = Object.fromEntries(PREP_STATUSES.map(s => [s, questions.filter(q => q.status === s).length]));

  // Pinned questions float to the top, then everything else. Both groups follow the sort,
  // or the saved (manually reordered) order when no column sort is active.
  const visible = visibleOrder(filterQuestions(questions, { status: statusFilter, search }), sort);
  const canReorder = !sort.key;
  const pinnedCount = questions.filter(q => q.pinnedAt).length;

  const cycleSort = (key) => setSort(s => nextSort(s, key));
  // Pinning moves the question to the very top of the saved order (so it lands first among pinned).
  const togglePin = (q) => setQuestions(prev => togglePinIn(prev, q.id));
  const moveQuestion = (id, targetId, after) => setQuestions(prev => moveIn(prev, id, targetId, after));

  // Keyboard reorder on the handle: ↑/↓ swaps with the neighbouring visible row in the same group.
  const nudge = (q, dir) => {
    const neighbor = neighborInGroup(visible, q.id, dir);
    if (neighbor) moveQuestion(q.id, neighbor.id, dir > 0);
  };

  const rowDragProps = (q) => ({
    draggable: canReorder && drag.armedId === q.id,
    onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; setDrag(d => ({ ...d, id: q.id })); },
    onDragOver: (e) => {
      const dragged = questions.find(x => x.id === drag.id);
      if (!drag.id || !sameGroup(dragged, q)) return;
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      if (drag.overId !== q.id || drag.after !== after) setDrag(d => ({ ...d, overId: q.id, after }));
    },
    onDrop: (e) => { e.preventDefault(); if (drag.id && drag.overId) moveQuestion(drag.id, drag.overId, drag.after); },
    onDragEnd: () => setDrag({ armedId: null, id: null, overId: null, after: false }),
  });
  const SortTh = ({ k, children }) => (
    <th className="sortable" onClick={() => cycleSort(k)} title="Sort (click again to reverse, third click resets)">
      {children}<span className="sort-arrow">{sort.key === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
    </th>
  );

  return (
    <div className="practice">
      <div className="practice-tiles">
        <div className="stat-item"><span className="stat-value">{questions.length}</span><span className="stat-label">Questions</span></div>
        <div className="stat-item"><span className="stat-value">{counts['Drafted']}</span><span className="stat-label">Drafted</span></div>
        <div className="stat-item stat-item--rate"><span className="stat-value">{counts['Ready']}</span><span className="stat-label">Ready</span></div>
        <div className="stat-item"><span className="stat-value">{counts['Not Started']}</span><span className="stat-label">Not started</span></div>
        <div className="stat-item"><span className="stat-value">{pinnedCount}</span><span className="stat-label">Pinned</span></div>
      </div>

      <section className="practice-card">
        <div className="practice-card-header">
          <h2>Behavioral Questions</h2>
          <div className="view-toggle chart-sort" role="group" aria-label="Filter by prep status">
            {['All', ...PREP_STATUSES].map(s => (
              <button key={s} className={statusFilter === s ? 'active' : ''} onClick={() => setStatusFilter(s)}>{s}</button>
            ))}
          </div>
          <input className="practice-search" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        <div className="practice-table-wrap behavioral-table-wrap">
          <table className="practice-table behavioral-table">
            <thead>
              <tr><th /><SortTh k="category">Category</SortTh><SortTh k="question">Question</SortTh><SortTh k="status">Status</SortTh><th>Deep Dive</th><th /></tr>
            </thead>
            <tbody>
              {visible.map(q => {
                const st = STATUS_STYLE[q.status] ?? STATUS_STYLE['Not Started'];
                return (
                  <tr
                    key={q.id}
                    {...rowDragProps(q)}
                    className={[
                      q.pinnedAt && 'behavioral-row--pinned',
                      drag.id === q.id && 'behavioral-row--dragging',
                      drag.overId === q.id && drag.id !== q.id && (drag.after ? 'behavioral-row--drop-after' : 'behavioral-row--drop-before'),
                    ].filter(Boolean).join(' ')}
                  >
                    <td className="behavioral-handle-cell">
                      <span
                        className={'drag-handle' + (canReorder ? '' : ' drag-handle--off')}
                        tabIndex={canReorder ? 0 : -1}
                        role="button"
                        aria-label="Reorder (drag, or use arrow keys)"
                        title={canReorder ? 'Drag to reorder (or focus and press ↑/↓)' : 'Clear the column sort to reorder'}
                        onMouseDown={() => canReorder && setDrag(d => ({ ...d, armedId: q.id }))}
                        onKeyDown={e => {
                          if (!canReorder) return;
                          if (e.key === 'ArrowUp') { e.preventDefault(); nudge(q, -1); }
                          if (e.key === 'ArrowDown') { e.preventDefault(); nudge(q, 1); }
                        }}
                      >⋮⋮</span>
                      <button
                        className={'btn-pin' + (q.pinnedAt ? ' btn-pin--on' : '')}
                        onClick={() => togglePin(q)}
                        title={q.pinnedAt ? 'Unpin' : 'Pin to top for focus'}
                        aria-pressed={!!q.pinnedAt}
                      >📌</button>
                    </td>
                    <td className="nowrap"><span className="cat-pill">{q.category}</span></td>
                    <td className="behavioral-question">
                      <QuestionCell
                        value={q.question}
                        editing={editingId === q.id}
                        onEdit={() => setEditingId(q.id)}
                        onSave={text => { update(q.id, { question: text }); setEditingId(null); }}
                        onCancel={() => setEditingId(null)}
                      />
                    </td>
                    <td>
                      <select
                        className="behavioral-status"
                        value={q.status}
                        onChange={e => update(q.id, { status: e.target.value })}
                        style={{ background: st.bg, color: st.text, borderColor: st.border }}
                      >
                        {PREP_STATUSES.map(s => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="behavioral-deepdive">
                      <DeepDiveCell
                        value={q.deepDive}
                        onChange={text => update(q.id, {
                          deepDive: text,
                          ...(q.status === 'Not Started' && text.trim() ? { status: 'Drafted' } : {}),
                        })}
                      />
                    </td>
                    <td>
                      <div className="behavioral-actions">
                        <button className="btn-duplicate-sm" onClick={() => duplicate(q.id)} title="Duplicate">⧉</button>
                        <button className="btn-delete-sm" onClick={() => remove(q.id)} title="Delete">✕</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 && <p className="practice-note">No questions match.</p>}
        </div>

        <form className="behavioral-add" onSubmit={addQuestion}>
          <input
            list="behavioral-categories"
            placeholder="Category"
            value={newQ.category}
            onChange={e => setNewQ(n => ({ ...n, category: e.target.value }))}
          />
          <datalist id="behavioral-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
          <input
            className="behavioral-add-question"
            placeholder="Add your own question…"
            value={newQ.question}
            onChange={e => setNewQ(n => ({ ...n, question: e.target.value }))}
          />
          <button type="submit" className="btn-add">+ Add</button>
        </form>
      </section>
    </div>
  );
}
