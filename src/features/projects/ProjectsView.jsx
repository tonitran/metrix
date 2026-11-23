import { useEffect, useState } from 'react';
import { renderMarkdown } from '../../lib/markdown';
import {
  PREP_STATUSES, STAR, blankProject, nextProjectId, starFilled, filterProjects, moveProject, projectTotals,
} from './projects';

const STATUS_STYLE = {
  'Not Started': { bg: '#f8fafc', text: '#64748b', border: '#e2e8f0' },
  'Drafted':     { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  'Ready':       { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
};

// Markdown text: shows the preview; click to edit, blur or Escape to go back to the preview.
function MarkdownField({ value, hint, onChange, rows = 4 }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <textarea
        className="project-textarea"
        autoFocus
        value={value}
        placeholder={hint}
        rows={Math.max(rows, Math.min(18, value.split('\n').length + 1))}
        onChange={e => onChange(e.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={e => { if (e.key === 'Escape') e.target.blur(); }}
      />
    );
  }
  return value.trim() ? (
    <div
      className="markdown-preview deepdive-preview deepdive-preview--clickable"
      title="Click to edit"
      onClick={() => setEditing(true)}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(value) }}
    />
  ) : (
    <button type="button" className="project-empty" onClick={() => setEditing(true)}>
      {hint} <span>✍️ click to write</span>
    </button>
  );
}

function ProjectCard({ project: p, index, count, collapsed, onToggle, onChange, onMove, onDelete }) {
  const filled = starFilled(p);
  const s = STATUS_STYLE[p.status] ?? STATUS_STYLE['Not Started'];
  return (
    <article className="practice-card project-card">
      <header className="project-header">
        <button type="button" className="project-collapse" onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand' : 'Collapse'}>
          {collapsed ? '▸' : '▾'}
        </button>
        <div className="project-titles">
          <input className="project-name" value={p.name} placeholder="Project name" onChange={e => onChange({ name: e.target.value })} />
          <input className="project-meta" value={p.context} placeholder="Company · role · dates" onChange={e => onChange({ context: e.target.value })} />
        </div>
        <span className={`project-progress${filled === STAR.length ? ' project-progress--done' : ''}`} title="STAR sections written">
          {filled}/{STAR.length} STAR
        </span>
        <select
          className="behavioral-status" value={p.status}
          style={{ background: s.bg, color: s.text, borderColor: s.border }}
          onChange={e => onChange({ status: e.target.value })} aria-label="Status"
        >
          {PREP_STATUSES.map(st => <option key={st}>{st}</option>)}
        </select>
        <div className="project-actions">
          <button type="button" onClick={() => onMove(-1)} disabled={index === 0} title="Move up">↑</button>
          <button type="button" onClick={() => onMove(1)} disabled={index === count - 1} title="Move down">↓</button>
          <button type="button" className="project-delete" onClick={onDelete} title="Delete project">✕</button>
        </div>
      </header>

      {!collapsed && (
        <div className="project-body">
          <label className="project-field">
            <span className="project-label">Tech stack</span>
            <input value={p.stack} placeholder="e.g. Go, Kafka, Postgres, AWS" onChange={e => onChange({ stack: e.target.value })} />
          </label>
          <div className="project-field">
            <span className="project-label">30-second pitch</span>
            <MarkdownField value={p.pitch} rows={2} hint="One or two sentences: what it was, your role, the headline result." onChange={pitch => onChange({ pitch })} />
          </div>
          <div className="project-star">
            {STAR.map(({ key, label, hint }) => (
              <div key={key} className="project-field">
                <span className="project-label"><b>{label[0]}</b>{label.slice(1)}</span>
                <MarkdownField value={p[key]} hint={hint} onChange={v => onChange({ [key]: v })} />
              </div>
            ))}
          </div>
          <div className="project-field">
            <span className="project-label">Notes</span>
            <MarkdownField
              value={p.notes ?? ''} rows={3}
              hint="Anything else: likely follow-up questions, trade-offs you'd revisit, links, numbers to double-check."
              onChange={notes => onChange({ notes })}
            />
          </div>
        </div>
      )}
    </article>
  );
}

export default function ProjectsView() {
  const [projects, setProjects] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [collapsed, setCollapsed] = useState(() => new Set());

  useEffect(() => {
    fetch('/api/projects')
      .then(r => r.json())
      .then(d => { setProjects(Array.isArray(d) ? d : []); setLoaded(true); })
      .catch(e => { console.error('[projects load]', e); setProjects([]); });
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(projects),
      }).catch(e => console.error('[projects save]', e));
    }, 500);
    return () => clearTimeout(t);
  }, [projects, loaded]);

  if (!projects) return <div className="practice-loading">Loading projects…</div>;

  const totals = projectTotals(projects);
  const visible = filterProjects(projects, { status: statusFilter, search });
  const update = (id, patch) => setProjects(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)));
  const add = () => {
    setProjects(prev => [...prev, blankProject(nextProjectId(prev))]);
    setSearch('');
    setStatusFilter('All');
  };
  const remove = (p) => {
    if (!window.confirm(`Delete "${p.name || 'Untitled project'}"? This can't be undone.`)) return;
    setProjects(prev => prev.filter(x => x.id !== p.id));
  };
  const toggle = (id) => setCollapsed(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  return (
    <div className="practice projects">
      <div className="practice-tiles">
        <div className="stat-item"><span className="stat-value">{totals.projects}</span><span className="stat-label">Projects</span></div>
        <div className="stat-item"><span className="stat-value">{totals.ready}</span><span className="stat-label">Ready</span></div>
        <div className="stat-item"><span className="stat-value">{totals.sectionsFilled}/{totals.sectionsTotal}</span><span className="stat-label">STAR sections written</span></div>
        <button className="btn-add practice-add" onClick={add}>+ Add Project</button>
      </div>

      {projects.length > 0 && (
        <div className="practice-card project-toolbar">
          <input className="table-search" type="text" placeholder="Search projects…" value={search} onChange={e => setSearch(e.target.value)} />
          <div className="view-toggle chart-sort" role="group" aria-label="Status filter">
            {['All', ...PREP_STATUSES].map(st => (
              <button key={st} className={statusFilter === st ? 'active' : ''} onClick={() => setStatusFilter(st)}>{st}</button>
            ))}
          </div>
          <span className="table-count">{visible.length} shown</span>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="practice-card project-intro">
          <h2>Your project stories</h2>
          <p>Write up the 3–5 projects you'll talk about in interviews, each as a STAR story with a 30-second pitch.
            For senior roles, make the <b>Action</b> about your decisions and trade-offs, and the <b>Result</b> about numbers.</p>
          <button className="btn-add" onClick={add}>+ Add your first project</button>
        </div>
      ) : visible.length === 0 ? (
        <p className="practice-note">No projects match these filters.</p>
      ) : (
        visible.map(p => {
          const index = projects.findIndex(x => x.id === p.id);
          return (
            <ProjectCard
              key={p.id} project={p} index={index} count={projects.length}
              collapsed={collapsed.has(p.id)} onToggle={() => toggle(p.id)}
              onChange={patch => update(p.id, patch)}
              onMove={dir => setProjects(prev => moveProject(prev, p.id, dir))}
              onDelete={() => remove(p)}
            />
          );
        })
      )}
    </div>
  );
}
