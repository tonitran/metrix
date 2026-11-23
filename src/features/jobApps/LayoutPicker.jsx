// Pipeline | Table | Funnel picker for the Applications view (state lives in App.jsx).
export const LAYOUTS = [['pipeline', 'Pipeline'], ['table', 'Table'], ['funnel', 'Funnel']];

export default function LayoutPicker({ layout, onChange }) {
  return (
    <div className="view-toggle layout-picker" role="group" aria-label="Applications layout">
      {LAYOUTS.map(([id, label]) => (
        <button key={id} className={layout === id ? 'active' : ''} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}
