import React, { useEffect, useMemo, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { api } from '../api.js';
import { TitleStrip } from './Legacy.jsx';
import DecimalInput, { normalizeDecimalInput } from './DecimalInput.jsx';
import useArrowNav from './useArrowNav.js';

const moneyFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function decimal(value) {
  try {
    return new Decimal(value || 0);
  } catch {
    return new Decimal(0);
  }
}

function money(value) {
  return moneyFormat.format(decimal(value).toNumber());
}

function ActionIcon({ type }) {
  return <svg className="phase5-action-icon" viewBox="0 0 24 24" aria-hidden="true">
    {type === 'edit'
      ? <><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Z" /><path d="m14.8 5.7 3.5 3.5" /></>
      : <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>}
  </svg>;
}

function Modal({ title, onClose, children, className = '', width, onKeyDown }) {
  const rootRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useArrowNav(rootRef, { onEscape: () => closeRef.current?.(), autoFocus: true });

  return <div className="modal-shade phase5-modal-shade">
    <section
      className={`phase5-modal ${className}`}
      style={width ? { '--phase5-modal-width': width } : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <header className="phase5-modal-title">
        <strong>{title}</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      {children}
    </section>
  </div>;
}

function ConfirmDialog({ title = 'Confirm', message, error = '', onYes, onNo, onClose }) {
  return <Modal title={title} onClose={onClose} className="phase5-confirm-modal">
    <div className="phase5-confirm-content">
      <p>{message}</p>
      {error && <div className="inline-error" role="alert">{error}</div>}
    </div>
    <div className="phase5-modal-actions">
      <button type="button" className="primary" onClick={onYes}>Yes</button>
      <button type="button" onClick={onNo}>No</button>
    </div>
  </Modal>;
}

function SearchBox({ value, onChange, placeholder, inputRef, label, onKeyDown }) {
  return <label className="phase5-search">
    <span className="visually-hidden">{label || placeholder}</span>
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
    <input ref={inputRef} data-autofocus value={value} placeholder={placeholder}
      onChange={event => onChange(event.target.value)} onKeyDown={onKeyDown} />
  </label>;
}

function FlashToast({ message }) {
  return message ? <div className="toast phase5-toast" role="status">{message}</div> : null;
}

function rowKeyDown(event, index, length, focusRow) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    if (next >= 0 && next < length) {
      event.preventDefault();
      focusRow(next);
    }
  }
}

export function ItemsPage({ company, onClose }) {
  const screenRef = useRef(null);
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const searchRef = useRef(null);
  const rowRefs = useRef({});
  const toastTimer = useRef(null);
  const [flashId, setFlashId] = useState(null);
  useArrowNav(screenRef, { trapTab: false, onEscape: onClose });

  async function reload() {
    setItems(await api('/items'));
  }

  useEffect(() => {
    reload().catch(error => setToast(error.message));
    searchRef.current?.focus();
    return () => clearTimeout(toastTimer.current);
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter(item => !needle ||
      String(item.name || '').toLowerCase().includes(needle) ||
      String(item.code || '').toLowerCase().includes(needle));
  }, [items, query]);

  function showToast(text) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2500);
  }

  function openForm(item = null) {
    clearTimeout(toastTimer.current);
    setToast('');
    setForm({ id: item?.id || null, name: item?.name || '', code: item?.code || '', price: item?.price ?? '' });
    setFormError('');
  }

  async function saveForm(event, addAnother = false) {
    event?.preventDefault();
    if (!form || busy) return;
    setBusy(true);
    setFormError('');
    try {
      const saved = form.id
        ? await api(`/items/${form.id}`, { method: 'PUT', body: JSON.stringify(form) })
        : await api('/items', { method: 'POST', body: JSON.stringify(form) });
      const id = form.id || saved.id;
      await reload();
      setFlashId(id);
      setTimeout(() => setFlashId(null), 600);
      requestAnimationFrame(() => rowRefs.current[id]?.scrollIntoView({ block: 'nearest' }));
      showToast(form.id ? 'Factory item updated.' : 'Factory item added.');
      if (addAnother && !form.id) {
        setForm({ id: null, name: '', code: '', price: '' });
        requestAnimationFrame(() => document.querySelector('.phase5-item-form [data-autofocus]')?.focus());
      } else {
        setForm(null);
      }
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteItem(item) {
    try {
      await api(`/items/${item.id}`, { method: 'DELETE' });
      setConfirmation(null);
      await reload();
      showToast('Factory item deleted.');
    } catch (error) {
      setConfirmation(current => current ? { ...current, error: error.message } : current);
    }
  }

  useEffect(() => {
    const handler = event => {
      if (document.activeElement?.closest('.modal-shade')) return;
      if ((event.ctrlKey && event.key.toLowerCase() === 'n') || event.key === 'Insert') {
        event.preventDefault();
        openForm();
      } else if ((event.ctrlKey && event.key.toLowerCase() === 'f') ||
        (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName))) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return <main ref={screenRef} className="child-screen phase5-screen items-page">
    <TitleStrip title={`${company} - [Factory Items]`} onClose={onClose} />
    <div className="phase5-list-toolbar">
      <SearchBox value={query} onChange={setQuery} inputRef={searchRef} placeholder="Search factory item name or code…" />
      <button type="button" className="primary" onClick={() => openForm()}><span aria-hidden="true">＋</span> Add Factory Item</button>
    </div>
    <div className="table-wrap phase5-table-wrap">
      <table className="phase5-table items-table">
        <thead><tr><th>Sr</th><th>Name</th><th>Code</th><th className="numeric">Price</th><th>Actions</th></tr></thead>
        <tbody>
          {filtered.map((item, index) => <tr key={item.id} ref={node => { rowRefs.current[item.id] = node; }}
            className={flashId === item.id ? 'phase5-flash-row' : ''}
            tabIndex={0} onDoubleClick={() => openForm(item)}
            onKeyDown={event => {
              if (event.target === event.currentTarget && event.key === 'Enter') {
                event.preventDefault(); openForm(item);
              }
              if (event.target === event.currentTarget && event.key === 'F2') {
                event.preventDefault(); openForm(item);
              }
              if (event.target === event.currentTarget && event.key === 'Delete') {
                event.preventDefault();
                setConfirmation({ item, message: `Delete factory item ${item.name}?`, error: '' });
              }
              rowKeyDown(event, index, filtered.length, next => rowRefs.current[filtered[next]?.id]?.focus());
            }}>
            <td>{index + 1}</td><td>{item.name}</td><td>{item.code}</td>
            <td className="numeric">{money(item.price)}</td>
            <td className="phase5-actions">
              <button type="button" className="secondary" onClick={() => openForm(item)} aria-label={`Edit ${item.name}`}><ActionIcon type="edit" /> Edit</button>
              <button type="button" className="danger-outline" onClick={() =>
                setConfirmation({ item, message: `Delete factory item ${item.name}?`, error: '' })} aria-label={`Delete factory item ${item.name}`}><ActionIcon type="delete" /> Delete</button>
            </td>
          </tr>)}
          {!filtered.length && <tr><td colSpan="5" className="phase5-empty">
            {items.length ? 'No factory items match your search.' : 'No factory items yet — click + Add Factory Item.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="phase5-list-footer">{filtered.length} {filtered.length === 1 ? 'factory item' : 'factory items'}</footer>
    {form && <Modal title={form.id ? 'Edit Factory Item' : 'Add Factory Item'} onClose={() => setForm(null)}
      className="phase5-item-form" width="440px">
      <form className="phase5-form" onSubmit={event => saveForm(event)}>
        <label>Name<input data-autofocus value={form.name} onChange={event => {
          setForm({ ...form, name: event.target.value }); setFormError('');
        }} /></label>
        <label>Code<input value={form.code} onChange={event => {
          setForm({ ...form, code: event.target.value }); setFormError('');
        }} />
        </label>
        <label>Price<DecimalInput maxDecimals={3} value={form.price} onChange={event => {
          setForm({ ...form, price: event.target.value }); setFormError('');
        }} /></label>
        {formError && <div className="inline-error" role="alert">{formError}</div>}
        <div className="phase5-modal-actions">
          <button type="submit" className="primary" disabled={busy}>Save</button>
          {!form.id && <button type="button" onClick={event => saveForm(event, true)} disabled={busy}>Save &amp; Add Another</button>}
          <button type="button" onClick={() => setForm(null)}>Cancel</button>
        </div>
      </form>
    </Modal>}
    {confirmation && <ConfirmDialog title="Delete Factory Item" message={confirmation.message}
      error={confirmation.error} onYes={() => deleteItem(confirmation.item)}
      onNo={() => setConfirmation(null)} onClose={() => setConfirmation(null)} />}
    <FlashToast message={toast} />
  </main>;
}

function ProductForm({ initial, onSave, onClose }) {
  const [name, setName] = useState(initial?.name || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);

  async function submit(event, addAnother = false) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(name, addAnother);
      if (addAnother && !initial?.id) {
        setName('');
        requestAnimationFrame(() => nameRef.current?.focus());
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={initial?.id ? 'Edit Product' : 'Add Product'} onClose={onClose}
    className="phase5-product-form" width="400px">
    <form className="phase5-form" onSubmit={event => submit(event)}>
      <label>Product name<input ref={nameRef} data-autofocus value={name} onChange={event => {
        setName(event.target.value); setError('');
      }} /></label>
      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="phase5-modal-actions">
        <button type="submit" className="primary" disabled={busy}>Save</button>
        {!initial?.id && <button type="button" disabled={busy} onClick={event => submit(event, true)}>Save &amp; Add Another</button>}
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </Modal>;
}

function ParticularForm({ initial, onSave, onClose }) {
  const [type, setType] = useState(initial?.type || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const typeRef = useRef(null);

  async function submit(event, addAnother = false) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(type, addAnother);
      if (addAnother && !initial?.id) {
        setType('');
        requestAnimationFrame(() => typeRef.current?.focus());
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={initial?.id ? 'Edit Particular' : 'Add Particular'} onClose={onClose}
    className="phase5-particular-form" width="400px">
    <form className="phase5-form" onSubmit={event => submit(event)}>
      <label>Type<input ref={typeRef} data-autofocus value={type} onChange={event => {
        setType(event.target.value); setError('');
      }} /></label>
      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="phase5-modal-actions">
        <button type="submit" className="primary" disabled={busy}>Save</button>
        {!initial?.id && <button type="button" disabled={busy} onClick={event => submit(event, true)}>Save &amp; Add Another</button>}
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </Modal>;
}

function ItemPicker({ items, selected, onSelect, inputRef }) {
  const [query, setQuery] = useState(selected ? `${selected.name} — ${selected.code || ''} — ${money(selected.price)}` : '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const optionsRef = useRef(null);
  const matches = useMemo(() => {
    const needle = query.toLowerCase().trim();
    return items.filter(item => !needle ||
      `${item.name} ${item.code}`.toLowerCase().includes(needle));
  }, [items, query]);

  useEffect(() => {
    setQuery(selected ? `${selected.name} — ${selected.code || ''} — ${money(selected.price)}` : '');
  }, [selected]);

  useEffect(() => {
    optionsRef.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function choose(item) {
    if (!item) return;
    onSelect(item);
    setQuery(`${item.name} — ${item.code || ''} — ${money(item.price)}`);
    setOpen(false);
    requestAnimationFrame(() => document.querySelector('.formula-qty-input')?.focus());
  }

  return <div className="phase5-picker">
    <label>Item<input ref={inputRef} data-autofocus placeholder="Search name or code…"
      value={query} role="combobox" aria-expanded={open} aria-controls="phase5-item-options"
      onFocus={() => { if (query) setOpen(true); }}
      onClick={() => setOpen(true)}
      onChange={event => {
        setQuery(event.target.value); onSelect(null); setOpen(true); setActive(0);
      }}
      onKeyDown={event => {
        if (event.shiftKey && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const openOptions = event.key === 'F4' ||
          (event.altKey && event.key === 'ArrowDown');
        if (openOptions) {
          event.preventDefault(); setOpen(true); setActive(0);
        } else if (event.key === 'ArrowDown' && matches.length) {
          event.preventDefault();
          setOpen(true);
          setActive(index => open ? (index + 1) % matches.length : 0);
        } else if (event.key === 'ArrowUp' && matches.length && open) {
          event.preventDefault(); setActive(index => (index - 1 + matches.length) % matches.length);
        } else if (event.key === 'Enter' && matches.length) {
          event.preventDefault();
          if (!open) { setOpen(true); setActive(0); }
          else choose(matches[active]);
        } else if (event.key === 'Escape' && open) {
          event.preventDefault(); setOpen(false);
        } else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
          setOpen(true);
        }
      }} /></label>
      <small className="lookup-hint">Enter = choose from list</small>
    {open && <div className="phase5-picker-options" id="phase5-item-options" role="listbox" ref={optionsRef}>
      {matches.slice(0, 100).map((item, index) => <button type="button" role="option"
        aria-selected={selected?.id === item.id} key={item.id}
        className={index === active ? 'active' : ''}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
            setActive(next);
            optionsRef.current?.querySelectorAll('button')[next]?.focus();
          } else if (event.key === 'Enter') {
            event.preventDefault(); choose(item);
          } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            inputRef.current?.focus();
            const position = event.key === 'ArrowLeft' ? Math.max(0, query.length - 1) : Math.min(query.length, 1);
            inputRef.current?.setSelectionRange(position, position);
          } else if (event.key === 'Escape') {
            event.preventDefault(); setOpen(false); inputRef.current?.focus();
          }
        }}
        onMouseDown={event => event.preventDefault()}
        onClick={() => choose(item)}>
        {item.name} — {item.code} — {money(item.price)}
      </button>)}
      {!matches.length && <div className="phase5-picker-empty">No matching items</div>}
    </div>}
  </div>;
}

function FormulaDialog({ title, particularId, items, initialRows, getCopyOptions, onSaved, onClose }) {
  const [lines, setLines] = useState(initialRows.map(row => ({ ...row })));
  const [pickedItem, setPickedItem] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [error, setError] = useState('');
  const [editIndex, setEditIndex] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyOptions, setCopyOptions] = useState([]);
  const [copyQuery, setCopyQuery] = useState('');
  const [copyActive, setCopyActive] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmCopy, setConfirmCopy] = useState(null);
  const itemRef = useRef(null);
  const copySearchRef = useRef(null);
  const originalRef = useRef(JSON.stringify(initialRows.map(row => ({
    item_id: row.item_id, value_per_kg: String(row.value_per_kg)
  }))));

  const totalQty = lines.reduce((sum, line) => sum.plus(decimal(line.value_per_kg)), new Decimal(0));
  const totalCost = lines.reduce((sum, line) =>
    sum.plus(decimal(line.value_per_kg).times(decimal(line.rate))), new Decimal(0));
  const qtyMatches = totalQty.minus(1).abs().lte('0.001');
  const dirty = JSON.stringify(lines.map(row => ({
    item_id: row.item_id, value_per_kg: String(row.value_per_kg)
  }))) !== originalRef.current;
  const copyFiltered = copyOptions.filter(row => row.name.toLowerCase().includes(copyQuery.toLowerCase()));

  function requestClose() {
    if (dirty) setConfirmDiscard(true);
    else onClose();
  }

  function addOrUpdate(event) {
    event.preventDefault();
    setError('');
    const value = normalizeDecimalInput(String(quantity).trim());
    if (!pickedItem) { setError('Select an item'); itemRef.current?.focus(); return; }
    if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(value) || !decimal(value).gt(0)) {
      setError('Quantity must be greater than 0 and have at most 6 decimals'); return;
    }
    if (lines.some((row, index) => index !== editIndex && Number(row.item_id) === Number(pickedItem.id))) {
      setError(`${pickedItem.name} is already in this formula — edit its row instead`); return;
    }
    const row = {
      item_id: pickedItem.id, item_name: pickedItem.name, item_code: pickedItem.code,
      rate: pickedItem.price, value_per_kg: value
    };
    setLines(current => editIndex < 0
      ? [...current, row]
      : current.map((line, index) => index === editIndex ? row : line));
    setPickedItem(null);
    setQuantity('');
    setEditIndex(-1);
    requestAnimationFrame(() => itemRef.current?.focus());
  }

  function editRow(index) {
    const row = lines[index];
    const item = items.find(candidate => Number(candidate.id) === Number(row.item_id)) || {
      id: row.item_id, name: row.item_name, code: row.item_code, price: row.rate
    };
    setEditIndex(index);
    setPickedItem(item);
    setQuantity(String(row.value_per_kg));
    setError('');
    requestAnimationFrame(() => document.querySelector('.formula-qty-input')?.focus());
  }

  async function openCopy() {
    try {
      setCopyOptions(await getCopyOptions());
      setCopyQuery('');
      setCopyActive(0);
      setCopyOpen(true);
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function chooseCopy(option) {
    const copied = await api(`/products/particular/${option.id}/formula`);
    const mapped = copied.map(row => {
      const item = items.find(candidate => Number(candidate.id) === Number(row.item_id));
      return {
        item_id: row.item_id,
        item_name: row.item_name,
        item_code: row.item_code || item?.code || '',
        rate: item?.price ?? row.rate,
        value_per_kg: String(row.value_per_kg)
      };
    });
    setCopyOpen(false);
    if (lines.length) setConfirmCopy(mapped);
    else setLines(mapped);
  }

  async function saveFormula(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/products/particular/${particularId}/formula`, {
        method: 'PUT',
        body: JSON.stringify({ lines: lines.map(row => ({
          item_id: row.item_id, value_per_kg: row.value_per_kg
        })) })
      });
      await onSaved();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={`FORMULA — ${title}`} onClose={requestClose}
    className="phase5-formula-modal" width="min(1100px, 94vw)"
    onKeyDown={event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' &&
          event.target.closest('[role="dialog"]') === event.currentTarget) {
        event.preventDefault();
        saveFormula(event);
      }
    }}>
    <div className="formula-modal-subtitle">Quantities are for 1 KG of finished product</div>
    <form className="phase5-formula-add" onSubmit={addOrUpdate}>
      <ItemPicker items={items} selected={pickedItem} onSelect={setPickedItem} inputRef={itemRef} />
      <label>Qty<DecimalInput className="formula-qty-input" maxDecimals={6}
        placeholder="0.000000" value={quantity} onChange={event => setQuantity(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') addOrUpdate(event); }} /></label>
      <div className="formula-entry-actions">
        <button type="submit" className="primary"
          onKeyDown={event => {
            if (event.key === 'ArrowDown') {
              const firstRow = event.currentTarget.closest('.phase5-formula-modal')
                ?.querySelector('.formula-table tbody tr[tabindex="0"]');
              if (firstRow) { event.preventDefault(); firstRow.focus(); }
            }
          }}>{editIndex < 0 ? '＋ Add' : 'Update'}</button>
        {editIndex >= 0 && <button type="button" onClick={() => {
          setEditIndex(-1); setPickedItem(null); setQuantity(''); setError('');
        }}>Cancel edit</button>}
      </div>
      <button type="button" className="secondary copy-formula-button" onClick={openCopy}>Copy formula from…</button>
      {error && <div className="inline-error formula-inline-error" role="alert">{error}</div>}
    </form>
    <div className="table-wrap phase5-table-wrap formula-table-wrap">
      <table className="phase5-table formula-table">
        <thead><tr><th>#</th><th>Item Name</th><th>Code</th><th className="numeric">Qty (per KG)</th>
          <th className="numeric">Rate</th><th className="numeric">Cost</th><th>Actions</th></tr></thead>
        <tbody>
          {lines.map((row, index) => <tr key={`${row.item_id}-${index}`} tabIndex={0}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const next = index + (event.key === 'ArrowDown' ? 1 : -1);
                const row = event.currentTarget.parentElement?.querySelectorAll('tr[tabindex="0"]')[next];
                if (row) {
                  event.preventDefault();
                  row.focus();
                }
              } else if (event.target === event.currentTarget &&
                  (event.key === 'Enter' || event.key === 'F2')) {
                event.preventDefault(); editRow(index);
              } else if (event.target === event.currentTarget && event.key === 'Delete') {
                event.preventDefault();
                setLines(current => current.filter((_line, lineIndex) => lineIndex !== index));
              }
            }}>
            <td>{index + 1}</td><td>{row.item_name}</td><td>{row.item_code}</td>
            <td className="numeric">{decimal(row.value_per_kg).toFixed(6)}</td>
            <td className="numeric">{money(row.rate)}</td>
            <td className="numeric">{money(decimal(row.value_per_kg).times(decimal(row.rate)))}</td>
            <td className="phase5-actions">
              <button type="button" className="icon-action" aria-label={`Edit formula row ${index + 1}`} onClick={() => editRow(index)}><ActionIcon type="edit" /></button>
              <button type="button" className="icon-action danger-outline" aria-label={`Delete formula row ${index + 1}`}
                onClick={() => setLines(current => current.filter((_line, lineIndex) => lineIndex !== index))}><ActionIcon type="delete" /></button>
            </td>
          </tr>)}
          {!lines.length && <tr><td colSpan="7" className="phase5-empty">No materials in this formula yet.</td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="phase5-formula-footer">
      <div className="formula-qty-total">Total Qty <span className={qtyMatches ? 'formula-valid-chip' : 'formula-warning-chip'}>
        {qtyMatches ? `✓ ${totalQty.toFixed(6)}` : `⚠ expected 1.000 (current ${totalQty.toFixed(6)})`}
      </span></div>
      <div className="formula-cost-total"><span>Total Cost per 1 KG</span><strong>{money(totalCost)}</strong></div>
      <div className="formula-cost-gallon"><span>Cost per Gallon (100 KG)</span><strong>{money(totalCost.times(100))}</strong></div>
      <div className="phase5-modal-actions">
        <button type="button" className="primary" onClick={saveFormula} disabled={busy}>Save</button>
        <button type="button" onClick={requestClose}>Cancel</button>
      </div>
    </footer>
    {copyOpen && <Modal title="Copy Formula From…" onClose={() => setCopyOpen(false)} className="phase5-copy-modal" width="520px">
      <div className="phase5-copy-content">
        <SearchBox value={copyQuery} onChange={value => { setCopyQuery(value); setCopyActive(0); }}
          inputRef={copySearchRef} placeholder="Search product or particular…"
          onKeyDown={event => {
            if (event.key === 'ArrowDown' && copyFiltered.length) {
              event.preventDefault();
              document.querySelector('.phase5-copy-list button')?.focus();
            } else if (event.key === 'Enter' && copyFiltered.length) {
              event.preventDefault(); chooseCopy(copyFiltered[copyActive]);
            }
          }} />
        <div className="phase5-copy-list" role="listbox">
          {copyFiltered.map((option, index) => <button type="button" key={option.id}
            className={index === copyActive ? 'active' : ''}
            onFocus={() => setCopyActive(index)}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + copyFiltered.length) % copyFiltered.length;
                setCopyActive(next);
                event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
              } else if (event.key === 'Enter') {
                event.preventDefault(); chooseCopy(option);
              } else if (event.key === 'Escape') {
                event.preventDefault(); setCopyOpen(false); copySearchRef.current?.focus();
              }
            }}
            onClick={() => chooseCopy(option)}>
            {option.name}
          </button>)}
          {!copyFiltered.length && <p className="phase5-empty">No formulas found.</p>}
        </div>
      </div>
    </Modal>}
    {confirmDiscard && <ConfirmDialog title="Discard changes?" message="Discard changes?"
      onYes={() => { setConfirmDiscard(false); onClose(); }}
      onNo={() => setConfirmDiscard(false)} onClose={() => setConfirmDiscard(false)} />}
    {confirmCopy && <ConfirmDialog title="Replace formula?" message="Replace the current formula?"
      onYes={() => { setLines(confirmCopy); setConfirmCopy(null); }}
      onNo={() => setConfirmCopy(null)} onClose={() => setConfirmCopy(null)} />}
  </Modal>;
}

export function ItemsAllPage({ company, onClose }) {
  const screenRef = useRef(null);
  const [products, setProducts] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [particulars, setParticulars] = useState([]);
  const [directParticularId, setDirectParticularId] = useState(null);
  const [directFormula, setDirectFormula] = useState([]);
  const [search, setSearch] = useState('');
  const [productForm, setProductForm] = useState(null);
  const [particularForm, setParticularForm] = useState(null);
  const [formulaState, setFormulaState] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [toast, setToast] = useState('');
  const [selectedParticularId, setSelectedParticularId] = useState(null);
  const [flashParticularId, setFlashParticularId] = useState(null);
  const searchRef = useRef(null);
  const productRowRefs = useRef({});
  const particularRowRefs = useRef({});
  const addParticularRef = useRef(null);
  const directFormulaRef = useRef(null);
  const toastTimer = useRef(null);
  useArrowNav(screenRef, { trapTab: false, onEscape: onClose });

  const product = products.find(row => Number(row.id) === Number(selectedId));
  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter(row => !needle || row.name.toLowerCase().includes(needle));
  }, [products, search]);

  function showToast(text) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2500);
  }

  async function loadProducts(preferredId = selectedId) {
    const [nextProducts, nextItems] = await Promise.all([api('/products'), api('/items')]);
    const withCounts = await Promise.all(nextProducts.map(async row => ({
      ...row,
      _particularCount: (await api(`/products/${row.id}/particulars`)).length
    })));
    setProducts(withCounts);
    setItems(nextItems);
    const next = withCounts.find(row => Number(row.id) === Number(preferredId)) || withCounts[0];
    setSelectedId(next?.id || null);
    if (next) await loadProductDetails(next.id);
    else {
      setParticulars([]);
      setDirectParticularId(null);
      setDirectFormula([]);
    }
  }

  async function loadProductDetails(id) {
    const rows = await api(`/products/${id}/particulars`);
    setParticulars(rows);
    setSelectedParticularId(rows[0]?.id || null);
    if (!rows.length) {
      const own = await api(`/products/${id}/default-particular`, { method: 'POST' });
      const lines = await api(`/products/particular/${own.id}/formula`);
      setDirectParticularId(own.id);
      setDirectFormula(lines);
    } else {
      setDirectParticularId(null);
      setDirectFormula([]);
    }
    return rows;
  }

  useEffect(() => {
    loadProducts(null).catch(error => showToast(error.message));
    searchRef.current?.focus();
    return () => clearTimeout(toastTimer.current);
  }, []);

  function selectProduct(row) {
    if (!row) return;
    setSelectedId(row.id);
    return loadProductDetails(row.id);
  }

  async function focusProductDetails(row) {
    try {
      const rows = await selectProduct(row);
      requestAnimationFrame(() => {
        const selected = rows.find(item => Number(item.id) === Number(selectedParticularId)) || rows[0];
        if (selected) particularRowRefs.current[selected.id]?.focus();
        else directFormulaRef.current?.focus();
      });
    } catch (error) {
      showToast(error.message);
    }
  }

  async function saveProduct(name, addAnother) {
    const clean = name.trim();
    if (!clean) throw new Error('Product name is required');
    let savedId;
    if (productForm?.id) {
      await api(`/products/${productForm.id}`, { method: 'PUT', body: JSON.stringify({ name: clean }) });
      savedId = productForm.id;
    } else {
      const saved = await api('/products', { method: 'POST', body: JSON.stringify({ name: clean }) });
      savedId = saved.id;
    }
    await loadProducts(savedId);
    if (!addAnother || productForm?.id) {
      setProductForm(null);
      showToast(productForm?.id ? 'Product updated.' : 'Product added.');
      requestAnimationFrame(() => addParticularRef.current?.focus());
    } else {
      showToast('Product added.');
    }
  }

  async function deleteProduct(row) {
    try {
      await api(`/products/${row.id}`, { method: 'DELETE' });
      setConfirmation(null);
      await loadProducts(null);
      showToast('Product deleted.');
    } catch (error) {
      setConfirmation(current => current ? { ...current, error: error.message } : current);
    }
  }

  async function replaceParticulars(nextRows) {
    const oldFormulaById = new Map();
    for (const row of particulars) {
      oldFormulaById.set(String(row.id), await api(`/products/particular/${row.id}/formula`));
    }
    const payload = nextRows.map(row => ({ type: row.type, valid: row.valid }));
    const saved = await api(`/products/${selectedId}/particulars`, {
      method: 'PUT', body: JSON.stringify({ particulars: payload })
    });
    for (let index = 0; index < saved.length; index += 1) {
      const priorId = nextRows[index]?._sourceId;
      const rows = oldFormulaById.get(String(priorId));
      if (rows?.length) {
        await api(`/products/particular/${saved[index].id}/formula`, {
          method: 'PUT',
          body: JSON.stringify({ lines: rows.map(line => ({
            item_id: line.item_id, value_per_kg: line.value_per_kg
          })) })
        });
      }
    }
    await loadProductDetails(selectedId);
    return saved;
  }

  async function saveParticular(type, addAnother) {
    const clean = type.trim();
    if (!clean) throw new Error('Particular type is required');
    if (particulars.some(row => row.type.toLowerCase() === clean.toLowerCase() &&
      Number(row.id) !== Number(particularForm?.id))) {
      throw new Error('Particular type already exists');
    }
    let next;
    if (particularForm?.id) {
      next = particulars.map(row => ({
        ...row, _sourceId: row.id,
        type: Number(row.id) === Number(particularForm.id) ? clean : row.type
      }));
    } else {
      next = [...particulars.map(row => ({ ...row, _sourceId: row.id })), { type: clean, valid: 1 }];
    }
    const saved = await replaceParticulars(next);
    const added = saved[saved.length - 1];
    setSelectedParticularId(particularForm?.id
      ? saved.find(row => row.type === clean)?.id
      : added?.id);
    if (!particularForm?.id && added) {
      setFlashParticularId(added.id);
      setTimeout(() => setFlashParticularId(null), 600);
    }
    if (!addAnother || particularForm?.id) {
      setParticularForm(null);
      showToast(particularForm?.id ? 'Particular updated.' : 'Particular added.');
      requestAnimationFrame(() => document.querySelector('.particulars-table .primary-outline')?.focus());
    } else {
      showToast('Particular added.');
    }
  }

  async function toggleValid(row) {
    try {
      const next = particulars.map(item => ({ ...item, _sourceId: item.id,
        valid: Number(item.id) === Number(row.id) ? (item.valid ? 0 : 1) : item.valid }));
      await replaceParticulars(next);
    } catch (error) {
      showToast(error.message);
    }
  }

  async function deleteParticular(row) {
    try {
      const next = particulars.filter(item => Number(item.id) !== Number(row.id))
        .map(item => ({ ...item, _sourceId: item.id }));
      await replaceParticulars(next);
      setConfirmation(null);
      showToast('Particular deleted.');
    } catch (error) {
      setConfirmation(current => current ? { ...current, error: error.message } : current);
    }
  }

  async function formulaRows(particularId) {
    return api(`/products/particular/${particularId}/formula`);
  }

  async function openFormula(row, direct = false) {
    const id = direct ? directParticularId : row?.id;
    if (!id) return;
    const lines = await formulaRows(id);
    setFormulaState({
      id,
      title: direct ? `${product?.name} (own formula)` : `${product?.name} / ${row.type}`,
      rows: lines.map(line => ({
        item_id: line.item_id, item_name: line.item_name, item_code: line.item_code || '',
        value_per_kg: String(line.value_per_kg), rate: line.rate
      }))
    });
  }

  async function getCopyOptions() {
    const options = [];
    for (const row of products) {
      const real = await api(`/products/${row.id}/particulars`);
      if (real.length) {
        real.forEach(particularRow => options.push({
          id: particularRow.id, name: `${row.name} / ${particularRow.type}`
        }));
      } else {
        const own = await api(`/products/${row.id}/default-particular`, { method: 'POST' });
        options.push({ id: own.id, name: `${row.name} (own formula)` });
      }
    }
    return options;
  }

  async function formulaSaved() {
    const id = formulaState.id;
    const rows = await loadProductDetails(selectedId);
    setFormulaState(null);
    showToast('Formula saved.');
    setSelectedParticularId(rows.find(row => Number(row.id) === Number(id))?.id || selectedParticularId);
  }

  useEffect(() => {
    const handler = event => {
      if (document.activeElement?.closest('.modal-shade')) return;
      if ((event.ctrlKey && event.key.toLowerCase() === 'n') || event.key === 'Insert') {
        event.preventDefault();
        if (document.activeElement?.closest('.particulars-card')) {
          setParticularForm({ id: null, type: '' });
        } else {
          setProductForm({ id: null, name: '' });
        }
      } else if ((event.ctrlKey && event.key.toLowerCase() === 'f') ||
        (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName))) {
        event.preventDefault(); searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const directCost = directFormula.reduce((sum, line) =>
    sum.plus(decimal(line.value_per_kg).times(decimal(line.rate))), new Decimal(0));
  const directTotalQty = directFormula.reduce((sum, line) => sum.plus(decimal(line.value_per_kg)), new Decimal(0));

  return <main ref={screenRef} className="child-screen phase5-screen items-all-page">
    <TitleStrip title={`${company} - [Items All]`} onClose={onClose} />
    <div className="items-all-panels">
      <section className="phase5-card product-card">
        <header className="phase5-card-header">
          <div className="phase5-card-caption">ITEM LIST</div>
          <button type="button" className="primary" onClick={() => setProductForm({ id: null, name: '' })}>＋ Add Product</button>
        </header>
        <SearchBox value={search} onChange={setSearch} inputRef={searchRef} placeholder="Search product…" />
        <div className="product-list" role="listbox" aria-label="Products">
          {filteredProducts.map((row, index) => <div key={row.id} ref={node => { productRowRefs.current[row.id] = node; }}
            role="option" aria-selected={Number(selectedId) === Number(row.id)} tabIndex={0}
            className={`product-list-row ${Number(selectedId) === Number(row.id) ? 'selected' : ''}`}
            onFocus={() => {
              if (Number(selectedId) !== Number(row.id)) selectProduct(row).catch(error => showToast(error.message));
            }}
            onClick={() => selectProduct(row)} onDoubleClick={() => setProductForm(row)}
            onKeyDown={event => {
              if (event.target === event.currentTarget && event.key === 'Enter') {
                event.preventDefault(); focusProductDetails(row);
              }
              if (event.target === event.currentTarget && event.key === 'F2') {
                event.preventDefault(); setProductForm(row);
              }
              if (event.target === event.currentTarget && event.key === 'Delete') {
                event.preventDefault();
                setConfirmation({ type: 'product', row, message: `Delete product ${row.name} with all particulars and formulas?`, error: '' });
              }
              if (event.target === event.currentTarget && event.key === 'ArrowRight') {
                event.preventDefault();
                focusProductDetails(row);
              }
              rowKeyDown(event, index, filteredProducts.length, next => productRowRefs.current[filteredProducts[next]?.id]?.focus());
            }}>
            <div className="product-row-copy">
              <strong>{row.name}</strong>
              <small>{Number(selectedId) === Number(row.id)
                ? (particulars.length ? `${particulars.length} ${particulars.length === 1 ? 'particular' : 'particulars'}` : 'Direct formula')
                : row._particularCount ? `${row._particularCount} ${row._particularCount === 1 ? 'particular' : 'particulars'}` : 'Direct formula'}</small>
            </div>
            <div className="phase5-actions product-row-actions">
              <button type="button" className="secondary" aria-label={`Edit ${row.name}`} onClick={event => {
                event.stopPropagation(); setProductForm(row);
              }}><ActionIcon type="edit" /></button>
              <button type="button" className="danger-outline" aria-label={`Delete ${row.name}`} onClick={event => {
                event.stopPropagation(); setConfirmation({ type: 'product', row, message: `Delete product ${row.name} with all particulars and formulas?`, error: '' });
              }}><ActionIcon type="delete" /></button>
            </div>
          </div>)}
          {!filteredProducts.length && <div className="phase5-products-empty">No products yet — click + Add Product.</div>}
        </div>
      </section>
      <section className="phase5-card particulars-card">
        <header className="phase5-card-header">
          <div className="phase5-card-caption">PARTICULARS{product ? ` of: ${product.name}` : ''}</div>
          <button type="button" className="secondary" disabled={!product} ref={addParticularRef}
            onClick={() => setParticularForm({ id: null, type: '' })}>＋ Add Particular</button>
        </header>
        {!product && <div className="phase5-empty">Select or add a product.</div>}
        {product && particulars.length > 0 && <div className="table-wrap phase5-table-wrap particulars-table-wrap">
          <table className="phase5-table particulars-table">
            <thead><tr><th>Sr</th><th>Type</th><th>F.Code</th><th>Valid</th><th className="numeric">Cost/KG</th><th>Actions</th></tr></thead>
            <tbody>{particulars.map((row, index) => <tr key={row.id}
              ref={node => { particularRowRefs.current[row.id] = node; }}
              tabIndex={0}
              className={`${Number(selectedParticularId) === Number(row.id) ? 'selected' : ''} ${Number(flashParticularId) === Number(row.id) ? 'phase5-flash-row' : ''}`}
              onFocus={() => setSelectedParticularId(row.id)}
              onClick={() => setSelectedParticularId(row.id)}
              onKeyDown={event => {
                if (event.target === event.currentTarget && event.key === 'Enter') {
                  event.preventDefault(); setSelectedParticularId(row.id); openFormula(row);
                }
                if (event.target === event.currentTarget && event.key === 'F2') {
                  event.preventDefault(); setParticularForm({ ...row });
                }
                if (event.target === event.currentTarget && event.key === 'Delete') {
                  event.preventDefault();
                  setConfirmation({ type: 'particular', row, message: `Delete particular ${row.type}?`, error: '' });
                }
                if (event.target === event.currentTarget && event.key === 'ArrowLeft') {
                  event.preventDefault();
                  productRowRefs.current[product?.id]?.focus();
                }
                rowKeyDown(event, index, particulars.length, next =>
                  particularRowRefs.current[particulars[next]?.id]?.focus());
              }}>
              <td>{row.sr || index + 1}</td><td>{row.type}</td><td>{row.f_code || `${product.id}-${index + 1}`}</td>
              <td><button type="button" role="switch" aria-checked={Boolean(row.valid)}
                className={`phase5-switch ${row.valid ? 'on' : ''}`} onClick={event => {
                  event.stopPropagation(); toggleValid(row);
                }}><span />{row.valid ? 'Yes' : 'No'}</button></td>
              <td className="numeric">{row.cost_per_kg == null ? '—' : money(row.cost_per_kg)}</td>
              <td className="phase5-actions">
                <button type="button" className="primary-outline" onClick={() => openFormula(row)}>Formula</button>
                <button type="button" className="icon-action" aria-label={`Edit ${row.type}`} onClick={() =>
                  setParticularForm({ ...row })}><ActionIcon type="edit" /></button>
                <button type="button" className="icon-action danger-outline" aria-label={`Delete ${row.type}`} onClick={() =>
                  setConfirmation({ type: 'particular', row, message: `Delete particular ${row.type}?`, error: '' })}><ActionIcon type="delete" /></button>
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
        {product && particulars.length === 0 && <div className="direct-formula-card" tabIndex={0} ref={directFormulaRef}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); openFormula(null, true); }
          }}>
          <h2>This product has its own formula <span>(no particulars)</span></h2>
          <div className="direct-formula-summary">
            <span>Cost per KG: <strong>{directFormula.length ? money(directCost) : '—'}</strong></span>
            <span>Items in formula: <strong>{directFormula.length}</strong></span>
          </div>
          <button type="button" className="primary" onClick={() => openFormula(null, true)}>Open Formula</button>
          <small className="direct-formula-total">Total formula qty: {directTotalQty.toFixed(6)}</small>
        </div>}
      </section>
    </div>
    {productForm && <ProductForm initial={productForm} onSave={saveProduct} onClose={() => setProductForm(null)} />}
    {particularForm && <ParticularForm initial={particularForm} onSave={saveParticular}
      onClose={() => setParticularForm(null)} />}
    {formulaState && <FormulaDialog title={formulaState.title} particularId={formulaState.id}
      items={items} initialRows={formulaState.rows} getCopyOptions={getCopyOptions}
      onSaved={formulaSaved} onClose={() => setFormulaState(null)} />}
    {confirmation && <ConfirmDialog title={confirmation.type === 'product' ? 'Delete Product' : 'Delete Particular'}
      message={confirmation.message} error={confirmation.error}
      onYes={() => confirmation.type === 'product'
        ? deleteProduct(confirmation.row)
        : deleteParticular(confirmation.row)}
      onNo={() => setConfirmation(null)} onClose={() => setConfirmation(null)} />}
    <FlashToast message={toast} />
  </main>;
}
