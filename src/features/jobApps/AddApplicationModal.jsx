import { useState } from 'react';
import { STAGES, STATUS_OPTIONS, COMPANY_SIZES, RESUME_OPTIONS } from '../../lib/constants';
import { toLocalISODate } from '../../lib/utils';

export default function AddApplicationModal({ onClose, onSave, initialData }) {
  const isEdit = !!initialData;
  const [form, setForm] = useState({
    date: initialData?.date || toLocalISODate(),
    dateUpdated: initialData?.dateUpdated || '',
    company: initialData?.company || '',
    size: initialData?.size || 'Unknown',
    stage: initialData?.stage || 'Applied',
    status: initialData?.status || 'Active',
    resume: initialData?.resume && RESUME_OPTIONS.includes(initialData.resume)
      ? initialData.resume
      : RESUME_OPTIONS[0],
    notes: initialData?.notes || '',
  });

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.company.trim()) return;
    onSave(form);
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>{isEdit ? 'Edit Application' : 'Add Application'}</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="form-row">
            <label>Date Applied</label>
            <input
              type="date"
              value={form.date}
              onChange={e => set('date', e.target.value)}
              required
            />
          </div>

          <div className="form-row">
            <label>Date Updated</label>
            <input
              type="date"
              value={form.dateUpdated}
              onChange={e => set('dateUpdated', e.target.value)}
            />
          </div>

          <div className="form-row">
            <label>Company Name</label>
            <input
              type="text"
              placeholder="e.g. Stripe"
              value={form.company}
              onChange={e => set('company', e.target.value)}
              required
              autoFocus
            />
          </div>

          <div className="form-row">
            <label>Company Size</label>
            <select value={form.size} onChange={e => set('size', e.target.value)}>
              {COMPANY_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="form-row">
            <label>Stage</label>
            <select value={form.stage} onChange={e => set('stage', e.target.value)}>
              {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="form-row">
            <label>Status</label>
            <select value={form.status} onChange={e => set('status', e.target.value)}>
              {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="form-row">
            <label>Resume</label>
            <select value={form.resume} onChange={e => set('resume', e.target.value)}>
              {RESUME_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>

          <div className="form-row form-row--full">
            <label>Notes</label>
            <textarea
              placeholder="Any notes or updates..."
              value={form.notes}
              onChange={e => set('notes', e.target.value)}
              rows={3}
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-save">{isEdit ? 'Save Changes' : 'Add Application'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
