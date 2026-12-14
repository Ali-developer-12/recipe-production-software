import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { TitleStrip } from './Legacy.jsx';
import CustomerLookup from './CustomerLookup.jsx';
import DateInput from './DateInput.jsx';
import DecimalInput from './DecimalInput.jsx';
import useArrowNav from './useArrowNav.js';
import { formatMoney } from '../utils.js';

function pad(value) { return String(value).padStart(2, '0'); }

function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function monthStartIso() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-01`;
}

function displayDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return iso || '';
  const [year, month, day] = iso.split('-');
  return `${day}-${month}-${year}`;
}

function ReceiptModal({ initial, onSave, onClose }) {
  const [receiptNo, setReceiptNo] = useState(initial?.receipt_no || '');
  const [receiptDate, setReceiptDate] = useState(initial?.receipt_date || todayIso());
  const [customer, setCustomer] = useState(initial?.customer || null);
  const [amount, setAmount] = useState(initial?.amount == null ? '' : String(initial.amount));
  const [mode, setMode] = useState(initial?.mode || 'CASH');
  const [reference, setReference] = useState(initial?.reference || '');
  const [remarks, setRemarks] = useState(initial?.remarks || '');
  const [balanceHint, setBalanceHint] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(null);
  const customerRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });

  useEffect(() => {
    if (initial?.id) return;
    api(`/receipts/next-no?date=${encodeURIComponent(receiptDate)}`)
      .then(result => setReceiptNo(result.receipt_no))
      .catch(() => setReceiptNo(''));
  }, [receiptDate, initial?.id]);

  useEffect(() => {
    if (!customer?.id) {
      setBalanceHint('');
      return;
    }
    api(`/customers/${customer.id}/balance`)
      .then(result => setBalanceHint(
        `Current balance: ${formatMoney(Math.abs(result.balance))}${result.side ? ` ${result.side}` : ''}`
      ))
      .catch(() => setBalanceHint(''));
  }, [customer?.id]);

  async function submit(addAnother = false) {
    const nextErrors = {};
    if (!customer?.id) nextErrors.customer = 'Customer is required';
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount.trim()) ||
        Number(amount) <= 0) nextErrors.amount = 'Amount must be greater than 0 and have at most 2 decimals';
    if (reference.length > 60) nextErrors.reference = 'Reference must be at most 60 characters';
    if (remarks.length > 200) nextErrors.remarks = 'Remarks must be at most 200 characters';
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await onSave({
        receipt_date: receiptDate,
        customer_id: customer.id,
        amount,
        mode,
        reference,
        remarks
      }, addAnother);
      if (addAnother && !initial?.id) {
        setAmount('');
        setReference('');
        setRemarks('');
        setCustomer(null);
        setBalanceHint('');
        requestAnimationFrame(() => customerRef.current?.focus());
      }
    } catch (error) {
      setErrors({ general: error.message });
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-shade phase5-modal-shade">
    <section ref={rootRef} className="phase5-modal receipt-modal" role="dialog"
      aria-modal="true" aria-label={initial?.id ? 'Edit Receipt' : 'Add Receipt'}>
      <header className="phase5-modal-title">
        <strong>{initial?.id ? 'Edit Receipt' : 'Add Receipt'}</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      <form className="phase5-form receipt-form form-grid" onSubmit={event => {
        event.preventDefault();
        submit(false);
      }}>
        <label>Receipt No<input className="readonly" readOnly value={receiptNo} /></label>
        <label>Date<DateInput required value={receiptDate} onChange={setReceiptDate} /></label>
        <label>Customer
          <CustomerLookup inputRef={customerRef} autoFocus value={customer}
            onChange={setCustomer} />
        </label>
        {balanceHint && <small className="customer-balance-hint">{balanceHint}</small>}
        {errors.customer && <div className="inline-error" role="alert">{errors.customer}</div>}
        <label>Amount
          <DecimalInput className="receipt-amount-input" maxDecimals={2} value={amount}
            onChange={event => {
              setAmount(event.target.value);
              setErrors(current => ({ ...current, amount: '', general: '' }));
            }} />
        </label>
        {errors.amount && <div className="inline-error" role="alert">{errors.amount}</div>}
        <label>Mode
          <span className="receipt-mode-toggle" role="group" aria-label="Receipt mode">
            {['CASH', 'BANK', 'CHEQUE'].map(option => <button type="button" key={option}
              aria-pressed={mode === option}
              className={mode === option ? 'active' : ''}
              onKeyDown={event => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                  event.preventDefault();
                  const modes = ['CASH', 'BANK', 'CHEQUE'];
                  const nextIndex = (modes.indexOf(mode) +
                    (event.key === 'ArrowRight' ? 1 : -1) + modes.length) % modes.length;
                  setMode(modes[nextIndex]);
                  requestAnimationFrame(() =>
                    rootRef.current?.querySelector(`[aria-label="${modes[nextIndex]}"]`)?.focus());
                }
              }}
              aria-label={option}
              onClick={() => setMode(option)}>{option}</button>)}
          </span>
        </label>
        <label>Reference<input value={reference} maxLength={60}
          onChange={event => setReference(event.target.value)} /></label>
        {errors.reference && <div className="inline-error" role="alert">{errors.reference}</div>}
        <label>Remarks<input value={remarks} maxLength={200}
          onChange={event => setRemarks(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') submit(false);
          }} /></label>
        {errors.remarks && <div className="inline-error" role="alert">{errors.remarks}</div>}
        {errors.general && <div className="inline-error" role="alert">{errors.general}</div>}
      </form>
      <div className="phase5-modal-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => submit(false)}>Save</button>
        {!initial?.id && <button type="button" disabled={busy}
          onClick={() => submit(true)}>Save &amp; Add Another</button>}
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </section>
  </div>;
}

export default function ReceiptsPage({ company, onClose }) {
  const [receipts, setReceipts] = useState([]);
  const [customerFilter, setCustomerFilter] = useState(null);
  const [from, setFrom] = useState(monthStartIso());
  const [to, setTo] = useState(todayIso());
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [toast, setToast] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [flashId, setFlashId] = useState(null);
  const screenRef = useRef(null);
  const rowRefs = useRef({});
  const searchRef = useRef(null);
  useArrowNav(screenRef, { onEscape: onClose, trapTab: false });

  async function reload() {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (customerFilter?.id) params.set('customer_id', customerFilter.id);
    if (search.trim()) params.set('search', search.trim());
    setReceipts(await api(`/receipts?${params.toString()}`));
  }

  useEffect(() => {
    const timer = setTimeout(reload, 150);
    return () => clearTimeout(timer);
  }, [customerFilter?.id, from, to, search]);

  useEffect(() => {
    reload();
  }, []);

  function showToast(text) {
    setToast(text);
    setTimeout(() => setToast(''), 2500);
  }

  async function openEdit(row) {
    const saved = await api(`/receipts/${row.id}`);
    setForm({
      id: saved.id,
      receipt_no: saved.receipt_no,
      receipt_date: saved.receipt_date,
      customer: { id: saved.customer_id, name: saved.customer_name, city: '' },
      amount: String(saved.amount),
      mode: saved.mode,
      reference: saved.reference || '',
      remarks: saved.remarks || ''
    });
  }

  async function saveReceipt(values, addAnother) {
    const wasEdit = Boolean(form?.id);
    if (form?.id) {
      await api(`/receipts/${form.id}`, { method: 'PUT', body: JSON.stringify(values) });
    } else {
      await api('/receipts', { method: 'POST', body: JSON.stringify(values) });
    }
    await reload();
    showToast(wasEdit ? 'Receipt updated.' : 'Receipt saved.');
    if (!addAnother || wasEdit) setForm(null);
  }

  async function deleteReceipt(row) {
    await api(`/receipts/${row.id}`, { method: 'DELETE' });
    setConfirmation(null);
    await reload();
    showToast('Receipt deleted.');
  }

  const total = receipts.reduce((sum, row) => sum + Number(row.amount || 0), 0);

  return <main ref={screenRef} className="child-screen phase5-screen receipts-page">
    <TitleStrip title={`${company} - [Customer Receipts]`} onClose={onClose} />
    <div className="receipts-filter-bar">
      <label>Customer
        <span className="receipt-filter-customer">
          <CustomerLookup value={customerFilter} onChange={setCustomerFilter} placeholder="All customers" />
          {customerFilter && <button type="button" className="customer-clear" aria-label="Clear customer"
            onClick={() => setCustomerFilter(null)}>✕</button>}
        </span>
      </label>
      <label>From<DateInput value={from} required onChange={setFrom} /></label>
      <label>To<DateInput value={to} required onChange={setTo} /></label>
      <label className="phase5-search receipt-search">
        <span className="visually-hidden">Search reference or remarks</span>
        <input ref={searchRef} value={search} placeholder="Search reference or remarks…"
          onChange={event => setSearch(event.target.value)} />
      </label>
      <button type="button" className="primary" onClick={() => setForm({ id: null })}>＋ Add Receipt</button>
    </div>
    <div className="table-wrap phase5-table-wrap">
      <table className="phase5-table receipts-table">
        <thead><tr><th>Sr</th><th>Receipt No</th><th>Date</th><th>Customer</th>
          <th>Mode</th><th>Reference</th><th className="numeric">Amount</th><th>Actions</th></tr></thead>
        <tbody>
          {receipts.map((row, index) => <tr key={row.id}
            ref={element => { rowRefs.current[row.id] = element; }}
            tabIndex={0}
            className={`${selectedId === row.id ? 'selected' : ''} ${flashId === row.id ? 'phase5-flash-row' : ''}`}
            onFocus={() => setSelectedId(row.id)}
            onDoubleClick={() => openEdit(row)}
            onKeyDown={event => {
              if (event.target !== event.currentTarget) return;
              if (event.key === 'Enter' || event.key === 'F2') { event.preventDefault(); openEdit(row); }
              if (event.key === 'Delete') { event.preventDefault(); setConfirmation(row); }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const next = index + (event.key === 'ArrowDown' ? 1 : -1);
                if (rowRefs.current[receipts[next]?.id]) {
                  event.preventDefault();
                  rowRefs.current[receipts[next].id].focus();
                }
              }
            }}>
            <td>{index + 1}</td><td>{row.receipt_no}</td><td>{displayDate(row.receipt_date)}</td>
            <td title={row.customer_name}>{row.customer_name}</td><td>{row.mode}</td><td>{row.reference}</td>
            <td className="numeric">{formatMoney(row.amount)}</td>
            <td className="phase5-actions">
              <button type="button" className="secondary" onClick={() => openEdit(row)}>✎ Edit</button>
              <button type="button" className="danger-outline" onClick={() => setConfirmation(row)}>🗑 Delete</button>
            </td>
          </tr>)}
          {!receipts.length && <tr><td colSpan="8" className="phase5-empty">No receipts found.</td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="phase5-list-footer">
      {receipts.length} {receipts.length === 1 ? 'receipt' : 'receipts'} · Total {formatMoney(total)}
    </footer>
    {form && <ReceiptModal initial={form} onSave={saveReceipt} onClose={() => setForm(null)} />}
    {confirmation && <div className="modal-shade phase5-modal-shade">
      <section className="phase5-modal customer-confirm" role="dialog" aria-modal="true" aria-label="Delete Receipt">
        <header className="phase5-modal-title"><strong>Delete Receipt</strong>
          <button type="button" className="close-button" onClick={() => setConfirmation(null)}>✕</button>
        </header>
        <div className="phase5-confirm-content"><p>Delete receipt {confirmation.receipt_no}?</p></div>
        <div className="phase5-modal-actions">
          <button type="button" className="primary" onClick={() => deleteReceipt(confirmation)}>Yes</button>
          <button type="button" onClick={() => setConfirmation(null)}>No</button>
        </div>
      </section>
    </div>}
    {toast && <div className="toast phase5-toast" role="status">{toast}</div>}
  </main>;
}
