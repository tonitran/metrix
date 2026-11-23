import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toLocalISODate } from '../../lib/utils';
import { weeklyEarnings, dailyEarnings, mondayOf } from './wallet';

// RP over time: one bar per week (click/Enter to drill into that week's days).
// Single series in the app primary, so no legend; text stays in ink colors.
const BAR = '#6366f1';
const SLOT = 44, BAR_W = 26, H = 170, PAD = { top: 22, right: 12, bottom: 30, left: 40 };

const fmtShort = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const fmtLong = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const fmtDay = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const weekday = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short' });

// Round the axis max up to a friendly number (1, 2, 5 × 10ⁿ).
function niceMax(v) {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].map(m => m * p).find(m => m >= v);
}

// Bar with rounded top corners, anchored flat on the baseline.
function barPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export default function PointsTimeline({ ledger }) {
  const today = toLocalISODate();
  const [week, setWeek] = useState(null);            // null = weekly view; else Monday ISO being drilled into
  const [measure, setMeasure] = useState('earned');  // 'earned' | 'total'
  const [mode, setMode] = useState('chart');         // 'chart' | 'table'
  const [hover, setHover] = useState(null);          // { i, x, y }
  const scrollRef = useRef(null);
  const wrapRef = useRef(null);

  const weeks = useMemo(() => weeklyEarnings(ledger, today), [ledger, today]);
  const rows = useMemo(() => (week
    ? dailyEarnings(ledger, week).map(r => ({ ...r, key: r.date, label: weekday(r.date), sub: fmtShort(r.date).split(' ')[1], current: r.date === today }))
    : weeks.map(r => ({ ...r, key: r.week, label: fmtShort(r.week), current: r.week === mondayOf(today) }))
  ), [week, weeks, ledger, today]);

  // Weekly view opens scrolled to the latest weeks.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
  }, [week, mode, rows.length]);

  if (!weeks.length) {
    return (
      <div className="pt-panel">
        <p className="pt-empty">No RP yet. Add some with <b>+ Add RP</b> and your weekly progress will chart here 📈</p>
      </div>
    );
  }

  const value = (r) => (measure === 'earned' ? r.earned : r.total);
  const max = niceMax(Math.max(...rows.map(value)));
  const innerH = H - PAD.top - PAD.bottom;
  const y = (v) => PAD.top + innerH - (v / max) * innerH;
  const width = PAD.left + rows.length * SLOT + PAD.right;
  const labelEvery = week ? 1 : Math.ceil(rows.length / 16) || 1;
  const weekIdx = week ? weeks.findIndex(w => w.week === week) : -1;
  const drill = (r) => { if (!week) { setWeek(r.week); setHover(null); } };
  const measureLabel = measure === 'earned' ? 'RP earned' : 'All-time RP';

  const show = (e, i) => {
    const b = e.currentTarget.getBoundingClientRect();
    const w = wrapRef.current.getBoundingClientRect();
    // Beside the bar (flipped left near the right edge), never above the chart area.
    const right = b.right - w.left + 8;
    const x = right + 190 > w.width ? b.left - w.left - 198 : right;
    const chartTop = scrollRef.current ? scrollRef.current.getBoundingClientRect().top - w.top : 0;
    setHover({ i, x: Math.max(0, x), y: chartTop + 4 });
  };
  const hv = hover && rows[hover.i];

  return (
    <div className="pt-panel" ref={wrapRef}>
      <div className="pt-toolbar">
        {week ? (
          <div className="pt-crumbs">
            <button className="pt-link" onClick={() => { setWeek(null); setHover(null); }}>‹ All weeks</button>
            <span className="pt-title">Week of {fmtLong(week)}</span>
            <button className="pt-step" disabled={weekIdx <= 0} onClick={() => setWeek(weeks[weekIdx - 1].week)} aria-label="Previous week">‹</button>
            <button className="pt-step" disabled={weekIdx >= weeks.length - 1} onClick={() => setWeek(weeks[weekIdx + 1].week)} aria-label="Next week">›</button>
          </div>
        ) : (
          <span className="pt-title">RP per week <span className="pt-hint">· click a week for its days</span></span>
        )}
        <div className="pt-controls">
          <div className="view-toggle chart-sort" role="group" aria-label="Measure">
            <button className={measure === 'earned' ? 'active' : ''} onClick={() => setMeasure('earned')}>Earned</button>
            <button className={measure === 'total' ? 'active' : ''} onClick={() => setMeasure('total')}>All-time total</button>
          </div>
          <div className="view-toggle chart-sort" role="group" aria-label="View">
            <button className={mode === 'chart' ? 'active' : ''} onClick={() => setMode('chart')}>Chart</button>
            <button className={mode === 'table' ? 'active' : ''} onClick={() => setMode('table')}>Table</button>
          </div>
        </div>
      </div>

      {mode === 'chart' ? (
        <div className="pt-scroll" ref={scrollRef} onMouseLeave={() => setHover(null)}>
          <svg width={width} height={H} role="img" aria-label={`${measureLabel} ${week ? `per day, week of ${fmtLong(week)}` : 'per week'}`}>
            {[0, 0.5, 1].map(f => (
              <g key={f}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(max * f)} y2={y(max * f)} className="pt-grid" />
                <text x={PAD.left - 8} y={y(max * f) + 4} className="pt-axis" textAnchor="end">{Math.round(max * f)}</text>
              </g>
            ))}
            {rows.map((r, i) => {
              const v = value(r);
              const x = PAD.left + i * SLOT + (SLOT - BAR_W) / 2;
              const h = Math.max(0, y(0) - y(v));
              const showLabel = v > 0 && (rows.length <= 16 || hover?.i === i || i === rows.length - 1);
              return (
                <g
                  key={r.key}
                  className={'pt-bar' + (week ? '' : ' pt-bar--drill') + (hover && hover.i !== i ? ' pt-bar--dim' : '')}
                  tabIndex={0} role={week ? 'img' : 'button'}
                  aria-label={`${week ? fmtDay(r.date) : `Week of ${fmtShort(r.week)}`}: ${v} ${measureLabel}`}
                  onMouseMove={e => show(e, i)} onFocus={e => show(e, i)} onBlur={() => setHover(null)}
                  onClick={() => drill(r)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drill(r); } }}
                >
                  {/* generous invisible hit target */}
                  <rect x={PAD.left + i * SLOT} y={PAD.top} width={SLOT} height={innerH} fill="transparent" />
                  {h > 0 && <path d={barPath(x, y(v), BAR_W, h)} fill={BAR} />}
                  {showLabel && <text x={x + BAR_W / 2} y={y(v) - 5} textAnchor="middle" className="pt-value">{v}</text>}
                  {i % labelEvery === 0 && (
                    <text x={x + BAR_W / 2} y={H - PAD.bottom + 14} textAnchor="middle" className={'pt-axis' + (r.current ? ' pt-axis--current' : '')}>
                      {r.label}
                    </text>
                  )}
                  {week && <text x={x + BAR_W / 2} y={H - PAD.bottom + 26} textAnchor="middle" className="pt-axis pt-axis--sub">{r.sub}</text>}
                </g>
              );
            })}
            <line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} className="pt-baseline" />
          </svg>
        </div>
      ) : (
        <div className="practice-table-wrap">
          <table className="practice-table pt-table">
            <thead><tr><th>{week ? 'Day' : 'Week of'}</th><th>Earned</th><th>Spent</th><th>All-time total</th></tr></thead>
            <tbody>
              {[...rows].reverse().map(r => (
                <tr key={r.key} className={week ? '' : 'pt-row--drill'} onClick={() => drill(r)}>
                  <td className="nowrap">{week ? fmtDay(r.date) : fmtLong(r.week)}{r.current && <span className="pt-now">now</span>}</td>
                  <td>{r.earned}</td><td>{r.spent || ''}</td><td>{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === 'chart' && hv && (
        <div className="funnel-tooltip pt-tooltip" style={{ left: hover.x, top: hover.y }}>
          <strong>{week ? fmtDay(hv.date) : `Week of ${fmtLong(hv.week)}`}</strong>
          <div>Earned: {hv.earned} RP</div>
          {hv.spent > 0 && <div>Spent: {hv.spent} RP</div>}
          <div>All-time total: {hv.total} RP</div>
          {!week && <div className="pt-tooltip-hint">Click to see days</div>}
        </div>
      )}
    </div>
  );
}
