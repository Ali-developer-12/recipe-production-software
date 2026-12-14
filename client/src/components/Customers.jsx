import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { TitleStrip } from './Legacy.jsx';
import DecimalInput from './DecimalInput.jsx';
import useArrowNav from './useArrowNav.js';
import { formatBalance } from '../utils.js';

function CustomerModal({ initial, onSave, onClose }) {
  const [form, setForm] = useState({
    customer_no: initial?.customer_no || '',
    name: initial?.name || '',
    contact_name: initial?.contact_name || '',
    phone: initial?.phone || '',
    opening_balance: initial?.opening_balance == null ? '0' : String(initial.opening_balance)
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });

  function setField(field, value) {
    setForm(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: '', general: '' }));
  }

  async function submit(event, addAnother = false) {
    event?.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Name is required';
    if (!/^[-+]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(form.opening_balance.trim()) &&
        form.opening_balance.trim() !== '') {
      nextErrors.opening_balance = 'Opening balance must have at most 2 decimals';
    }
    if (form.phone && !/^[0-9 +\-]+$/.test(form.phone)) {
      nextErrors.phone = 'Phone may contain only digits, spaces, + and -';
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setBusy(true);
    try {
      await onSave(form, addAnother);
      if (addAnother && !initial?.id) {
        setForm({ customer_no: '', name: '', contact_name: '', phone: '', opening_balance: '0' });
        requestAnimationFrame(() => rootRef.current?.querySelector('[data-autofocus]')?.focus());
      }
    } catch (error) {
      setErrors({ general: error.message });
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-shade phase5-modal-shade">
    <section ref={rootRef} className="phase5-modal customer-modal" role="dialog"
      aria-modal="true" aria-label={initial?.id ? 'Edit Customer' : 'Add Customer'}>
      <header className="phase5-modal-title">
        <strong>{initial?.id ? 'Edit Customer' : 'Add Customer'}</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      <form className="phase5-form customer-form form-grid" onSubmit={event => submit(event)}>
        <label>Customer No<input className="readonly" readOnly value={form.customer_no || 'Assigned on save'} /></label>
        <label>Shop Name*<input data-autofocus value={form.name}
          onChange={event => setField('name', event.target.value)} /></label>
        {errors.name && <div className="inline-error" role="alert">{errors.name}</div>}
        <label>Customer Name<input value={form.contact_name}
          onChange={event => setField('contact_name', event.target.value)} /></label>
        <label>Phone Number<input value={form.phone} onChange={event => setField('phone', event.target.value)} /></label>
        {errors.phone && <div className="inline-error" role="alert">{errors.phone}</div>}
        <label>Opening Balance
          <DecimalInput allowNegative maxDecimals={2} value={form.opening_balance}
            onChange={event => setField('opening_balance', event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') submit(event);
            }} />
        </label>
        <small className="customer-balance-hint">+ = customer owes us · − = advance paid by customer</small>
        {errors.opening_balance && <div className="inline-error" role="alert">{errors.opening_balance}</div>}
        {errors.general && <div className="inline-error" role="alert">{errors.general}</div>}
      </form>
      <div className="phase5-modal-actions">
        <button type="button" className="primary" disabled={busy} onClick={event => submit(event)}>Save</button>
        {!initial?.id && <button type="button" disabled={busy}
          onClick={event => submit(event, true)}>Save &amp; Add Another</button>}
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </section>
  </div>;
}

function ConfirmCustomer({ customer, onYes, onNo }) {
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onNo, autoFocus: true });
  return <div className="modal-shade phase5-modal-shade">
    <section ref={rootRef} className="phase5-modal customer-confirm" role="dialog"
      aria-modal="true" aria-label="Delete Customer">
      <header className="phase5-modal-title"><strong>Delete Customer</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onNo}>✕</button>
      </header>
      <div className="phase5-confirm-content"><p>Delete customer {customer.name}?</p></div>
      <div className="phase5-modal-actions">
        <button type="button" className="primary" onClick={onYes}>Yes</button>
        <button type="button" onClick={onNo}>No</button>
      </div>
    </section>
  </div>;
}

function CustomerDetails({ customer, onClose, onOpenVoucher }) {
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });

  useEffect(() => {
    api(`/customers/${customer.id}/vouchers`).then(setDetails).catch(reason => setError(reason.message));
  }, [customer.id]);

  return <div className="modal-shade phase5-modal-shade">
    <section ref={rootRef} className="phase5-modal customer-details-modal" role="dialog"
      aria-modal="true" aria-label={`Customer — ${customer.customer_no} ${customer.name}`}>
      <header className="phase5-modal-title">
        <strong>Customer — {customer.customer_no} {customer.name}</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      {details && <div className="customer-details-body">
        <dl className="customer-details-fields">
          <div><dt>Customer No</dt><dd>{details.customer.customer_no}</dd></div>
          <div><dt>Shop Name</dt><dd>{details.customer.name}</dd></div>
          <div><dt>Customer Name</dt><dd>{details.customer.contact_name}</dd></div>
          <div><dt>Phone Number</dt><dd>{details.customer.phone}</dd></div>
          <div><dt>Opening Balance</dt><dd>{formatBalance(details.customer.opening_balance)}</dd></div>
        </dl>
        <div className="table-wrap phase5-table-wrap">
          <table className="phase5-table customer-vouchers-table">
            <thead><tr><th>Voucher No</th><th>Date</th><th>Remarks</th>
              <th className="numeric">Total Quantity</th><th>Actions</th></tr></thead>
            <tbody>{details.vouchers.map(row => <tr key={row.id} tabIndex={0}
              onDoubleClick={() => onOpenVoucher(row.id, false)}
              onKeyDown={event => {
                if (event.target === event.currentTarget && event.key === 'Enter') {
                  event.preventDefault();
                  onOpenVoucher(row.id, false);
                }
              }}>
              <td>{row.voucher_no}</td><td>{row.voucher_date.split('-').reverse().join('-')}</td><td>{row.remarks}</td>
              <td className="numeric">{row.total_qty}</td>
              <td><button type="button" aria-label={`Print voucher ${row.voucher_no}`}
                title="Print" onClick={() => onOpenVoucher(row.id, true)}>🖨</button></td>
            </tr>)}
            {!details.vouchers.length && <tr><td colSpan="5" className="phase5-empty">No vouchers for this customer.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>}
      {error && <div className="inline-error" role="alert">{error}</div>}
      {!details && !error && <p className="phase5-empty">Loading customer details…</p>}
      <div className="phase5-modal-actions">
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </section>
  </div>;
}

export default function CustomersPage({ company, onClose, onOpenVoucher }) {
  const [customers, setCustomers] = useState([]);
  const [query, setQuery] = useState('');
  const [form, setForm] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [viewCustomer, setViewCustomer] = useState(null);
  const [toast, setToast] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [flashId, setFlashId] = useState(null);
  const searchRef = useRef(null);
  const rowRefs = useRef({});
  const screenRef = useRef(null);
  const toastTimer = useRef(null);
  useArrowNav(screenRef, { onEscape: onClose, trapTab: false });

  async function reload(preferredId = selectedId) {
    const rows = await api(`/customers?search=${encodeURIComponent(query)}`);
    setCustomers(rows);
    if (!rows.some(row => Number(row.id) === Number(preferredId))) {
      setSelectedId(rows[0]?.id || null);
    }
  }

  function showToast(text) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2500);
  }

  useEffect(() => {
    const timer = setTimeout(() => reload(), 150);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    reload().then(() => searchRef.current?.focus()).catch(error => showToast(error.message));
    const handler = event => {
      if (document.activeElement?.closest('.modal-shade')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setForm({ id: null });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      clearTimeout(toastTimer.current);
    };
  }, []);

  async function saveCustomer(values, addAnother) {
    const wasEdit = Boolean(form?.id);
    let savedId = form?.id;
    if (wasEdit) {
      await api(`/customers/${form.id}`, {
        method: 'PUT',
        body: JSON.stringify(values)
      });
    } else {
      const saved = await api('/customers', {
        method: 'POST',
        body: JSON.stringify(values)
      });
      savedId = saved.id;
    }
    await reload(savedId);
    setFlashId(savedId);
    setSelectedId(savedId);
    setTimeout(() => setFlashId(null), 600);
    showToast(wasEdit ? 'Customer updated.' : 'Customer added.');
    requestAnimationFrame(() => rowRefs.current[savedId]?.scrollIntoView?.({ block: 'nearest' }));
    if (!addAnother || wasEdit) setForm(null);
  }

  async function deleteCustomer() {
    try {
      await api(`/customers/${confirmation.id}`, { method: 'DELETE' });
      setConfirmation(null);
      await reload(null);
      showToast('Customer deleted.');
    } catch (error) {
      setConfirmation(null);
      setToast(error.message);
      setTimeout(() => setToast(''), 2500);
    }
  }

  function openForm(row = null) {
    setForm(row ? { ...row, id: row.id } : { id: null });
  }

  return <main ref={screenRef} className="child-screen phase5-screen customers-page">
    <TitleStrip title={`${company} - [Customers]`} onClose={onClose} />
    <div className="phase5-list-toolbar customers-toolbar">
      <label className="phase5-search">
        <span className="visually-hidden">Search customer number, shop name, customer name or phone</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
        <input ref={searchRef} data-autofocus value={query}
          placeholder="Search no, shop name, customer name or phone…"
          onChange={event => setQuery(event.target.value)} />
      </label>
      <button type="button" className="primary" onClick={() => openForm()}><span aria-hidden="true">＋</span> Add Customer</button>
    </div>
    <div className="table-wrap phase5-table-wrap">
      <table className="phase5-table customers-table">
        <thead><tr><th>Sr</th><th>Customer No</th><th>Shop Name</th><th>Customer Name</th>
          <th>Phone</th><th className="numeric">Opening Balance</th><th>Actions</th></tr></thead>
        <tbody>
          {customers.map((row, index) => <tr key={row.id}
            ref={element => { rowRefs.current[row.id] = element; }}
            tabIndex={0}
            className={`${selectedId === row.id ? 'selected' : ''} ${flashId === row.id ? 'phase5-flash-row' : ''}`}
            onFocus={() => setSelectedId(row.id)}
            onClick={() => setSelectedId(row.id)}
            onDoubleClick={() => setViewCustomer(row)}
            onKeyDown={event => {
              if (event.target !== event.currentTarget) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                setViewCustomer(row);
              } else if (event.key === 'F2') {
                event.preventDefault();
                openForm(row);
              } else if (event.key === 'Delete') {
                event.preventDefault();
                setConfirmation(row);
              } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const next = index + (event.key === 'ArrowDown' ? 1 : -1);
                if (next >= 0 && next < customers.length) {
                  event.preventDefault();
                  rowRefs.current[customers[next].id]?.focus();
                }
              }
            }}>
            <td>{index + 1}</td><td>{row.customer_no}</td>
            <td title={row.name}>{row.name}</td><td title={row.contact_name}>{row.contact_name}</td><td>{row.phone}</td>
            <td className="numeric">{formatBalance(row.opening_balance)}</td>
            <td className="phase5-actions">
              <button type="button" className="secondary" onClick={() => setViewCustomer(row)}
                aria-label={`View ${row.name}`} title="View">👁 View</button>
              <button type="button" className="secondary" onClick={() => openForm(row)}
                aria-label={`Edit ${row.name}`}>✎ Edit</button>
              <button type="button" className="danger-outline" onClick={() => setConfirmation(row)}
                aria-label={`Delete ${row.name}`}>🗑 Delete</button>
            </td>
          </tr>)}
          {!customers.length && <tr><td colSpan="7" className="phase5-empty">
            {query ? 'No customers match your search.' : 'No customers yet — click + Add Customer.'}
          </td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="phase5-list-footer">{customers.length} {customers.length === 1 ? 'customer' : 'customers'}</footer>
    {form && <CustomerModal initial={form} onSave={saveCustomer} onClose={() => setForm(null)} />}
    {viewCustomer && <CustomerDetails customer={viewCustomer} onClose={() => setViewCustomer(null)}
      onOpenVoucher={(id, print) => {
        setViewCustomer(null);
        onOpenVoucher(id, print);
      }} />}
    {confirmation && <ConfirmCustomer customer={confirmation}
      onYes={deleteCustomer} onNo={() => setConfirmation(null)} />}
    {toast && <div className="toast phase5-toast" role="status">{toast}</div>}
  </main>;
}
