import { useMemo, useRef, useState } from 'react';
import { RESUME_OPTIONS, STAGES } from '../../lib/constants';
import { toLocalISODate } from '../../lib/utils';
import LayoutPicker from './LayoutPicker';
import { OUTCOMES, buildFunnel, filterFunnelApps, layoutFunnel, bandPath } from './funnel';

// Outcome colors: fixed categorical order (validated palette, slots 1–5).
const OUTCOME_COLOR = {
  Offer: '#2a78d6',
  'In progress': '#eb6834',
  Rejected: '#1baf7a',
  Ghosted: '#eda100',
  Withdrawn: '#e87ba4',
};
const STAGE_COLOR = '#6366f1'; // app primary; stages are identified by position + label
const RANGES = [['all', 'All time'], ['180', '6 months'], ['90', '90 days'], ['30', '30 days']];
const W = 900, H = 360;

const pct = (x) => `${Math.round(x * 100)}%`;
const sinceFor = (range) => {
  if (range === 'all') return null;
  const d = new Date();
  d.setDate(d.getDate() - Number(range));
  return toLocalISODate(d);
};

export default function FunnelView({ applications, layout: appsLayout, onLayoutChange }) {
  const [range, setRange] = useState('all');
  const [resume, setResume] = useState('All');
  const [mode, setMode] = useState('chart'); // 'chart' | 'table'
  const [hover, setHover] = useState(null);   // { x, y, title, lines[], key }
  const wrapRef = useRef(null);

  const apps = useMemo(() => filterFunnelApps(applications, { since: sinceFor(range), resume }), [applications, range, resume]);
  const funnel = useMemo(() => buildFunnel(apps), [apps]);
  const layout = useMemo(() => layoutFunnel(funnel, { width: W, height: H }), [funnel]);
  const stageBy = Object.fromEntries(funnel.stages.map(s => [s.stage, s]));
  const resumes = useMemo(() => ['All', ...RESUME_OPTIONS.filter(r => applications.some(a => (a.resume || 'not-given') === r))], [applications]);

  const show = (e, key, title, lines) => {
    const r = wrapRef.current.getBoundingClientRect();
    setHover({ key, title, lines, x: e.clientX - r.left, y: e.clientY - r.top });
  };

  const interviews = funnel.stages[1]?.reached ?? 0;
  const responseRate = funnel.total ? interviews / funnel.total : 0;

  return (
    <div className="practice funnel">
      <div className="practice-tiles">
        <div className="stat-item"><span className="stat-value">{funnel.total}</span><span className="stat-label">Applications</span></div>
        <div className="stat-item stat-item--rate"><span className="stat-value">{pct(responseRate)}</span><span className="stat-label">Got a screen</span></div>
        <div className="stat-item"><span className="stat-value">{stageBy.Technical?.reached ?? 0}</span><span className="stat-label">Reached technical</span></div>
        <div className="stat-item"><span className="stat-value">{stageBy['Full Loop']?.reached ?? 0}</span><span className="stat-label">Reached full loop</span></div>
        <div className="stat-item"><span className="stat-value">{stageBy.Offer?.reached ?? 0}</span><span className="stat-label">Offers</span></div>
      </div>

      <section className="practice-card">
        <div className="practice-card-header funnel-toolbar">
          <h2>Application Funnel</h2>
          <div className="view-toggle chart-sort" role="group" aria-label="Date range">
            {RANGES.map(([k, l]) => <button key={k} className={range === k ? 'active' : ''} onClick={() => setRange(k)}>{l}</button>)}
          </div>
          <select className="funnel-select" value={resume} onChange={e => setResume(e.target.value)} aria-label="Resume">
            {resumes.map(r => <option key={r} value={r}>{r === 'All' ? 'All resumes' : r}</option>)}
          </select>
          <div className="view-toggle chart-sort funnel-mode" role="group" aria-label="View">
            <button className={mode === 'chart' ? 'active' : ''} onClick={() => setMode('chart')}>Chart</button>
            <button className={mode === 'table' ? 'active' : ''} onClick={() => setMode('table')}>Table</button>
          </div>
          <LayoutPicker layout={appsLayout} onChange={onLayoutChange} />
        </div>

        {funnel.total === 0 ? <p className="practice-note">No applications match these filters.</p> : mode === 'chart' ? (
          <div className="funnel-chart" ref={wrapRef} onMouseLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H + 8}`} role="img" aria-label={`Sankey funnel of ${funnel.total} applications by furthest stage and outcome`}>
              {layout.bands.map(b => {
                const key = `${b.source}>${b.target}`;
                const color = b.kind === 'advance' ? STAGE_COLOR : OUTCOME_COLOR[b.target.slice(2)];
                const from = stageBy[b.source];
                return (
                  <path
                    key={key} d={bandPath(b)} fill={color}
                    className={'funnel-band' + (hover?.key === key ? ' funnel-band--hover' : '') + (hover && hover.key !== key ? ' funnel-band--dim' : '')}
                    onMouseMove={e => show(e, key, `${b.source} → ${b.target.replace('→ ', '')}`, [
                      `${b.value} app${b.value === 1 ? '' : 's'}`,
                      `${pct(b.value / from.reached)} of ${b.source} · ${pct(b.value / funnel.total)} of all`,
                    ])}
                  />
                );
              })}
              {layout.nodes.filter(n => n.kind === 'stage' || n.value > 0).map(n => {
                const isStage = n.kind === 'stage';
                const color = isStage ? STAGE_COLOR : OUTCOME_COLOR[n.label];
                const s = isStage ? stageBy[n.id] : null;
                const lines = isStage
                  ? [`${n.value} reached (${pct(s.pctOfTotal)} of all)`,
                     STAGES.indexOf(n.id) > 0 ? `${pct(s.stepRate)} of previous stage` : null,
                     ...OUTCOMES.filter(o => s.ended[o]).map(o => `Ended here · ${o}: ${s.ended[o]}`)].filter(Boolean)
                  : [`${n.value} app${n.value === 1 ? '' : 's'} (${pct(funnel.total ? n.value / funnel.total : 0)})`];
                return (
                  <g key={n.id} onMouseMove={e => show(e, n.id, isStage ? n.id : `Outcome: ${n.label}`, lines)}>
                    <rect x={n.x} y={n.y} width={layout.nodeWidth} height={Math.max(2, n.h)} rx="3" fill={color} opacity={n.value ? 1 : 0.35} />
                    {/* generous invisible hit target */}
                    <rect x={n.x - 6} y={n.y - 4} width={layout.nodeWidth + 12} height={Math.max(12, n.h + 8)} fill="transparent" />
                    {isStage ? (
                      <text x={n.x} y={n.y - 10} className="funnel-label">
                        <tspan className="funnel-label-name">{n.id}</tspan>
                        <tspan className="funnel-label-value" dx="6">{n.value}</tspan>
                        {STAGES.indexOf(n.id) > 0 && <tspan className="funnel-label-pct" dx="5">{pct(s.stepRate)}</tspan>}
                      </text>
                    ) : n.value > 0 && (
                      <text x={n.x + layout.nodeWidth + 8} y={n.y + n.h / 2 + 4} className="funnel-label">
                        <tspan className="funnel-label-name">{n.label}</tspan>
                        <tspan className="funnel-label-value" dx="6">{n.value}</tspan>
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            {hover && (
              <div className="funnel-tooltip" style={{ left: Math.min(hover.x + 14, (wrapRef.current?.clientWidth ?? 600) - 230), top: hover.y + 14 }}>
                <strong>{hover.title}</strong>
                {hover.lines.map(l => <div key={l}>{l}</div>)}
              </div>
            )}
            <div className="funnel-legend">
              <span><i style={{ background: STAGE_COLOR }} />Advanced to next stage</span>
              {funnel.outcomes.filter(o => o.count).map(({ outcome: o }) => <span key={o}><i style={{ background: OUTCOME_COLOR[o] }} />{o}</span>)}
            </div>
            <p className="practice-note">Each app counts at its furthest stage. Percent next to a stage = conversion from the previous stage.</p>
          </div>
        ) : (
          <div className="practice-table-wrap">
            <table className="practice-table funnel-table">
              <thead>
                <tr><th>Stage</th><th>Reached</th><th>% of all</th><th>From previous</th><th>Advanced</th>{OUTCOMES.map(o => <th key={o}>Ended: {o}</th>)}</tr>
              </thead>
              <tbody>
                {funnel.stages.map((s, i) => (
                  <tr key={s.stage}>
                    <td className="nowrap">{s.stage}</td>
                    <td>{s.reached}</td>
                    <td>{pct(s.pctOfTotal)}</td>
                    <td>{i === 0 ? '—' : pct(s.stepRate)}</td>
                    <td>{i === STAGES.length - 1 ? '—' : s.advanced}</td>
                    {OUTCOMES.map(o => <td key={o}>{s.ended[o] || ''}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
