import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toLocalISODate } from '../lib/utils';

const BAR_W = 14;
const BAR_GAP = 3;
const CHART_H = 120;
const PADDING = { top: 16, bottom: 36, left: 40, right: 16 };
const WEEK_BAND = 26; // extra headroom for per-week totals when `showWeeks` is on

// ISO date of the Monday starting the Mon–Sun week that contains `iso`
function weekStartOf(iso) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toLocalISODate(d);
}

// Generic per-day bar chart. Defaults are for job applications; pass `items`,
// `getLabel`, `title` and `noun` to chart anything with a `date` (YYYY-MM-DD).
// `getValue` sets what each item adds to its day's bar height (default: 1 per item);
// `valueUnit` names that value in the tooltip when it isn't a plain count.
// Tooltip is portaled to <body> with fixed positioning so the scroll
// container's overflow can't clip it. Anchor to the hovered mark's viewport
// rect and clamp horizontally so it never runs off-screen.
const TOOLTIP_HALF_W = 130;
function anchorAbove(el) {
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const x = Math.min(Math.max(cx, TOOLTIP_HALF_W + 8), window.innerWidth - TOOLTIP_HALF_W - 8);
  return { x, y: r.top - 8 };
}

export default function TimelineChart({
  applications,
  items = applications,
  getLabel = (app) => app.company,
  title = 'Applications per Day',
  noun = 'application',
  getValue = () => 1,
  valueUnit = null,
  className = '',
  showWeeks = false,
}) {
  const scrollRef = useRef(null);
  const [tooltip, setTooltip] = useState(null);
  const [expanded, setExpanded] = useState(false);

  const days = useMemo(() => {
    // Build map of date → item labels
    const map = {};
    const values = {};
    for (const item of items) {
      if (!item.date) continue;
      if (!map[item.date]) map[item.date] = [];
      map[item.date].push(getLabel(item));
      values[item.date] = (values[item.date] ?? 0) + (Number(getValue(item)) || 0);
    }

    const appDates = Object.keys(map).sort();
    if (appDates.length === 0) return [];

    // Fill every calendar day from first application through today
    const start = new Date(appDates[0] + 'T00:00:00');
    const lastApp = new Date(appDates[appDates.length - 1] + 'T00:00:00');
    const today = new Date(toLocalISODate() + 'T00:00:00');
    const end   = lastApp > today ? lastApp : today;
    const result = [];

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const iso = toLocalISODate(d);
      result.push({
        date: iso,
        count: map[iso]?.length ?? 0,
        value: values[iso] ?? 0,
        companies: map[iso] ?? [],
      });
    }
    return result;
  }, [items]);

  // Only the last month is shown unless the timeline is expanded
  const cutoff = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return toLocalISODate(d);
  }, []);
  const hiddenCount = days.filter(d => d.date < cutoff).length;
  const visibleDays = expanded ? days : days.filter(d => d.date >= cutoff);

  // Scroll all the way right (most recent) on load and whenever the range changes
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    const raf = requestAnimationFrame(() => { el.scrollLeft = el.scrollWidth; });
    return () => cancelAnimationFrame(raf);
  }, [visibleDays.length, expanded]);

  if (days.length === 0) return null;

  // Week totals use the full history so a week cut off by the "last month"
  // window still shows its real total.
  const weekTotals = {};
  if (showWeeks) {
    for (const day of days) {
      const wk = weekStartOf(day.date);
      weekTotals[wk] = (weekTotals[wk] ?? 0) + day.value;
    }
  }
  // Contiguous runs of visible days that share a Mon–Sun week
  const weekGroups = [];
  const currentWeek = weekStartOf(toLocalISODate());
  if (showWeeks) {
    visibleDays.forEach((day, i) => {
      const wk = weekStartOf(day.date);
      const last = weekGroups[weekGroups.length - 1];
      if (last && last.key === wk) last.end = i;
      else weekGroups.push({ key: wk, start: i, end: i });
    });
  }

  const padTop     = PADDING.top + (showWeeks ? WEEK_BAND : 0);
  const activeDays = visibleDays.filter(d => d.count > 0).length;
  const zeroDays   = visibleDays.length - activeDays;
  const maxCount   = Math.max(1, ...visibleDays.map(d => d.value));
  const innerH     = CHART_H - PADDING.top - PADDING.bottom;
  const innerW     = visibleDays.length * (BAR_W + BAR_GAP) - BAR_GAP;
  const svgW       = innerW + PADDING.left + PADDING.right;
  const svgH       = CHART_H + (showWeeks ? WEEK_BAND : 0);

  const barHeight = (count) => Math.max(3, (count / maxCount) * innerH);
  const barY      = (count) => padTop + innerH - barHeight(count);

  const yTicks = maxCount <= 4
    ? Array.from({ length: maxCount }, (_, i) => i + 1)
    : [1, Math.round(maxCount / 2), maxCount];

  return (
    <div className={`timeline-section ${className}`}>
      <div className="timeline-header">
        <span className="timeline-title">{title}</span>
        <span className="timeline-total">
          {activeDays} active · <span className="timeline-zero">{zeroDays} missed</span>
          {!expanded && ' · last month'}
        </span>
        {hiddenCount > 0 && (
          <button className="timeline-expand" onClick={() => { setTooltip(null); setExpanded(e => !e); }}>
            {expanded ? 'Show last month only' : `Show full history (+${hiddenCount} days)`}
          </button>
        )}
      </div>
      <div className="timeline-scroll" ref={scrollRef} onScroll={() => setTooltip(null)}>
        <svg width={svgW} height={svgH} style={{ display: 'block', overflow: 'visible' }}>
          {/* Week grouping: alternating bands, dividers and weekly totals */}
          {weekGroups.map((g, gi) => {
            const x0 = PADDING.left + g.start * (BAR_W + BAR_GAP) - BAR_GAP / 2;
            const x1 = PADDING.left + g.end * (BAR_W + BAR_GAP) + BAR_W + BAR_GAP / 2;
            const w = x1 - x0;
            const total = weekTotals[g.key] ?? 0;
            const span = g.end - g.start + 1;
            const isCurrent = g.key === currentWeek;
            const wkLabel = new Date(g.key + 'T00:00:00')
              .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            return (
              <g key={g.key}>
                {gi % 2 === 1 && (
                  <rect x={x0} y={padTop - WEEK_BAND + 2} width={w}
                    height={innerH + WEEK_BAND - 2} fill="#f8fafc" />
                )}
                {gi > 0 && (
                  <line x1={x0} y1={padTop - WEEK_BAND + 2} x2={x0} y2={padTop + innerH + 5}
                    stroke="#cbd5e1" strokeWidth={1} strokeDasharray="3 3" />
                )}
                {/* Sits above the band's tallest bar value label so they never overlap */}
                <text x={x0 + w / 2} y={padTop - WEEK_BAND + 11}
                  textAnchor="middle" fontSize={9} fill={total > 0 ? '#4f46e5' : '#94a3b8'}>
                  {(span >= 4 || isCurrent) && (
                    <tspan fill="#94a3b8">{wkLabel} · </tspan>
                  )}
                  <tspan fontWeight="700">{total}</tspan>
                </text>
              </g>
            );
          })}

          {/* Y-axis gridlines + labels */}
          {yTicks.map(tick => {
            const y = padTop + innerH - (tick / maxCount) * innerH;
            return (
              <g key={tick}>
                <line x1={PADDING.left} y1={y} x2={PADDING.left + innerW} y2={y}
                  stroke="#e2e8f0" strokeWidth={1} />
                <text x={PADDING.left - 6} y={y + 4}
                  textAnchor="end" fontSize={10} fill="#94a3b8">{tick}</text>
              </g>
            );
          })}

          {/* Baseline */}
          <line x1={PADDING.left} y1={padTop + innerH}
            x2={PADDING.left + innerW} y2={padTop + innerH}
            stroke="#cbd5e1" strokeWidth={1} />

          {/* Bars */}
          {visibleDays.map((day, i) => {
            const x = PADDING.left + i * (BAR_W + BAR_GAP);
            const d = new Date(day.date + 'T00:00:00');
            const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            const isMonthStart = d.getDate() === 1 || i === 0;
            const monthLabel = d.toLocaleDateString('en-US', { month: 'short' });

            return (
              <g key={day.date}>
                {day.count > 0 ? (
                  <>
                    <rect
                      x={x} y={barY(day.value)}
                      width={BAR_W} height={barHeight(day.value)}
                      rx={3} fill="#6366f1" opacity={0.85}
                      style={{ cursor: 'pointer', transition: 'opacity 0.1s' }}
                      onMouseEnter={e => {
                        e.target.setAttribute('opacity', '1');
                        setTooltip({
                          ...anchorAbove(e.currentTarget),
                          label, count: day.count, value: day.value, companies: day.companies,
                        });
                      }}
                      onMouseLeave={e => {
                        e.target.setAttribute('opacity', '0.85');
                        setTooltip(null);
                      }}
                    />
                    <text x={x + BAR_W / 2} y={barY(day.value) - 3}
                      textAnchor="middle" fontSize={9} fontWeight="600" fill="#6366f1">
                      {day.value}
                    </text>
                  </>
                ) : (
                  /* Zero day — faint dot at baseline */
                  <circle
                    cx={x + BAR_W / 2} cy={padTop + innerH}
                    r={2} fill="#e2e8f0"
                    style={{ cursor: 'default' }}
                    onMouseEnter={e => {
                      setTooltip({
                        ...anchorAbove(e.currentTarget),
                        label, count: 0, companies: [],
                      });
                    }}
                    onMouseLeave={() => setTooltip(null)}
                  />
                )}

                {/* Month-start label */}
                {isMonthStart && (
                  <>
                    <line x1={x + BAR_W / 2} y1={padTop + innerH}
                      x2={x + BAR_W / 2} y2={padTop + innerH + 5}
                      stroke="#cbd5e1" strokeWidth={1} />
                    <text x={x + BAR_W / 2} y={padTop + innerH + 16}
                      textAnchor="middle" fontSize={9} fill="#64748b" fontWeight="600">
                      {monthLabel}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {tooltip && createPortal(
        <div className="timeline-tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
          <div className="tt-date">{tooltip.label}</div>
          {tooltip.count > 0 ? (
            <>
              <div className="tt-count">
                {valueUnit && `${tooltip.value} ${valueUnit} · `}
                {tooltip.count} {noun}{tooltip.count !== 1 ? 's' : ''}
              </div>
              <div className="tt-companies">{tooltip.companies.join(', ')}</div>
            </>
          ) : (
            <div className="tt-zero">No {noun}s</div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
