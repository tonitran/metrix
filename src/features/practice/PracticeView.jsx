import { useEffect, useMemo, useState } from 'react';
import { toLocalISODate, notifyDataSaved } from '../../lib/utils';
import TimelineChart from '../../components/TimelineChart';
import EditableCell from '../../components/EditableCell';
import { CORE_TOPICS, PRACTICE_TYPES, RATINGS, needsRevisit, parseCategories, EDITABLE_FIELDS, fieldText, applyPracticeEdit } from './practice';

const DAY_MS = 86400000;
const RECENT_DAYS = 90;   // "recent" practice window
const THIN_THRESHOLD = 3; // fewer total problems than this = thin coverage

const daysAgo = (iso) => Math.floor((Date.now() - new Date(iso + 'T00:00:00')) / DAY_MS);

const GAP_STYLE = {
  'Never':  { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
  'Stale':  { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  'Thin':   { bg: '#fefce8', text: '#a16207', border: '#fef08a' },
  'OK':     { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
};

const EMPTY_FORM = {
  type: 'LeetCode', date: '', problem: '', description: '', categories: '',
  points: '', rating: '', usedSolution: '', comments: '',
};

export default function PracticeView() {
  const [entries, setEntries] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState(null);
  const [tooltip, setTooltip] = useState(null);
  const [chartSort, setChartSort] = useState('count'); // 'count' | 'name'
  const [editing, setEditing] = useState(null); // { id, field } of the cell being edited

  useEffect(() => {
    fetch('/api/practice')
      .then(r => r.json())
      .then(d => { setEntries(Array.isArray(d) ? d : []); setLoaded(true); })
      .catch(e => { console.error('[practice load]', e); setEntries([]); });
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      fetch('/api/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entries),
      }).then(notifyDataSaved).catch(e => console.error('[practice save]', e));
    }, 500);
    return () => clearTimeout(t);
  }, [entries, loaded]);

  const stats = useMemo(() => {
    if (!entries) return null;
    const byTopic = {};
    for (const t of CORE_TOPICS) byTopic[t] = { topic: t, recent: 0, earlier: 0, points: 0, last: null, revisit: 0 };
    let uncategorized = 0;
    for (const e of entries) {
      if (e.categories.length === 0) uncategorized++;
      for (const c of e.categories) {
        if (!byTopic[c]) byTopic[c] = { topic: c, recent: 0, earlier: 0, points: 0, last: null, revisit: 0, extra: true };
        const s = byTopic[c];
        if (daysAgo(e.date) <= RECENT_DAYS) s.recent++; else s.earlier++;
        s.points += e.points ?? 0;
        if (!s.last || e.date > s.last) s.last = e.date;
        if (needsRevisit(e)) s.revisit++;
      }
    }
    const topics = Object.values(byTopic).map(s => {
      const total = s.recent + s.earlier;
      const gap = total === 0 ? 'Never'
        : s.recent === 0 ? 'Stale'
        : total < THIN_THRESHOLD ? 'Thin'
        : 'OK';
      return { ...s, total, gap };
    }).sort((a, b) => b.total - a.total || a.topic.localeCompare(b.topic));

    const last30 = entries.filter(e => daysAgo(e.date) <= 30).length;
    const covered = topics.filter(t => !t.extra && t.total > 0).length;
    const points = entries.reduce((sum, e) => sum + (e.points ?? 0), 0);
    return { topics, uncategorized, last30, covered, points };
  }, [entries]);

  if (!entries) {
    return <div className="practice-loading">Loading practice log…</div>;
  }

  const { topics, uncategorized, last30, covered, points } = stats;
  const maxTotal = Math.max(1, ...topics.map(t => t.total));
  const chartTopics = chartSort === 'name'
    ? [...topics].sort((a, b) => a.topic.localeCompare(b.topic))
    : topics;
  const gaps = topics.filter(t => !t.extra && t.gap !== 'OK')
    .sort((a, b) => ['Never', 'Stale', 'Thin'].indexOf(a.gap) - ['Never', 'Stale', 'Thin'].indexOf(b.gap));

  const q = search.trim().toLowerCase();
  const rows = entries
    .filter(e => !topicFilter || e.categories.includes(topicFilter))
    .filter(e => !q || [e.problem, e.description, e.comments, e.type, e.categories.join(' ')]
      .join(' ').toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  const openForm = () => { setForm({ ...EMPTY_FORM, date: toLocalISODate() }); setShowForm(true); };

  const saveEntry = (ev) => {
    ev.preventDefault();
    const entry = {
      id: Math.max(0, ...entries.map(e => e.id)) + 1,
      type: form.type,
      date: form.date || toLocalISODate(),
      problem: form.problem.trim(),
      description: form.description.trim(),
      categories: parseCategories(form.categories),
      points: form.points === '' ? null : Number(form.points),
      rating: form.rating,
      usedSolution: form.usedSolution,
      comments: form.comments.trim(),
    };
    setEntries(prev => [...prev, entry]);
    setShowForm(false);
  };

  const saveCell = (id, field, raw) => {
    setEntries(prev => prev.map(e => (e.id === id ? applyPracticeEdit(e, field, raw) : e)));
    setEditing(null);
  };

  // Props for one editable cell of row `e`.
  const cell = (e, field) => ({
    spec: EDITABLE_FIELDS[field],
    text: fieldText(e, field),
    inputProps: field === 'categories' ? { list: 'topic-options', placeholder: 'Arrays / Greedy' } : undefined,
    editing: editing?.id === e.id && editing.field === field,
    onEdit: () => setEditing({ id: e.id, field }),
    onSave: (raw) => saveCell(e.id, field, raw),
    onCancel: () => setEditing(null),
  });

  const deleteEntry = (id) => {
    if (confirm('Delete this practice entry?')) setEntries(prev => prev.filter(e => e.id !== id));
  };

  const set = (k) => (ev) => setForm(f => ({ ...f, [k]: ev.target.value }));

  return (
    <div className="practice">
      {/* ── Summary tiles ── */}
      <div className="practice-tiles">
        <div className="stat-item"><span className="stat-value">{entries.length}</span><span className="stat-label">Problems</span></div>
        <div className="stat-item stat-item--rate"><span className="stat-value">{last30}</span><span className="stat-label">Last 30 days</span></div>
        <div className="stat-item"><span className="stat-value">{points}</span><span className="stat-label">Points</span></div>
        <div className="stat-item"><span className="stat-value">{covered}/{CORE_TOPICS.length}</span><span className="stat-label">Topics covered</span></div>
        <button className="btn-add practice-add" onClick={openForm}>+ Log Practice</button>
      </div>

      <TimelineChart
        className="timeline-section--card"
        items={entries}
        getLabel={(e) => e.description || (e.problem ? `#${e.problem}` : e.type)}
        title="Practice Points per Day"
        noun="problem"
        getValue={(e) => e.points ?? 0}
        valueUnit="pts"
        showWeeks
      />

      <div className="practice-grid">
        {/* ── Category chart ── */}
        <section className="practice-card">
          <div className="practice-card-header">
            <h2>Practice by Category</h2>
            <div className="view-toggle chart-sort" role="group" aria-label="Sort categories">
              <button className={chartSort === 'count' ? 'active' : ''} onClick={() => setChartSort('count')}>By count</button>
              <button className={chartSort === 'name' ? 'active' : ''} onClick={() => setChartSort('name')}>By name</button>
            </div>
            <div className="practice-legend">
              <span><i style={{ background: '#6366f1' }} />Last {RECENT_DAYS} days</span>
              <span><i style={{ background: '#c7d2fe' }} />Earlier</span>
            </div>
          </div>
          <div className="topic-chart" onMouseLeave={() => setTooltip(null)}>
            {chartTopics.map(t => (
              <div
                key={t.topic}
                className={`topic-row ${topicFilter === t.topic ? 'selected' : ''}`}
                onClick={() => setTopicFilter(f => f === t.topic ? null : t.topic)}
                onMouseEnter={() => setTooltip(t.topic)}
              >
                <span className="topic-name">{t.topic}</span>
                <div className="topic-track">
                  {t.recent > 0 && <div className="topic-bar topic-bar--recent" style={{ width: `${(t.recent / maxTotal) * 100}%` }} />}
                  {t.earlier > 0 && <div className="topic-bar topic-bar--earlier" style={{ width: `${(t.earlier / maxTotal) * 100}%` }} />}
                  <span className="topic-count">{t.total || '–'}</span>
                </div>
                <span className="gap-badge" style={{ background: GAP_STYLE[t.gap].bg, color: GAP_STYLE[t.gap].text, borderColor: GAP_STYLE[t.gap].border }}>
                  {t.gap}
                </span>
                {tooltip === t.topic && (
                  <div className="topic-tooltip">
                    <strong>{t.topic}</strong>
                    <div>{t.recent} recent · {t.earlier} earlier · {t.points} pts</div>
                    <div>{t.last ? `Last practiced ${t.last} (${daysAgo(t.last)}d ago)` : 'Never practiced'}</div>
                    {t.revisit > 0 && <div>{t.revisit} flagged to revisit</div>}
                  </div>
                )}
              </div>
            ))}
          </div>
          {uncategorized > 0 && (
            <p className="practice-note">{uncategorized} entries have no category and aren't counted. Click a bar to filter the log.</p>
          )}
        </section>

        {/* ── Gaps ── */}
        <section className="practice-card">
          <div className="practice-card-header"><h2>Gaps</h2></div>
          <p className="practice-note">
            <b>Never</b>: no practice · <b>Stale</b>: nothing in {RECENT_DAYS} days · <b>Thin</b>: under {THIN_THRESHOLD} problems
          </p>
          {gaps.length === 0 ? <p className="practice-note">No gaps — every core topic is covered 🎉</p> : (
            <ul className="gap-list">
              {gaps.map(t => (
                <li key={t.topic}>
                  <span className="gap-badge" style={{ background: GAP_STYLE[t.gap].bg, color: GAP_STYLE[t.gap].text, borderColor: GAP_STYLE[t.gap].border }}>{t.gap}</span>
                  <span className="gap-topic">{t.topic}</span>
                  <span className="gap-meta">{t.last ? `${t.total} done · last ${daysAgo(t.last)}d ago` : '—'}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="practice-card-header" style={{ marginTop: 16 }}><h2>To Revisit</h2></div>
          <ul className="revisit-list">
            {entries.filter(needsRevisit).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map(e => (
              <li key={e.id}>
                <span className="revisit-date">{e.date}</span>
                <span className="revisit-desc">{e.description || `#${e.problem}`}</span>
                <span className="revisit-comment">{e.comments || 'Used solution'}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Topic suggestions shared by the log form and the inline categories editor */}
      <datalist id="topic-options">{CORE_TOPICS.map(t => <option key={t} value={t} />)}</datalist>

      {/* ── Log ── */}
      <section className="practice-card">
        <div className="practice-card-header">
          <h2>Practice Log {topicFilter && <button className="topic-filter-chip" onClick={() => setTopicFilter(null)}>{topicFilter} ✕</button>}</h2>
          <input className="practice-search" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="practice-table-wrap">
          <table className="practice-table">
            <thead>
              <tr><th>#</th><th>Date</th><th>Type</th><th>LC #</th><th>Description</th><th>Categories</th><th>Pts</th><th>Rating</th><th>Solution?</th><th>Comments</th><th /></tr>
            </thead>
            <tbody>
              {rows.map(e => (
                <tr key={e.id}>
                  <td className="nowrap">{e.id}</td>
                  <EditableCell {...cell(e, 'date')} className="nowrap">{e.date}</EditableCell>
                  <EditableCell {...cell(e, 'type')} className="nowrap">{e.type}</EditableCell>
                  <EditableCell {...cell(e, 'problem')}>{e.problem}</EditableCell>
                  <EditableCell {...cell(e, 'description')}>{e.description}</EditableCell>
                  <EditableCell {...cell(e, 'categories')}>{e.categories.map(c => <span key={c} className="cat-pill">{c}</span>)}</EditableCell>
                  <EditableCell {...cell(e, 'points')}>{e.points ?? ''}</EditableCell>
                  <EditableCell {...cell(e, 'rating')}>{e.rating}</EditableCell>
                  <EditableCell {...cell(e, 'usedSolution')}>{e.usedSolution}</EditableCell>
                  <EditableCell {...cell(e, 'comments')} className="practice-comments">{e.comments}</EditableCell>
                  <td><button className="btn-delete-sm" onClick={() => deleteEntry(e.id)} title="Delete">✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Log Practice</h2>
              <button className="modal-close" onClick={() => setShowForm(false)}>✕</button>
            </div>
            <form className="modal-form" onSubmit={saveEntry}>
              <div className="form-row"><label>Type</label>
                <select value={form.type} onChange={set('type')}>{PRACTICE_TYPES.map(t => <option key={t}>{t}</option>)}</select>
              </div>
              <div className="form-row"><label>Date</label><input type="date" value={form.date} onChange={set('date')} /></div>
              <div className="form-row"><label>Problem #</label><input value={form.problem} onChange={set('problem')} placeholder="e.g. 146" /></div>
              <div className="form-row"><label>Description</label><input required value={form.description} onChange={set('description')} placeholder="LRU Cache" /></div>
              <div className="form-row"><label>Categories (separate with / or ,)</label>
                <input list="topic-options" value={form.categories} onChange={set('categories')} placeholder="Arrays / Greedy" />
              </div>
              <div className="form-row"><label>Points</label><input type="number" min="0" value={form.points} onChange={set('points')} /></div>
              <div className="form-row"><label>Self Rating</label>
                <select value={form.rating} onChange={set('rating')}><option value="">—</option>{RATINGS.map(r => <option key={r}>{r}</option>)}</select>
              </div>
              <div className="form-row"><label>Used Solution</label>
                <select value={form.usedSolution} onChange={set('usedSolution')}><option value="">—</option><option>Yes</option><option>No</option></select>
              </div>
              <div className="form-row"><label>Comments</label><textarea rows={3} value={form.comments} onChange={set('comments')} /></div>
              <div className="modal-footer">
                <button type="button" className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button type="submit" className="btn-save">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
