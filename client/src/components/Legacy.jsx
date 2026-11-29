import React, { useEffect, useRef, useState } from 'react';

export function TitleStrip({ title, onClose }) {
  return <header className="title-strip">
    <span>{title}</span>
    <button className="close-button" onClick={onClose}>✕ Close</button>
  </header>;
}

export function BlockCaption({ children, teal = false }) {
  return <div className={teal ? 'block-caption teal' : 'block-caption'}>{children}</div>;
}

export function Toolbar({ actions = [] }) {
  const icons = {
    Insert: '＋', Save: '▣', Delete: '×', First: '⏮', Prev: '◀',
    Next: '▶', Last: '⏭', Print: '▤', Find: '⌕'
  };
  return <nav className="toolbar" aria-label="Actions">
    {actions.map(action => <button
      key={typeof action === 'string' ? action : action.label}
      type="button"
      title={typeof action === 'string' ? action : action.label}
      disabled={typeof action === 'object' && action.disabled}
      onClick={typeof action === 'string' ? undefined : action.onClick}
      data-action={typeof action === 'string' ? action : action.label}
    >
      <span aria-hidden="true">{icons[typeof action === 'string' ? action : action.label]}</span>
    </button>)}
  </nav>;
}

export function LegacyGrid({
  columns, rows, selected, onSelect, onChange, fillers = 8
}) {
  const refs = useRef({});
  function cellKey(rowIndex, columnIndex) { return `${rowIndex}-${columnIndex}`; }
  function move(event, rowIndex, columnIndex) {
    if (event.key === 'Enter' || event.key === 'Tab') {
      const nextRow = event.shiftKey && event.key === 'Enter'
        ? Math.max(0, rowIndex - 1) : rowIndex;
      const nextColumn = event.shiftKey
        ? Math.max(0, columnIndex - 1)
        : Math.min(columns.length - 1, columnIndex + 1);
      const next = refs.current[cellKey(nextRow, nextColumn)];
      if (next) { event.preventDefault(); next.focus(); }
      if (event.key === 'Enter' && !event.shiftKey && rowIndex === rows.length - 1) {
        onSelect(rows.length);
      }
    }
  }
  const displayed = rows.slice();
  while (displayed.length < Math.max(rows.length + fillers, 8)) displayed.push(null);

  return <div className="legacy-grid-wrap">
    <table className="legacy-grid">
      <thead><tr>
        <th className="row-selector"></th>
        {columns.map(column => <th key={column.key} style={{ width: column.width }}>{column.title}</th>)}
      </tr></thead>
      <tbody>
        {displayed.map((row, rowIndex) => <tr
          key={row ? row.id || `new-${rowIndex}` : `empty-${rowIndex}`}
          className={row && selected === rowIndex ? 'selected' : ''}
          onClick={() => row && onSelect(rowIndex)}
        >
          <td className="row-selector">{row && selected === rowIndex ? '▶' : ''}</td>
          {columns.map((column, columnIndex) => {
            if (!row) return <td key={column.key} className={column.readOnly ? 'readonly' : ''}></td>;
            const value = row[column.key] ?? '';
            return <td key={column.key} className={column.readOnly ? 'readonly' : ''}>
              {column.readOnly
                ? value
                : <input
                    ref={element => { if (element) refs.current[cellKey(rowIndex, columnIndex)] = element; }}
                    type={column.type === 'number' ? 'number' : 'text'}
                    step={column.type === 'number' ? '0.001' : undefined}
                    value={value}
                    onChange={event => onChange(rowIndex, column.key, event.target.value)}
                    onKeyDown={event => move(event, rowIndex, columnIndex)}
                  />}
            </td>;
          })}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

export function FindPopup({ title = 'Field', rows = [], value = '', onValue, onFind, onOk, onCancel }) {
  useEffect(() => {
    const close = event => { if (event.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onCancel]);
  return <div className="modal-shade">
    <div className="find-popup" role="dialog" aria-label={title}>
      <div className="popup-title">{title}</div>
      <label>Find:
        <input autoFocus value={value} onChange={event => onValue(event.target.value)} />
      </label>
      <select size="8" onChange={event => onFind(event.target.value)} onDoubleClick={onOk}>
        {rows.map(row => <option key={row.id} value={row.id}>{row.name}{row.code ? ` / ${row.code}` : ''}</option>)}
      </select>
      <div className="popup-actions">
        <button type="button" onClick={() => onFind(value)}>Find</button>
        <button type="button" onClick={onOk}>OK</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  </div>;
}

export function MessageBox({ message, close, type = 'info', confirmation = false, onYes, onNo }) {
  if (!message) return null;
  useEffect(() => {
    const closeOnEscape = event => { if (event.key === 'Escape') close?.(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [close]);
  return <div className="modal-shade">
    <div className="message-box" role="dialog">
      <div className="popup-title">Forms</div>
      <div className="message-content">
        <span className={`message-icon ${type}`} aria-hidden="true">
          {type === 'warning' ? '!' : type === 'question' ? '?' : 'i'}
        </span>
        <p>{message}</p>
      </div>
      <div className="popup-actions">
        {confirmation
          ? <>
              <button type="button" onClick={onYes}>Yes</button>
              <button type="button" onClick={onNo}>No</button>
            </>
          : <button type="button" onClick={close}>OK</button>}
      </div>
    </div>
  </div>;
}

export function PasswordDialog({ title = 'WINDOW1', onOk, onCancel, onChangePassword, changeMode = false }) {
  const [password, setPassword] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  useEffect(() => {
    const close = event => { if (event.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onCancel]);
  return <div className="modal-shade">
    <div className="password-dialog" role="dialog" aria-label={title}>
      <div className="popup-title">{title}</div>
      {changeMode
        ? <div className="password-fields">
            <label>Old Password<input autoFocus type="password" value={oldPassword} onChange={e => setOldPassword(e.target.value)} /></label>
            <label>New Password<input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} /></label>
            <label>Confirm Password<input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} /></label>
          </div>
        : <label>Enter Password
            <input
              autoFocus
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') onOk(password); }}
            />
          </label>}
      <div className="popup-actions">
        {changeMode
          ? <button type="button" onClick={() => onChangePassword({ oldPassword, newPassword, confirmPassword })}>Ok</button>
          : <button type="button" onClick={() => onOk(password)}>Ok</button>}
        <button type="button" onClick={onCancel}>Cancel</button>
        {!changeMode && <button type="button" onClick={onChangePassword}>Change Password</button>}
      </div>
    </div>
  </div>;
}
