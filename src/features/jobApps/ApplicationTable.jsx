import { useState } from 'react';
import { STAGES, STAGE_COLORS, STATUS_OPTIONS, RESUME_OPTIONS, todayISO } from '../../lib/constants';
import { lookupCompanySize } from './companySize';
import PurgeButton from './PurgeButton';
import LayoutPicker from './LayoutPicker';

const STATUS_BADGE = {
  'Active':         { bg: '#dcfce7', color: '#166534' },
  'Upcoming':       { bg: '#ede9fe', color: '#5b21b6' },
  'Pending Results': { bg: '#dbeafe', color: '#1e40af' },
  'Failed':         { bg: '#fee2e2', color: '#991b1b' },
  'Ghosted':        { bg: '#f3f4f6', color: '#6b7280' },
  'Withdrawn':      { bg: '#fef9c3', color: '#854d0e' },
  'Offer Received': { bg: '#d1fae5', color: '#065f46' },
};

export default function ApplicationTable({ applications, onUpdate, onBatchUpdate, onDelete, onEdit, onAdd, purgeCount, onPurge, layout, onLayoutChange }) {
  const [sortKey, setSortKey] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchStage, setBatchStage] = useState(STAGES[0]);
  const [batchStatus, setBatchStatus] = useState(STATUS_OPTIONS[0]);
  const [sizeLookups, setSizeLookups] = useState({}); // id → 'loading' | result note

  const refreshSize = async (app) => {
    setSizeLookups(prev => ({ ...prev, [app.id]: 'loading' }));
    const res = await lookupCompanySize(app.company);
    if (res.size) onUpdate(app.id, { size: res.size });
    setSizeLookups(prev => ({
      ...prev,
      [app.id]: res.size ? `${res.employees ?? ''} employees · ${res.source}` : (res.error || 'Not found'),
    }));
  };

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const ACTIVE_STATUSES = new Set(['Active', 'Upcoming', 'Pending Results', 'Offer Received']);

  const filtered = applications
    .filter(a => a.company.toLowerCase().includes(search.toLowerCase()))
    .filter(a => {
      if (statusFilter === 'active') return ACTIVE_STATUSES.has(a.status);
      if (statusFilter === 'inactive') return !ACTIVE_STATUSES.has(a.status);
      return true;
    })
    .sort((a, b) => {
      let av = a[sortKey] ?? '', bv = b[sortKey] ?? '';
      if (sortKey === 'stage') { av = STAGES.indexOf(av); bv = STAGES.indexOf(bv); }
      if (sortKey === 'resume') {
        av = RESUME_OPTIONS.indexOf(av ?? '');
        bv = RESUME_OPTIONS.indexOf(bv ?? '');
        if (av < 0) av = RESUME_OPTIONS.length;
        if (bv < 0) bv = RESUME_OPTIONS.length;
      }
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

  const SortIcon = ({ k }) => sortKey === k ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ' ·';
  const filteredIds = filtered.map(app => app.id);
  const selectedInFiltered = selectedIds.filter(id => filteredIds.includes(id));
  const allFilteredSelected = filteredIds.length > 0 && selectedInFiltered.length === filteredIds.length;

  const toggleSelectOne = (id) => {
    setSelectedIds(prev => (
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    ));
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds(prev => {
      if (allFilteredSelected) return prev.filter(id => !filteredIds.includes(id));
      const next = new Set(prev);
      filteredIds.forEach(id => next.add(id));
      return Array.from(next);
    });
  };

  const applyBatchEdit = (field, value) => {
    if (!selectedIds.length) return;
    if (onBatchUpdate) {
      onBatchUpdate(selectedIds, { [field]: value });
    } else {
      selectedIds.forEach(id => onUpdate(id, { [field]: value }));
    }
  };

  return (
    <div className="table-container">
      <div className="table-toolbar">
        <input
          className="table-search"
          type="text"
          placeholder="Search companies..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <div className="status-filter-group">
          {['all', 'active', 'inactive'].map(f => (
            <button
              key={f}
              className={`status-filter-btn${statusFilter === f ? ' active' : ''}`}
              onClick={() => setStatusFilter(f)}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <span className="table-count">{filtered.length} results</span>
        <PurgeButton count={purgeCount} onPurge={onPurge} />
        <button className="btn-add" onClick={onAdd}>+ Add Application</button>
        <LayoutPicker layout={layout} onChange={onLayoutChange} />
      </div>

      <div className="batch-toolbar">
        <span className="batch-count">{selectedIds.length} selected</span>
        <label className="batch-label">
          Stage
          <select value={batchStage} onChange={e => setBatchStage(e.target.value)}>
            {STAGES.map(stage => (
              <option key={stage} value={stage}>{stage}</option>
            ))}
          </select>
        </label>
        <button className="btn-batch" onClick={() => applyBatchEdit('stage', batchStage)} disabled={!selectedIds.length}>
          Apply Stage
        </button>
        <label className="batch-label">
          Status
          <select value={batchStatus} onChange={e => setBatchStatus(e.target.value)}>
            {STATUS_OPTIONS.map(status => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
        </label>
        <button className="btn-batch" onClick={() => applyBatchEdit('status', batchStatus)} disabled={!selectedIds.length}>
          Apply Status
        </button>
        <button className="btn-clear-selection" onClick={() => setSelectedIds([])} disabled={!selectedIds.length}>
          Clear
        </button>
      </div>

      <div className="table-scroll">
        <table className="app-table">
          <thead>
            <tr>
              <th className="th-select">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  aria-label="Select all filtered applications"
                />
              </th>
              <th onClick={() => toggleSort('date')} className="sortable">Date Applied<SortIcon k="date" /></th>
              <th onClick={() => toggleSort('dateUpdated')} className="sortable">Date Updated<SortIcon k="dateUpdated" /></th>
              <th onClick={() => toggleSort('company')} className="sortable">Company<SortIcon k="company" /></th>
              <th>Size</th>
              <th onClick={() => toggleSort('stage')} className="sortable">Stage<SortIcon k="stage" /></th>
              <th onClick={() => toggleSort('status')} className="sortable">Status<SortIcon k="status" /></th>
              <th onClick={() => toggleSort('resume')} className="sortable">Resume<SortIcon k="resume" /></th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(app => {
              const stageColor = STAGE_COLORS[app.stage];
              const badge = STATUS_BADGE[app.status] || STATUS_BADGE['Active'];
              const resumeVal = RESUME_OPTIONS.includes(app.resume) ? app.resume : RESUME_OPTIONS[0];
              return (
                <tr key={app.id} className={app.status === 'Failed' ? 'row--failed' : ''}>
                  <td className="td-select">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(app.id)}
                      onChange={() => toggleSelectOne(app.id)}
                      aria-label={`Select ${app.company}`}
                    />
                  </td>
                  <td className="td-date">{app.date}</td>
                  <td className="td-date">
                    {app.dateUpdated || '—'}
                    <button
                      className="btn-today"
                      title="Set date updated to today"
                      onClick={() => onUpdate(app.id, { dateUpdated: todayISO() })}
                    >↻</button>
                  </td>
                  <td className="td-company">{app.company}</td>
                  <td className="td-size" title={sizeLookups[app.id] !== 'loading' ? sizeLookups[app.id] : undefined}>
                    {app.size}
                    <button
                      className={`btn-today${sizeLookups[app.id] === 'loading' ? ' btn-today--spinning' : ''}`}
                      title="Look up company size"
                      disabled={sizeLookups[app.id] === 'loading'}
                      onClick={() => refreshSize(app)}
                    >↻</button>
                  </td>
                  <td>
                    <span
                      className="stage-pill"
                      style={{ backgroundColor: stageColor.bg, color: stageColor.text, borderColor: stageColor.border }}
                    >
                      {app.stage}
                    </span>
                  </td>
                  <td>
                    <span className="status-pill" style={{ backgroundColor: badge.bg, color: badge.color }}>
                      {app.status}
                    </span>
                  </td>
                  <td className="td-resume">
                    <select
                      className="table-select-resume"
                      value={resumeVal}
                      onChange={e => onUpdate(app.id, { resume: e.target.value })}
                      aria-label={`Resume for ${app.company}`}
                    >
                      {RESUME_OPTIONS.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </td>
                  <td className="td-actions">
                    <button className="btn-edit-sm" onClick={() => onEdit(app)}>Edit</button>
                    <button className="btn-delete-sm" onClick={() => {
                      if (confirm(`Remove ${app.company}?`)) onDelete(app.id);
                    }}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
