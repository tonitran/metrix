import { useEffect, useState } from 'react';

/**
 * Click-to-edit table cell (shared by Algorithms and Cardio).
 * - `spec`: { input: 'text' | 'number' | 'date' | 'select' | 'textarea', options?, labels? }
 *   (`labels` optionally maps a select option value to its display text).
 * - `text`: the editor's starting value; `inputProps`: extra props for the input (list, placeholder, min, …).
 * Enter / blur saves (Shift+Enter = newline in a textarea), Escape cancels. Selects save as soon as a choice is made.
 */
export default function EditableCell({ spec, text, editing, onEdit, onSave, onCancel, className = '', inputProps, children }) {
  const [draft, setDraft] = useState('');
  useEffect(() => { if (editing) setDraft(text ?? ''); }, [editing, text]);

  if (!editing) {
    return (
      <td className={`practice-editable ${className}`} title="Click to edit" onClick={onEdit}>
        {children}
      </td>
    );
  }
  const commit = (value = draft) => onSave(value);
  const keys = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
    if (e.key === 'Enter' && !(spec.input === 'textarea' && e.shiftKey)) { e.preventDefault(); commit(); }
  };
  const common = { autoFocus: true, className: 'practice-cell-input', value: draft, onKeyDown: keys, onBlur: () => commit() };
  return (
    <td className={`practice-editing ${className}`}>
      {spec.input === 'select' ? (
        // Blur only cancels here: a stale draft must not overwrite the value just picked.
        <select {...common} onBlur={onCancel} onChange={e => { setDraft(e.target.value); commit(e.target.value); }}>
          {spec.options.map(o => <option key={o} value={o}>{spec.labels?.[o] ?? (o || '—')}</option>)}
        </select>
      ) : spec.input === 'textarea' ? (
        <textarea {...common} rows={3} onChange={e => setDraft(e.target.value)} />
      ) : (
        <input
          {...common}
          type={spec.input === 'number' ? 'number' : spec.input === 'date' ? 'date' : 'text'}
          min={spec.input === 'number' ? 0 : undefined}
          onFocus={e => spec.input === 'text' && e.target.select()}
          onChange={e => setDraft(e.target.value)}
          {...inputProps}
        />
      )}
    </td>
  );
}
