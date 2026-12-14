import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { TitleStrip, MessageBox } from './Legacy.jsx';
import useArrowNav from './useArrowNav.js';

function ItemModal({ initial, onSave, onClose }) {
  const [name, setName] = useState(initial?.name || '');
  const [shade, setShade] = useState('');
  const [shades, setShades] = useState(initial?.shades || []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(null);
  const shadeRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });

  function addShade() {
    const value = shade.trim().replace(/\s+/g, ' ');
    if (!value) return false;
    if (shades.some(existing => existing.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setError('This shade is already in the list.');
      return false;
    }
    if (value.length > 30) {
      setError('Shade must be at most 30 characters.');
      return false;
    }
    setShades(current => [...current, value]);
    setShade('');
    setError('');
    requestAnimationFrame(() => shadeRef.current?.focus());
    return true;
  }

  async function submit(addAnother = false) {
    if (!name.trim()) {
      setError('Item name is required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave({ id: initial?.id, name: name.trim(), shades }, addAnother);
      if (addAnother) {
        setName('');
        setShades([]);
        setShade('');
        requestAnimationFrame(() => rootRef.current?.querySelector('[data-autofocus]')?.focus());
      }
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-shade phase5-modal-shade">
    <section ref={rootRef} className="phase5-modal voucher-item-modal" role="dialog"
      aria-modal="true" aria-label={initial?.id ? 'Edit Voucher Item' : 'Add Voucher Item'}>
      <header className="phase5-modal-title">
        <strong>{initial?.id ? 'Edit Item' : 'Add Item'}</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      <form className="phase5-form voucher-item-form" onSubmit={event => {
        event.preventDefault();
        if (shade.trim()) addShade();
        else submit();
      }}>
        <label>Item Name*<input data-autofocus value={name}
          onChange={event => { setName(event.target.value); setError(''); }} /></label>
        <label>Shades
          <span className="voucher-shade-entry">
            <input ref={shadeRef} value={shade}
              onChange={event => { setShade(event.target.value); setError(''); }}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (shade.trim()) addShade();
                  else submit();
                }
              }} />
            <button type="button" onClick={addShade}>Add</button>
          </span>
        </label>
        <div className="voucher-shade-chips" aria-label="Added shades">
          {shades.map((value, index) => <span className="voucher-shade-chip" key={`${value}-${index}`}>
            {value}<button type="button" aria-label={`Remove ${value}`}
              onClick={() => setShades(current => current.filter((_shade, shadeIndex) => shadeIndex !== index))}>✕</button>
          </span>)}
          {!shades.length && <span className="voucher-shade-empty">No shades added.</span>}
        </div>
        {error && <div className="inline-error" role="alert">{error}</div>}
      </form>
      <div className="phase5-modal-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => submit()}>Save</button>
        <button type="button" disabled={busy} onClick={() => submit(true)}>Save &amp; Add Another</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </section>
  </div>;
}

function SizesModal({ onClose }) {
  const [sizes, setSizes] = useState([]);
  const [error, setError] = useState('');
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });
  useEffect(() => {
    api('/voucher-sizes').then(setSizes).catch(reason => setError(reason.message));
  }, []);

  async function remove(id) {
    try {
      await api(`/voucher-sizes/${id}`, { method: 'DELETE' });
      setSizes(current => current.filter(size => size.id !== id));
    } catch (reason) {
      setError(reason.message);
    }
  }

  return <div className="modal-shade phase5-modal-shade">
    <section ref={rootRef} className="phase5-modal voucher-sizes-modal" role="dialog"
      aria-modal="true" aria-label="Manage Sizes">
      <header className="phase5-modal-title"><strong>Manage Sizes</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      <div className="voucher-sizes-list">
        {sizes.map(size => <div key={size.id}><span>{size.name}</span>
          <button type="button" aria-label={`Delete ${size.name}`} onClick={() => remove(size.id)}>✕</button>
        </div>)}
        {!sizes.length && !error && <p className="phase5-empty">No sizes yet.</p>}
        {error && <div className="inline-error" role="alert">{error}</div>}
      </div>
      <div className="phase5-modal-actions"><button type="button" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}

export default function VoucherItemsPage({ company, onClose }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [sizesOpen, setSizesOpen] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [error, setError] = useState('');
  const screenRef = useRef(null);
  useArrowNav(screenRef, { onEscape: onClose, trapTab: false });

  async function reload() {
    setItems(await api(`/voucher-items?search=${encodeURIComponent(query)}`));
  }

  useEffect(() => {
    const timer = setTimeout(() => reload().catch(reason => setError(reason.message)), 120);
    return () => clearTimeout(timer);
  }, [query]);

  async function saveItem(value, addAnother) {
    const { id, ...body } = value;
    if (id) await api(`/voucher-items/${id}`, { method: 'PUT', body: JSON.stringify(body) });
    else await api('/voucher-items', { method: 'POST', body: JSON.stringify(body) });
    await reload();
    setEditing(addAnother ? { id: null } : null);
  }

  async function deleteItem() {
    try {
      await api(`/voucher-items/${confirmation.id}`, { method: 'DELETE' });
      setConfirmation(null);
      await reload();
    } catch (reason) {
      setConfirmation(null);
      setError(reason.message);
    }
  }

  return <main ref={screenRef} className="child-screen phase5-screen voucher-items-page">
    <TitleStrip title={`${company} - [Items]`} onClose={onClose} />
    <div className="phase5-list-toolbar voucher-items-toolbar">
      <label className="phase5-search">
        <span className="visually-hidden">Search voucher items</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
        <input value={query} placeholder="Search items…" onChange={event => setQuery(event.target.value)} />
      </label>
      <div className="voucher-items-toolbar-actions">
        <button type="button" className="secondary" onClick={() => setSizesOpen(true)}>Manage sizes</button>
        <button type="button" className="primary" onClick={() => setEditing({ id: null })}>＋ Add Item</button>
      </div>
    </div>
    <div className="table-wrap phase5-table-wrap">
      <table className="phase5-table voucher-items-table">
        <thead><tr><th>Sr</th><th>Item Name</th><th>Shades</th><th>Actions</th></tr></thead>
        <tbody>{items.map((item, index) => <tr key={item.id}>
          <td>{index + 1}</td><td>{item.name}</td>
          <td className="voucher-item-shades" title={item.shades.join(', ')}>
            {item.shades.join(', ') || '—'}
          </td>
          <td className="phase5-actions">
            <button type="button" className="secondary" onClick={() => setEditing(item)}>✎ Edit</button>
            <button type="button" className="danger-outline" onClick={() =>
              setConfirmation({ id: item.id, name: item.name })}>🗑 Delete</button>
          </td>
        </tr>)}
        {!items.length && <tr><td colSpan="4" className="phase5-empty">
          {query ? 'No items match your search.' : 'No voucher items yet — click + Add Item.'}
        </td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="phase5-list-footer">{items.length} {items.length === 1 ? 'item' : 'items'}</footer>
    {error && <div className="toast phase5-toast" role="alert">{error}
      <button type="button" aria-label="Dismiss" onClick={() => setError('')}>✕</button></div>}
    {editing && <ItemModal key={editing.id || 'new'} initial={editing} onSave={saveItem}
      onClose={() => setEditing(null)} />}
    {sizesOpen && <SizesModal onClose={() => setSizesOpen(false)} />}
    {confirmation && <MessageBox message={`Delete item "${confirmation.name}"?`}
      type="question" confirmation onYes={deleteItem} onNo={() => setConfirmation(null)} />}
  </main>;
}
