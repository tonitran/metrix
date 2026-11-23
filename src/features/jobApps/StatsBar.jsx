import { STAGES, STAGE_COLORS } from '../../lib/constants';

export default function StatsBar({ applications }) {
  const total = applications.length;
  const active = applications.filter(a => ['Active', 'Upcoming', 'Pending Results', 'Offer Received'].includes(a.status)).length;
  const failed = applications.filter(a => ['Failed', 'Ghosted', 'Withdrawn'].includes(a.status)).length;
  const responseRate = total > 0 ? Math.round(((total - failed) / total) * 100) : 0;

  const stageCounts = STAGES.map(stage => ({
    stage,
    count: applications.filter(a => a.stage === stage).length,
    activeCount: applications.filter(a => a.stage === stage && ['Active', 'Upcoming', 'Pending Results', 'Offer Received'].includes(a.status)).length,
  }));

  return (
    <div className="stats-bar">
      <div className="stats-summary">
        <div className="stat-item">
          <span className="stat-value">{total}</span>
          <span className="stat-label">Total</span>
        </div>
        <div className="stat-item stat-item--active">
          <span className="stat-value">{active}</span>
          <span className="stat-label">Active</span>
        </div>
        <div className="stat-item stat-item--fail">
          <span className="stat-value">{failed}</span>
          <span className="stat-label">Rejected</span>
        </div>
        <div className="stat-item stat-item--rate">
          <span className="stat-value">{responseRate}%</span>
          <span className="stat-label">Response Rate</span>
        </div>
      </div>

      <div className="stats-funnel">
        {stageCounts.map(({ stage, count, activeCount }) => {
          const color = STAGE_COLORS[stage];
          const pct = total > 0 ? Math.max(4, (count / total) * 100) : 4;
          return (
            <div key={stage} className="funnel-segment">
              <div
                className="funnel-bar"
                style={{
                  width: `${pct}%`,
                  minWidth: '32px',
                  backgroundColor: color.bg,
                  borderColor: color.border,
                  color: color.text,
                }}
              >
                <span className="funnel-count">{count}</span>
              </div>
              <span className="funnel-label" style={{ color: color.text }}>{stage}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
