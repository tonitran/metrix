import { useMemo, useState } from 'react';
import { COMPANY_SIZES } from '../../lib/constants';
import { toLocalISODate } from '../../lib/utils';

const RANGES = [
  { label: '7d', days: 7 },
  { label: '30d', days: 30 },
  { label: '90d', days: 90 },
  { label: '6mo', days: 182 },
  { label: '1y', days: 365 },
  { label: 'All', days: null },
];

// Share of applications by company size within a trailing window of days.
export default function CompanySizeChart({ applications }) {
  const [days, setDays] = useState(30);
  const [hovered, setHovered] = useState(null);

  const { rows, total } = useMemo(() => {
    let cutoff = null;
    if (days != null) {
      const d = new Date();
      d.setDate(d.getDate() - (days - 1)); // window includes today
      cutoff = toLocalISODate(d);
    }
    const inRange = applications.filter(a => a.date && (!cutoff || a.date >= cutoff));
    const rows = COMPANY_SIZES.map(size => {
      const apps = inRange.filter(a => (COMPANY_SIZES.includes(a.size) ? a.size : 'Unknown') === size);
      return { size, count: apps.length, companies: apps.map(a => a.company) };
    });
    return { rows, total: inRange.length };
  }, [applications, days]);

  const maxPct = Math.max(1, ...rows.map(r => (total ? (r.count / total) * 100 : 0)));

  return (
    <div className="size-chart">
      <div className="timeline-header">
        <span className="timeline-title">Company Size Mix</span>
        <span className="timeline-total">
          {total} application{total !== 1 ? 's' : ''} {days != null ? `in the last ${days} days` : 'all time'}
        </span>
        <div className="status-filter-group size-chart-range" role="group" aria-label="Date range">
          {RANGES.map(r => (
            <button
              key={r.label}
              className={`status-filter-btn${days === r.days ? ' active' : ''}`}
              onClick={() => setDays(r.days)}
            >{r.label}</button>
          ))}
          <label className="size-chart-custom" title="Custom number of days">
            <input
              type="number"
              min={1}
              value={days ?? ''}
              placeholder="days"
              onChange={e => {
                const n = parseInt(e.target.value, 10);
                setDays(Number.isFinite(n) && n > 0 ? n : null);
              }}
              aria-label="Custom number of days"
            />
            d
          </label>
        </div>
      </div>

      {total === 0 ? (
        <div className="size-chart-empty">No applications in this range</div>
      ) : (
        <div className="size-chart-rows">
          {rows.map(r => {
            const pct = (r.count / total) * 100;
            const isUnknown = r.size === 'Unknown';
            return (
              <div
                key={r.size}
                className="size-chart-row"
                onMouseEnter={() => setHovered(r.size)}
                onMouseLeave={() => setHovered(null)}
              >
                <span className="size-chart-label">{r.size}</span>
                <div className="size-chart-track">
                  {r.count > 0 && (
                    <div
                      className={`size-chart-bar${isUnknown ? ' size-chart-bar--unknown' : ''}`}
                      style={{ width: `${(pct / maxPct) * 100}%` }}
                    />
                  )}
                </div>
                <span className="size-chart-value">
                  <strong>{Math.round(pct)}%</strong> <span className="size-chart-count">· {r.count}</span>
                </span>
                {hovered === r.size && r.count > 0 && (
                  <div className="size-chart-tooltip">
                    <div className="tt-date">{r.size} · {r.count} of {total}</div>
                    <div className="tt-companies">
                      {r.companies.slice(0, 15).join(', ')}
                      {r.companies.length > 15 && ` +${r.companies.length - 15} more`}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
