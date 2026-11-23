import { useState, useEffect } from 'react';
import SAVED_APPLICATIONS from '../data/data.json'; // fallback if /api/data is unreachable
import { PURGE_DAYS, staleApplications, migrateApplications } from './features/jobApps/jobApps';
import PipelineView from './features/jobApps/PipelineView';
import ApplicationTable from './features/jobApps/ApplicationTable';
import AddApplicationModal from './features/jobApps/AddApplicationModal';
import StatsBar from './features/jobApps/StatsBar';
import TimelineChart from './components/TimelineChart';
import CompanySizeChart from './features/jobApps/CompanySizeChart';
import PracticeView from './features/practice/PracticeView';
import BehavioralView from './features/behavioral/BehavioralView';
import RewardsView from './features/rewards/RewardsView';
import PlaceholderView from './components/PlaceholderView';
import StrengthView from './features/strength/StrengthView';
import CardioView from './features/cardio/CardioView';
import { RewardsProvider } from './features/rewards/RewardsProvider';
import SystemDesignView from './features/systemDesign/SystemDesignView';
import ProjectsView from './features/projects/ProjectsView';
import FunnelView from './features/jobApps/FunnelView';
import { LAYOUTS } from './features/jobApps/LayoutPicker';
import { serializeNav, applyNavOrder, moveGroup, moveView, isDefaultOrder } from './lib/navOrder';
import './App.css';

// Header navigation: each group gets a label above its toggle buttons.
const NAV_GROUPS = [
  { label: 'Interviews', views: [['applications', 'Applications'], ['practice', 'Algorithms'], ['behavioral', 'Behavioral'], ['system-design', 'System Design'], ['projects', 'Projects']] },
  { label: 'Music',     views: [['piano', 'Piano'], ['ear-training', 'Ear Training'], ['production', 'Production']] },
  { label: 'Fitness',   views: [['strength', 'Strength'], ['cardio', 'Cardio']] },
  { label: 'Japanese',  views: [['kana', 'Kana'], ['textbook', 'Textbook']] },
  { label: 'Rewards',   views: [['rewards', 'Rewards']] },
];
const VIEW_TITLES = Object.fromEntries(NAV_GROUPS.flatMap(g => g.views.map(([id, title]) => [id, { title, group: g.label }])));
const PLACEHOLDER_VIEWS = new Set(['piano', 'ear-training', 'production', 'kana', 'textbook']);

export default function App() {
  const [applications, setApplications] = useState(null); // null = still loading
  const [dataLoaded, setDataLoaded] = useState(false);

  // On mount, fetch the latest data fresh from disk via /api/data
  useEffect(() => {
    fetch('/api/data')
      .then(r => r.json())
      .then(apps => {
        setApplications(migrateApplications(Array.isArray(apps) ? apps : SAVED_APPLICATIONS));
        setDataLoaded(true);
      })
      .catch(e => {
        console.error('[load]', e);
        setApplications(migrateApplications(SAVED_APPLICATIONS));
        setDataLoaded(true);
      });
  }, []);

  // Persist to disk whenever data changes (debounced 500ms), but only after initial load
  useEffect(() => {
    if (!dataLoaded || applications === null) return;
    const timer = setTimeout(() => {
      fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(applications),
      }).catch(e => console.error('[save]', e));
    }, 500);
    return () => clearTimeout(timer);
  }, [applications, dataLoaded]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [view, setView] = useState('applications'); // any view id from NAV_GROUPS
  // Applications layout (Pipeline | Table | Funnel), remembered per browser.
  const [appsLayout, setAppsLayoutState] = useState(() => {
    try {
      const saved = localStorage.getItem('jobApps.layout');
      return LAYOUTS.some(([id]) => id === saved) ? saved : 'pipeline';
    } catch { return 'pipeline'; }
  });
  const setAppsLayout = (layout) => {
    setAppsLayoutState(layout);
    try { localStorage.setItem('jobApps.layout', layout); } catch { /* storage unavailable */ }
  };
  const [editingApp, setEditingApp] = useState(null);

  // Header nav order (sections + sub-sections), rearranged by drag-and-drop and remembered per browser.
  const [navGroups, setNavGroupsState] = useState(() => {
    try { return applyNavOrder(NAV_GROUPS, JSON.parse(localStorage.getItem('nav.order'))); } catch { return NAV_GROUPS; }
  });
  const setNavGroups = (groups) => {
    if (groups === navGroups) return;
    setNavGroupsState(groups);
    try {
      if (isDefaultOrder(groups, NAV_GROUPS)) localStorage.removeItem('nav.order');
      else localStorage.setItem('nav.order', JSON.stringify(serializeNav(groups)));
    } catch { /* storage unavailable */ }
  };
  // drag: { kind: 'group' | 'view', id } while dragging; drop: { group, view (id|null), after } = current target
  const [drag, setDrag] = useState(null);
  const [drop, setDrop] = useState(null);
  const endDrag = () => { setDrag(null); setDrop(null); };
  const sideOf = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX > r.left + r.width / 2;
  };
  const onNavDrop = (e) => {
    e.preventDefault();
    if (drag && drop) {
      setNavGroups(drag.kind === 'group'
        ? moveGroup(navGroups, drag.id, drop.group, drop.after)
        : moveView(navGroups, drag.id, drop.group, drop.view, drop.after));
    }
    endDrag();
  };

  // Keep the active section button visible in the horizontally scrolling nav.
  useEffect(() => {
    document.querySelector('.view-toggle-groups button.active')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [view]);

  const addApplication = (app) => {
    const newApp = {
      ...app,
      id: Date.now(),
    };
    setApplications(prev => [...prev, newApp]);
    setShowAddModal(false);
  };

  const updateApplication = (id, updates) => {
    setApplications(prev =>
      prev.map(app => app.id === id ? { ...app, ...updates } : app)
    );
  };

  const batchUpdateApplications = (ids, updates) => {
    const idSet = new Set(ids);
    setApplications(prev =>
      prev.map(app => (idSet.has(app.id) ? { ...app, ...updates } : app))
    );
  };

  const deleteApplication = (id) => {
    setApplications(prev => prev.filter(app => app.id !== id));
  };

  const openAddModal = () => {
    setEditingApp(null);
    setShowAddModal(true);
  };

  const staleApps = applications ? staleApplications(applications) : [];

  const purgeStale = () => {
    if (!staleApps.length) return;
    const list = staleApps.slice(0, 15).map(a => `• ${a.company} (${a.date})`).join('\n');
    const more = staleApps.length > 15 ? `\n…and ${staleApps.length - 15} more` : '';
    if (!confirm(`Mark ${staleApps.length} application(s) with no response after ${PURGE_DAYS}+ days as Ghosted?\n\n${list}${more}`)) return;
    batchUpdateApplications(staleApps.map(a => a.id), { status: 'Ghosted' });
  };

  const handleEdit = (app) => {
    setEditingApp(app);
    setShowAddModal(true);
  };

  const handleSaveEdit = (updated) => {
    updateApplication(editingApp.id, updated);
    setEditingApp(null);
    setShowAddModal(false);
  };

  // Show loading screen while fetching from disk
  if (applications === null) {
    return (
      <div className="app">
        <div style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.95rem' }}>
          Loading applications…
        </div>
      </div>
    );
  }


  const isJobView = view === 'applications' && appsLayout !== 'funnel';

  return (
    <RewardsProvider applications={applications} view={view}>
    <div className="app">
      <header className="app-header">
        <div className="header-left">
          <h1>Metrix</h1>
          <span className="subtitle">Track it · Measure it · Level up ✨</span>
        </div>
        <div className="header-right">
          <nav className={'view-toggle-groups' + (drag ? ' nav-dragging' : '')} onDrop={onNavDrop} onDragEnd={endDrag}>
            {navGroups.map(group => {
              const groupDrop = drag?.kind === 'group' && drop?.group === group.label && drag.id !== group.label;
              return (
                <div
                  key={group.label}
                  className={'nav-group' + (drag?.kind === 'group' && drag.id === group.label ? ' nav-dragged' : '')
                    + (groupDrop ? (drop.after ? ' nav-drop-after' : ' nav-drop-before') : '')}
                  onDragOver={e => {
                    if (!drag) return;
                    e.preventDefault();
                    // dragging a sub-section over a section's empty area/label = drop at its end
                    setDrop(drag.kind === 'group' ? { group: group.label, after: sideOf(e) } : { group: group.label, view: null, after: false });
                  }}
                >
                  <span
                    className="nav-group-label" draggable title="Drag to reorder sections"
                    onDragStart={e => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', group.label);
                      e.dataTransfer.setDragImage(e.currentTarget.parentElement, 12, 12);
                      setDrag({ kind: 'group', id: group.label });
                    }}
                  >
                    {group.label}
                  </span>
                  <div className={'view-toggle' + (drag?.kind === 'view' && drop?.group === group.label && drop.view === null ? ' nav-drop-end' : '')} role="group" aria-label={group.label}>
                    {group.views.map(([id, title]) => {
                      const viewDrop = drag?.kind === 'view' && drop?.view === id && drag.id !== id;
                      return (
                        <button
                          key={id} draggable title="Click to open · drag to reorder"
                          className={(view === id ? 'active' : '') + (drag?.kind === 'view' && drag.id === id ? ' nav-dragged' : '')
                            + (viewDrop ? (drop.after ? ' nav-drop-after' : ' nav-drop-before') : '')}
                          onClick={() => setView(id)}
                          onDragStart={e => {
                            e.stopPropagation();
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', id);
                            setDrag({ kind: 'view', id });
                          }}
                          onDragOver={e => {
                            if (drag?.kind !== 'view') return; // section drags bubble to the section
                            e.preventDefault();
                            e.stopPropagation();
                            setDrop({ group: group.label, view: id, after: sideOf(e) });
                          }}
                        >
                          {title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {!isDefaultOrder(navGroups, NAV_GROUPS) && (
              <button type="button" className="nav-reset" title="Reset section order" onClick={() => setNavGroups(NAV_GROUPS)}>↺</button>
            )}
          </nav>
        </div>
      </header>

      {isJobView && (
        <>
          <StatsBar applications={applications} />
          <TimelineChart applications={applications} showWeeks />
          <CompanySizeChart applications={applications} />
        </>
      )}

      <main className="app-main">
        {view === 'practice' ? (
          <PracticeView />
        ) : view === 'behavioral' ? (
          <BehavioralView />
        ) : view === 'system-design' ? (
          <SystemDesignView />
        ) : view === 'projects' ? (
          <ProjectsView />
        ) : view === 'rewards' ? (
          <RewardsView />
        ) : view === 'strength' ? (
          <StrengthView />
        ) : view === 'cardio' ? (
          <CardioView />
        ) : PLACEHOLDER_VIEWS.has(view) ? (
          <PlaceholderView {...VIEW_TITLES[view]} />
        ) : appsLayout === 'funnel' ? (
          <FunnelView applications={applications} layout={appsLayout} onLayoutChange={setAppsLayout} />
        ) : appsLayout === 'pipeline' ? (
          <PipelineView
            applications={applications}
            onUpdate={updateApplication}
            onDelete={deleteApplication}
            onEdit={handleEdit}
            onAdd={openAddModal}
            purgeCount={staleApps.length}
            onPurge={purgeStale}
            layout={appsLayout}
            onLayoutChange={setAppsLayout}
          />
        ) : (
          <ApplicationTable
            applications={applications}
            onUpdate={updateApplication}
            onBatchUpdate={batchUpdateApplications}
            onDelete={deleteApplication}
            onEdit={handleEdit}
            onAdd={openAddModal}
            purgeCount={staleApps.length}
            onPurge={purgeStale}
            layout={appsLayout}
            onLayoutChange={setAppsLayout}
          />
        )}
      </main>

      {showAddModal && (
        <AddApplicationModal
          onClose={() => { setShowAddModal(false); setEditingApp(null); }}
          onSave={editingApp ? handleSaveEdit : addApplication}
          initialData={editingApp}
        />
      )}
    </div>
    </RewardsProvider>
  );
}
