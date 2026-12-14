import React, { useEffect, useRef, useState } from 'react';
import useArrowNav from './useArrowNav.js';

const iconPaths = {
  New: <><path d="M12 5v14M5 12h14" /></>,
  Save: <><path d="M5 4h12l3 3v13H4V4z" /><path d="M8 4v6h8V4M8 20v-7h8v7" /></>,
  Delete: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  First: <><path d="M5 5v14M19 6l-7 6 7 6z" /></>,
  Prev: <path d="m16 5-7 7 7 7z" />,
  Next: <path d="m8 5 7 7-7 7z" />,
  Last: <><path d="M19 5v14M5 6l7 6-7 6z" /></>,
  Find: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
  Print: <><path d="M6 8V3h12v5M6 17H4V9h16v8h-2" /><path d="M6 14h12v7H6zM17 11h1" /></>
};

const actionNames = {
  Insert: 'New',
  New: 'New',
  Save: 'Save',
  Delete: 'Delete',
  First: 'First',
  Prev: 'Prev',
  Next: 'Next',
  Last: 'Last',
  Find: 'Find',
  Print: 'Print'
};

const shortcuts = { New: 'Ctrl+N', Save: 'Ctrl+S', Delete: 'Del' };

function useDialogKeys(rootRef, onEscape, active = true) {
  useArrowNav(rootRef, { onEscape, active, autoFocus: active });
}

export function TitleStrip({ title, onClose, dirty = false }) {
  return <header className="title-strip">
    <span>{title}{dirty && <span className="dirty-indicator" title="Unsaved changes"> ●</span>}</span>
    <button className="close-button" title="Close (Esc)" aria-label="Close (Esc)" onClick={onClose}>✕ Close</button>
  </header>;
}

export function BlockCaption({ children, teal = false }) {
  return <div className={teal ? 'block-caption teal' : 'block-caption'}>{children}</div>;
}

export function Toolbar({ actions = [], busy = false }) {
  let priorGroup = '';
  return <nav className="toolbar" aria-label="Actions">
    {actions.map(action => {
      const sourceName = typeof action === 'string' ? action : action.label;
      const name = actionNames[sourceName] || sourceName;
      const group = ['New', 'Save', 'Delete'].includes(name) ? 'edit'
        : ['First', 'Prev', 'Next', 'Last'].includes(name) ? 'navigation' : 'other';
      const separator = priorGroup && priorGroup !== group;
      priorGroup = group;
      const title = `${name}${shortcuts[name] ? ` (${shortcuts[name]})` : ''}`;
      const disabled = busy || (typeof action === 'object' && action.disabled);
      return <React.Fragment key={sourceName}>
        {separator && <span className="toolbar-separator" aria-hidden="true" />}
        <button
          type="button"
          className={`toolbar-button ${name === 'Print Several…' ? 'toolbar-print-several' : ''} ${name === 'Save' ? 'primary' : ''} ${name === 'Delete' ? 'danger' : ''} ${typeof action === 'object' && action.changed && name === 'Save' ? 'save-pulse' : ''}`}
          title={title}
          aria-label={name}
          disabled={disabled}
          onClick={typeof action === 'string' ? undefined : action.onClick}
          data-action={name}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">{iconPaths[name] || null}</svg>
          <span>{name}</span>
        </button>
      </React.Fragment>;
    })}
  </nav>;
}

export function FindPopup({
  title = 'Field', rows = [], value = '%', onValue,
  onFind, onOk, onCancel
}) {
  const rootRef = useRef(null);
  const [selected, setSelected] = useState('');
  const query = value === '%' ? '' : value.toLowerCase();
  const filtered = rows.filter(row => !query ||
    String(row.name || '').toLowerCase().includes(query) ||
    String(row.code || '').toLowerCase().includes(query));
  const complete = () => onOk?.(selected);
  useDialogKeys(rootRef, onCancel);
  useEffect(() => {
    if (!selected && filtered.length) setSelected(String(filtered[0].id));
    else if (selected && !filtered.some(row => String(row.id) === selected)) {
      setSelected(filtered.length ? String(filtered[0].id) : '');
    }
  }, [filtered, selected]);

  return <div className="modal-shade" onMouseDown={event => {
    if (event.target === event.currentTarget) onCancel?.();
  }}>
    <div className="find-popup" role="dialog" aria-modal="true" aria-label={title} ref={rootRef}>
      <div className="popup-title">{title}</div>
      <label>Find:
        <input autoFocus value={value} onChange={event => onValue(event.target.value)}
          onFocus={event => event.target.select()}
          onKeyDown={event => {
            if (event.shiftKey && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            if (event.key === 'ArrowDown' && filtered.length) {
              event.preventDefault();
              setSelected(String(filtered[0].id));
              rootRef.current?.querySelector('select')?.focus();
            } else if (event.key === 'Enter' && filtered.length) {
              event.preventDefault();
              const id = selected || String(filtered[0].id);
              setSelected(id);
              onFind?.(id);
              onOk?.(id);
            }
          }} />
      </label>
      <select size="8" value={selected} onChange={event => {
        setSelected(event.target.value);
        onFind?.(event.target.value);
      }} onDoubleClick={complete} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const index = filtered.findIndex(row => String(row.id) === selected);
          const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + filtered.length) % filtered.length;
          if (filtered.length) {
            event.preventDefault();
            setSelected(String(filtered[next].id));
            onFind?.(String(filtered[next].id));
          }
        }
        if (event.key === 'Enter') { event.preventDefault(); complete(); }
      }}>
        {filtered.map(row => <option key={row.id} value={row.id}>
          {row.name}{row.code ? ` / ${row.code}` : ''}
        </option>)}
      </select>
      <div className="find-count">{filtered.length} {filtered.length === 1 ? 'item' : 'items'}</div>
      <div className="popup-actions">
        <button type="button" onClick={() => {
          const first = filtered[0];
          if (first) { setSelected(String(first.id)); onFind?.(String(first.id)); }
        }}>Find</button>
        <button type="button" className="primary" onClick={complete}>OK</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  </div>;
}

export function MessageBox({
  message, close, type = 'info', confirmation = false, onYes, onNo, onCancel,
  threeChoice = false
}) {
  const rootRef = useRef(null);
  useDialogKeys(rootRef, close || onNo, Boolean(message));
  if (!message) return null;
  return <div className="modal-shade">
    <div className="message-box" role="dialog" aria-modal="true" ref={rootRef}>
      <div className="popup-title">Forms</div>
      <div className="message-content">
        <span className={`message-icon ${type}`} aria-hidden="true">
          {type === 'warning' || type === 'error' ? '!' : type === 'question' ? '?' : 'i'}
        </span>
        <p>{message}</p>
      </div>
      <div className="popup-actions">
        {confirmation
          ? <>
              <button type="button" className="primary" onClick={onYes}>Yes</button>
              <button type="button" onClick={onNo}>No</button>
              {threeChoice && <button type="button" onClick={onCancel}>Cancel</button>}
            </>
          : <button type="button" className="primary" onClick={close}>OK</button>}
      </div>
    </div>
  </div>;
}

export function PasswordDialog({
  title = 'WINDOW1', onOk, onCancel, onChangePassword, changeMode = false, error = ''
}) {
  const [password, setPassword] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const rootRef = useRef(null);
  useDialogKeys(rootRef, onCancel);
  const submitPassword = () => changeMode
    ? onChangePassword({ oldPassword, newPassword, confirmPassword })
    : onOk(password);

  return <div className="modal-shade">
    <div className="password-dialog" role="dialog" aria-modal="true" aria-label={title} ref={rootRef}>
      <div className="popup-title">{title}</div>
      {changeMode
        ? <div className="password-fields">
            <label>Old Password<input data-autofocus type={visible ? 'text' : 'password'} value={oldPassword} onChange={e => setOldPassword(e.target.value)} /></label>
            <label>New Password<input type={visible ? 'text' : 'password'} value={newPassword} onChange={e => setNewPassword(e.target.value)} /></label>
            <label>Confirm Password<input type={visible ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} /></label>
            <button type="button" className="password-visibility" onClick={() => setVisible(value => !value)}>{visible ? 'Hide' : 'Show'} password</button>
          </div>
        : <label className="password-entry">Enter Password
            <span className="password-input-row">
              <input data-autofocus type={visible ? 'text' : 'password'} value={password}
                onChange={event => setPassword(event.target.value)}
              />
              <button type="button" className="password-visibility" onClick={() => setVisible(value => !value)}
                aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? 'Hide' : 'Show'}</button>
            </span>
          </label>}
      {error && <div className="inline-error">{error}</div>}
      <div className="popup-actions">
        {changeMode
          ? <button type="button" className="primary" onClick={() => onChangePassword({ oldPassword, newPassword, confirmPassword })}>Ok</button>
          : <button type="button" className="primary" onClick={() => onOk(password)}>Ok</button>}
        <button type="button" onClick={onCancel}>Cancel</button>
        {!changeMode && <button type="button" onClick={onChangePassword}>Change Password</button>}
      </div>
    </div>
  </div>;
}
