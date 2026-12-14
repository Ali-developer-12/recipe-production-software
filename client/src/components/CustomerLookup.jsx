import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import useArrowNav from './useArrowNav.js';

export default function CustomerLookup({
  value = null, onChange, disabled = false, autoFocus = false,
  inputRef, placeholder = 'Select customer'
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState([]);
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const timerRef = useRef(null);

  useArrowNav(rootRef, { onEscape: () => setOpen(false), active: open, autoFocus: open });

  useEffect(() => {
    if (!open) return undefined;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        setRows(await api(`/customers/lookup?search=${encodeURIComponent(query.trim())}`));
        setActive(0);
      } catch {
        setRows([]);
      }
    }, 150);
    return () => clearTimeout(timerRef.current);
  }, [open, query]);

  function choose(row) {
    onChange(row);
    setOpen(false);
    requestAnimationFrame(() => {
      const trigger = inputRef?.current;
      if (!trigger) return;
      const fields = [...document.querySelectorAll(
        'input:not(:disabled), select:not(:disabled), [data-nav-field]:not(:disabled)'
      )].filter(element => element.getClientRects().length);
      const index = fields.indexOf(trigger);
      const next = index >= 0 ? fields[index + 1] : null;
      next?.focus();
    });
  }

  const label = value
    ? `${value.customer_no ? `${value.customer_no} ` : ''}${value.name}`
    : placeholder;

  return <span className="customer-lookup-wrap">
    <button
      type="button"
      ref={inputRef}
      data-nav-field
      data-autofocus={autoFocus ? '' : undefined}
      className="lookup-field-button customer-lookup-button"
      title={label}
      disabled={disabled}
      onClick={() => setOpen(true)}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === 'F4' || (event.altKey && event.key === 'ArrowDown') ||
            (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey)) {
          event.preventDefault();
          if (event.key.length === 1) setQuery(event.key);
          setOpen(true);
        }
      }}
    >
      <span className="lookup-field-label">{label}</span><span>...</span>
    </button>
    {open && <div className="modal-shade customer-lookup-modal">
      <section className="find-popup customer-lookup-popup" role="dialog" aria-modal="true"
        aria-label="Customer" ref={rootRef}>
        <div className="popup-title">Customer</div>
        <label>Find:
          <input data-autofocus value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' && rows.length) {
                event.preventDefault();
                rootRef.current?.querySelector('[role="option"]')?.focus();
              } else if (event.key === 'Enter' && rows[active]) {
                event.preventDefault();
                choose(rows[active]);
              }
            }} />
        </label>
        <div className="customer-lookup-columns" aria-hidden="true">
          <strong>No</strong><strong>Shop Name</strong><strong>Phone</strong>
        </div>
        <div className="customer-lookup-list" role="listbox">
          {rows.map((row, index) => <button type="button" role="option"
            key={row.id}
            aria-selected={active === index}
            title={row.name}
            className={active === index ? 'active' : ''}
            onFocus={() => setActive(index)}
            onClick={() => choose(row)}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
                setActive(next);
                rootRef.current?.querySelectorAll('[role="option"]')[next]?.focus();
              } else if (event.key === 'Enter') {
                event.preventDefault();
                choose(row);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setOpen(false);
              }
            }}>
            <span>{row.customer_no}</span><strong>{row.name}</strong><small>{row.phone}</small>
          </button>)}
          {!rows.length && <p className="phase5-empty">No customers found.</p>}
        </div>
        <div className="popup-actions">
          <button type="button" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="primary" disabled={!rows[active]}
            onClick={() => rows[active] && choose(rows[active])}>OK</button>
        </div>
      </section>
    </div>}
  </span>;
}
