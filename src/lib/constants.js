// Job-app constants. Code lives in src/ (watched, HMR works); data/ is autosaved and
// watch-ignored, so never put constants there.

export const STAGES = ['Applied', 'Screening', 'Technical', 'Full Loop', 'Offer'];

export const STAGE_COLORS = {
  'Applied':    { bg: '#fef3c7', border: '#f59e0b', text: '#92400e' },
  'Screening':  { bg: '#fde68a', border: '#d97706', text: '#78350f' },
  'Technical':  { bg: '#fee2e2', border: '#ef4444', text: '#7f1d1d' },
  'Full Loop':  { bg: '#ede9fe', border: '#8b5cf6', text: '#4c1d95' },
  'Offer':      { bg: '#dcfce7', border: '#22c55e', text: '#14532d' },
};

export const STATUS_OPTIONS = ['Active', 'Upcoming', 'Pending Results', 'Failed', 'Ghosted', 'Withdrawn', 'Offer Received'];

export const RESUME_OPTIONS = ['resume-a', 'resume-b', 'resume-a-relocation', 'resume-b-relocation', 'not-given'];

// Local-time YYYY-MM-DD (toISOString would use UTC and can be off by a day)
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const COMPANY_SIZES = ['Startup (<50)', 'Small (50-200)', 'Mid (200-1000)', 'Large (1000-5000)', 'Enterprise (5000+)', 'Unknown'];
