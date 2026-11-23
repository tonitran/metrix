import { useState } from 'react';
import { STAGES, STAGE_COLORS, STATUS_OPTIONS, todayISO } from '../../lib/constants';
import { lookupCompanySize } from './companySize';

const STATUS_BADGE = {
  'Active':         { bg: '#dcfce7', color: '#166534' },
  'Upcoming':       { bg: '#ede9fe', color: '#5b21b6' },
  'Pending Results': { bg: '#dbeafe', color: '#1e40af' },
  'Failed':         { bg: '#fee2e2', color: '#991b1b' },
  'Ghosted':        { bg: '#f3f4f6', color: '#6b7280' },
  'Withdrawn':      { bg: '#fef9c3', color: '#854d0e' },
  'Offer Received': { bg: '#d1fae5', color: '#065f46' },
};

export default function ApplicationCard({ app, onUpdate, onDelete, onEdit, onSelect }) {
  const [expanded, setExpanded] = useState(false);
  const [sizeLookup, setSizeLookup] = useState(null); // 'loading' | result note

  const refreshSize = async (e) => {
    e.stopPropagation();
    setSizeLookup('loading');
    const res = await lookupCompanySize(app.company);
    if (res.size) onUpdate(app.id, { size: res.size });
    setSizeLookup(res.size ? `${res.employees ?? ''} employees · ${res.source}` : (res.error || 'Not found'));
  };
  const stageColor = STAGE_COLORS[app.stage];
  const statusBadge = STATUS_BADGE[app.status] || STATUS_BADGE['Active'];
  const isFailed = app.status === 'Failed';

  const handleCardTopClick = () => {
    setExpanded(e => !e);
  };

  return (
    <div
      className={`app-card ${isFailed ? 'app-card--failed' : ''}`}
      style={{ borderLeftColor: stageColor.border }}
    >
      <div className="app-card-top" onClick={handleCardTopClick}>
        <div className="app-card-main">
          <span className="app-company">{app.company}</span>
          <span className="app-date" title="Date applied">{app.date}</span>
        </div>
        <div className="app-card-updated">
          <span className="app-date" title="Date updated">Updated {app.dateUpdated || '—'}</span>
          <button
            className="btn-today"
            title="Set date updated to today"
            onClick={e => { e.stopPropagation(); onUpdate(app.id, { dateUpdated: todayISO() }); }}
          >↻</button>
        </div>
        <div className="app-card-meta">
          <span className="app-size" title={sizeLookup !== 'loading' ? sizeLookup ?? undefined : undefined}>
            {app.size}
            <button
              className={`btn-today${sizeLookup === 'loading' ? ' btn-today--spinning' : ''}`}
              title="Look up company size"
              disabled={sizeLookup === 'loading'}
              onClick={refreshSize}
            >↻</button>
          </span>
          <span
            className="app-status-badge"
            style={{ backgroundColor: statusBadge.bg, color: statusBadge.color }}
          >
            {app.status}
          </span>
          <span className="app-expand-icon">{expanded ? '▲' : '▼'}</span>
        </div>
      </div>

      {expanded && (
        <div className="app-card-expanded">
          <div className="app-card-actions">
            <div className="stage-select-wrap">
              <label>Stage:</label>
              <select
                value={app.stage}
                onChange={e => onUpdate(app.id, { stage: e.target.value })}
                style={{ borderColor: stageColor.border }}
              >
                {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="status-select-wrap">
              <label>Status:</label>
              <select
                value={app.status}
                onChange={e => onUpdate(app.id, { status: e.target.value })}
              >
                {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="card-btns">
              <button className="btn-edit" onClick={() => onEdit(app)}>Edit</button>
              <button className="btn-notes" onClick={() => onSelect?.(app)}>Notes</button>
              <button className="btn-delete" onClick={() => {
                if (confirm(`Remove ${app.company}?`)) onDelete(app.id);
              }}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
