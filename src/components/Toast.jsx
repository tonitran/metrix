// Floating notification (bottom-right). Stays until an action or ✕ is clicked.
// actions: [{ label, onClick, primary? }]
export default function Toast({ title, children, actions = [], onClose }) {
  return (
    <div className="toast" role="status" aria-live="polite">
      <div className="toast-body">
        {title && <strong className="toast-title">{title}</strong>}
        <div className="toast-text">{children}</div>
        {actions.length > 0 && (
          <div className="toast-actions">
            {actions.map(a => (
              <button key={a.label} type="button" className={a.primary ? 'toast-btn toast-btn--primary' : 'toast-btn'} onClick={a.onClick}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {onClose && <button type="button" className="toast-close" aria-label="Dismiss" onClick={onClose}>×</button>}
    </div>
  );
}
