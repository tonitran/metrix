import { useEffect, useMemo, useState } from 'react';
import { STAGES, STAGE_COLORS } from '../../lib/constants';
import ApplicationCard from './ApplicationCard';
import PurgeButton from './PurgeButton';
import LayoutPicker from './LayoutPicker';
import { newestFirst } from './jobApps';
import { renderMarkdown } from '../../lib/markdown';

export default function PipelineView({ applications, onUpdate, onDelete, onEdit, onAdd, purgeCount, onPurge, layout, onLayoutChange }) {
  const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'failed'
  const [selectedAppId, setSelectedAppId] = useState(null);
  const [isShelfOpen, setIsShelfOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [notesMode, setNotesMode] = useState('preview');

  const filtered = applications.filter(app => {
    if (filter === 'active') return ['Active', 'Upcoming', 'Pending Results', 'Offer Received'].includes(app.status);
    if (filter === 'failed') return app.status === 'Failed';
    return true;
  });

  // Newest applications first within each stage column (same date → most recently added first)
  const byStage = STAGES.reduce((acc, stage) => {
    acc[stage] = filtered
      .filter(app => app.stage === stage)
      .sort(newestFirst);
    return acc;
  }, {});

  const selectedApp = useMemo(
    () => applications.find(app => app.id === selectedAppId) || null,
    [applications, selectedAppId]
  );

  useEffect(() => {
    if (!selectedApp && isShelfOpen) {
      setIsShelfOpen(false);
    }
  }, [selectedApp, isShelfOpen]);

  useEffect(() => {
    setNotesDraft(selectedApp?.notes || '');
  }, [selectedAppId, selectedApp?.notes]);

  const handleSelectApp = (app) => {
    setSelectedAppId(app.id);
    setIsShelfOpen(true);
  };

  const isDirty = !!selectedApp && notesDraft !== (selectedApp.notes || '');

  const handleSaveNotes = () => {
    if (!selectedApp || !isDirty) return;
    onUpdate(selectedApp.id, { notes: notesDraft });
  };

  return (
    <div className={`pipeline-container ${isShelfOpen ? 'pipeline-container--shelf-open' : ''}`}>
      <aside className={`pipeline-notes-shelf ${isShelfOpen ? 'is-open' : ''}`}>
        <div className="pipeline-notes-header">
          <h3>Company Notes</h3>
          <button
            type="button"
            className="pipeline-notes-close"
            onClick={() => setIsShelfOpen(false)}
            aria-label="Close company notes shelf"
          >
            ✕
          </button>
        </div>
        {selectedApp ? (
          <div className="pipeline-notes-content">
            <div className="pipeline-notes-company">{selectedApp.company}</div>
            <div className="pipeline-notes-meta">
              <span>{selectedApp.stage}</span>
              <span>{selectedApp.status}</span>
            </div>
            <div className="pipeline-notes-tabs">
              <button
                type="button"
                className={`pipeline-notes-tab ${notesMode === 'edit' ? 'active' : ''}`}
                onClick={() => setNotesMode('edit')}
              >
                Edit
              </button>
              <button
                type="button"
                className={`pipeline-notes-tab ${notesMode === 'preview' ? 'active' : ''}`}
                onClick={() => setNotesMode('preview')}
              >
                Preview
              </button>
            </div>

            {notesMode === 'edit' ? (
              <>
                <div className="pipeline-notes-edit-layout">
                  <div className="pipeline-notes-edit-pane">
                    <div className="pipeline-notes-live-label">Markdown input</div>
                    <textarea
                      className="pipeline-notes-input"
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Write company notes in Markdown..."
                      rows={14}
                    />
                  </div>
                  <div className="pipeline-notes-preview-pane">
                    <div className="pipeline-notes-live-label">Live preview</div>
                    <div
                      className="pipeline-notes-body markdown-preview"
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(notesDraft, 'No notes added yet for this company.') }}
                    />
                  </div>
                </div>
                <div className="pipeline-notes-actions">
                  <button
                    type="button"
                    className="pipeline-notes-reset"
                    onClick={() => setNotesDraft(selectedApp.notes || '')}
                    disabled={!isDirty}
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className="pipeline-notes-save"
                    onClick={handleSaveNotes}
                    disabled={!isDirty}
                  >
                    Save notes
                  </button>
                </div>
              </>
            ) : (
              <div
                className="pipeline-notes-body markdown-preview"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(notesDraft, 'No notes added yet for this company.') }}
              />
            )}
          </div>
        ) : (
          <p className="pipeline-notes-empty">Select an application to view company notes.</p>
        )}
      </aside>

      <div className="pipeline-main-panel">
        <div className="pipeline-filters">
          <span className="filter-label">Show:</span>
          {['all', 'active', 'failed'].map(f => (
            <button
              key={f}
              className={`filter-btn ${filter === f ? 'active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
          <PurgeButton count={purgeCount} onPurge={onPurge} />
          <button className="btn-add" onClick={onAdd}>+ Add Application</button>
          <LayoutPicker layout={layout} onChange={onLayoutChange} />
        </div>

        <div className="pipeline-scroll-wrapper">
          <div className="pipeline-track">
            {STAGES.map((stage, idx) => {
              const color = STAGE_COLORS[stage];
              const cards = byStage[stage] || [];
              return (
                <div key={stage} className="pipeline-column">
                  <div className="pipeline-col-header" style={{ borderColor: color.border, backgroundColor: color.bg }}>
                    <span className="stage-arrow-left">{idx > 0 ? '▶' : ''}</span>
                    <div className="stage-label-wrap">
                      <span className="stage-name" style={{ color: color.text }}>{stage}</span>
                      <span className="stage-count" style={{ backgroundColor: color.border }}>{cards.length}</span>
                    </div>
                    <span className="stage-arrow-right" style={{ color: color.border }}>▶</span>
                  </div>
                  <div className="pipeline-cards">
                    {cards.length === 0 ? (
                      <div className="empty-lane">—</div>
                    ) : (
                      cards.map(app => (
                        <ApplicationCard
                          key={app.id}
                          app={app}
                          onUpdate={onUpdate}
                          onDelete={onDelete}
                          onEdit={onEdit}
                          onSelect={handleSelectApp}
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
