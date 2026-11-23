import { useEffect, useMemo, useRef, useState } from 'react';
import { renderMarkdown } from '../../lib/markdown';
import {
  SD_TOPICS, SD_LEVELS, SD_STATUSES, categoriesOf, statusOf, filterSD, sdCounts, setProgress,
} from './systemDesignBank';

const STATUS_STYLE = {
  New:       { bg: '#f8fafc', text: '#64748b', border: '#e2e8f0' },
  Shaky:     { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  Confident: { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
};

function QuestionCard({ q, entry, open, highlighted, onToggle, onChange, cardRef }) {
  const [showNotes, setShowNotes] = useState(Boolean(entry?.notes));
  const status = entry?.status ?? 'New';
  return (
    <article ref={cardRef} className={'sd-card' + (highlighted ? ' sd-card--highlight' : '')}>
      <div className="sd-card-head">
        <div className="sd-card-tags">
          <span className="cat-pill">{q.category}</span>
          <span className={`sd-level sd-level--${q.level.toLowerCase()}`}>{q.level}</span>
        </div>
        <div className="sd-status" role="group" aria-label="Confidence">
          {SD_STATUSES.map(s => {
            const st = STATUS_STYLE[s];
            const on = status === s;
            return (
              <button
                key={s} type="button"
                className={'sd-status-btn' + (on ? ' sd-status-btn--on' : '')}
                style={on ? { background: st.bg, color: st.text, borderColor: st.border } : undefined}
                onClick={() => onChange({ status: s })}
              >{s}</button>
            );
          })}
        </div>
      </div>
      <h3 className="sd-question" onClick={onToggle}>{q.q}</h3>
      <div className="sd-card-actions">
        <button type="button" className="sd-link" onClick={onToggle}>{open ? 'Hide answer ▲' : 'Show answer ▼'}</button>
        <button type="button" className="sd-link" onClick={() => setShowNotes(v => !v)}>
          {showNotes ? 'Hide my notes' : entry?.notes ? 'My notes ✎' : '+ My notes'}
        </button>
      </div>
      {open && (
        <div className="sd-answer">
          <div className="markdown-preview" dangerouslySetInnerHTML={{ __html: renderMarkdown(q.answer) }} />
          {q.followUps?.length > 0 && (
            <div className="sd-followups">
              <span className="sd-followups-label">Likely follow-ups</span>
              <ul>{q.followUps.map(f => <li key={f}>{f}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      {showNotes && (
        <textarea
          className="sd-notes" rows={3} placeholder="Your own answer, gaps, links…"
          value={entry?.notes ?? ''} onChange={e => onChange({ notes: e.target.value })}
        />
      )}
    </article>
  );
}

export default function SystemDesignView() {
  const [progress, setProgressState] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [topicId, setTopicId] = useState(SD_TOPICS[0].id);
  const [category, setCategory] = useState('All');
  const [level, setLevel] = useState('All');
  const [status, setStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [openIds, setOpenIds] = useState(() => new Set());
  const [showCheat, setShowCheat] = useState(false);
  const [highlightId, setHighlightId] = useState(null);
  const cardRefs = useRef({});

  useEffect(() => {
    fetch('/api/system-design')
      .then(r => r.json())
      .then(d => setProgressState(d && typeof d === 'object' && !Array.isArray(d) ? d : {}))
      .catch(() => setProgressState({}))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded || progress === null) return;
    const t = setTimeout(() => {
      fetch('/api/system-design', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(progress),
      }).catch(e => console.error('[system-design save]', e));
    }, 500);
    return () => clearTimeout(t);
  }, [progress, loaded]);

  const topic = SD_TOPICS.find(t => t.id === topicId) ?? SD_TOPICS[0];
  const categories = useMemo(() => categoriesOf(topic), [topic]);
  const visible = useMemo(
    () => filterSD(topic.questions, progress, { category, level, status, search }),
    [topic, progress, category, level, status, search],
  );
  const counts = useMemo(() => sdCounts(topic.questions, progress), [topic, progress]);

  if (!progress) return <div className="practice-loading">Loading system design…</div>;

  const total = topic.questions.length;
  const pct = total ? Math.round((counts.Confident / total) * 100) : 0;
  const update = (id, patch) => setProgressState(p => setProgress(p, id, patch));
  const toggle = (id) => setOpenIds(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOpen = visible.length > 0 && visible.every(q => openIds.has(q.id));
  const setAll = (open) => setOpenIds(open ? new Set(visible.map(q => q.id)) : new Set());

  // Quiz me: pick a random visible question you're not yet confident on, collapse its answer, scroll to it.
  const quizMe = () => {
    const pool = visible.filter(q => statusOf(progress, q.id) !== 'Confident');
    const pick = (pool.length ? pool : visible)[Math.floor(Math.random() * (pool.length || visible.length))];
    if (!pick) return;
    setOpenIds(s => { const n = new Set(s); n.delete(pick.id); return n; });
    setHighlightId(pick.id);
    cardRefs.current[pick.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="practice">
      <div className="practice-tiles">
        <div className="stat-item"><span className="stat-value">{total}</span><span className="stat-label">Questions</span></div>
        <div className="stat-item"><span className="stat-value">{counts.New}</span><span className="stat-label">New</span></div>
        <div className="stat-item"><span className="stat-value">{counts.Shaky}</span><span className="stat-label">Shaky</span></div>
        <div className="stat-item stat-item--rate"><span className="stat-value">{counts.Confident}</span><span className="stat-label">Confident</span></div>
        <div className="stat-item stat-item--rate"><span className="stat-value">{pct}%</span><span className="stat-label">Mastered</span></div>
      </div>

      {SD_TOPICS.length > 1 && (
        <div className="view-toggle sd-topics" role="group" aria-label="Topic">
          {SD_TOPICS.map(t => (
            <button key={t.id} className={t.id === topicId ? 'active' : ''} onClick={() => { setTopicId(t.id); setCategory('All'); }}>{t.title}</button>
          ))}
        </div>
      )}

      <section className="practice-card">
        <div className="practice-card-header">
          <h2>{topic.title}</h2>
          <button type="button" className="sd-link" onClick={() => setShowCheat(v => !v)}>
            {showCheat ? 'Hide cheat sheet ▲' : 'Cheat sheet ▼'}
          </button>
        </div>
        <p className="sd-blurb">{topic.blurb}</p>
        <div className="sd-progress" title={`${counts.Confident} confident · ${counts.Shaky} shaky · ${counts.New} new`}>
          <span style={{ width: `${(counts.Confident / total) * 100}%` }} className="sd-progress-confident" />
          <span style={{ width: `${(counts.Shaky / total) * 100}%` }} className="sd-progress-shaky" />
        </div>
        {showCheat && (
          <ul className="sd-cheat">
            {topic.cheatSheet.map(line => <li key={line} dangerouslySetInnerHTML={{ __html: renderMarkdown(line).replace(/^<p>|<\/p>$/g, '') }} />)}
          </ul>
        )}
      </section>

      <section className="practice-card">
        <div className="practice-card-header sd-toolbar">
          <select value={category} onChange={e => setCategory(e.target.value)} aria-label="Category">
            <option value="All">All categories</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={level} onChange={e => setLevel(e.target.value)} aria-label="Level">
            <option value="All">All levels</option>
            {SD_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <div className="view-toggle chart-sort" role="group" aria-label="Filter by confidence">
            {['All', ...SD_STATUSES].map(s => (
              <button key={s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>{s}</button>
            ))}
          </div>
          <input className="practice-search" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
          <div className="sd-toolbar-right">
            <button type="button" className="sd-btn" onClick={() => setAll(!allOpen)}>{allOpen ? 'Collapse all' : 'Reveal all'}</button>
            <button type="button" className="sd-btn sd-btn--primary" onClick={quizMe}>🎲 Quiz me</button>
          </div>
        </div>

        <div className="sd-list">
          {visible.map(q => (
            <QuestionCard
              key={q.id} q={q} entry={progress[q.id]}
              open={openIds.has(q.id)} highlighted={highlightId === q.id}
              onToggle={() => toggle(q.id)} onChange={patch => update(q.id, patch)}
              cardRef={el => { cardRefs.current[q.id] = el; }}
            />
          ))}
          {visible.length === 0 && <p className="practice-note">No questions match.</p>}
        </div>
      </section>
    </div>
  );
}
