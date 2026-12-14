import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { TitleStrip } from './Legacy.jsx';
import CustomerLookup from './CustomerLookup.jsx';
import DateInput from './DateInput.jsx';
import useArrowNav from './useArrowNav.js';
import { formatMoney, formatBalance } from '../utils.js';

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

function DetailModal({ report, detail, onClose }) {
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });
  if (!detail) return null;
  return <div className="modal-shade phase5-modal-shade">
    <section ref={rootRef} className="phase5-modal ledger-detail-modal" role="dialog"
      aria-modal="true" aria-label={detail.type === 'VOUCHER' ? 'Voucher Detail' : 'Receipt Detail'}>
      <header className="phase5-modal-title">
        <strong>{detail.type === 'VOUCHER' ? 'Voucher Detail' : 'Receipt Detail'}</strong>
        <button type="button" className="close-button" onClick={onClose}>Close</button>
      </header>
      {detail.type === 'VOUCHER' ? <VoucherDetail data={detail.data} /> : <ReceiptDetail data={detail.data} />}
      <div className="phase5-modal-actions"><button type="button" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}

function VoucherDetail({ data }) {
  return <div className="ledger-detail-content">
    <div><b>Voucher:</b> {data.voucher_no}</div>
    <div><b>Date:</b> {displayDate(data.voucher_date)}</div>
    <div><b>Customer:</b> {data.customer_name}</div>
    <div className="table-wrap">
      <table className="phase5-table"><thead><tr><th>Sr</th><th>Item</th><th>Shade</th><th>Size</th><th>Qty</th></tr></thead>
      <tbody>{data.lines.map((line, index) => <tr key={index}>
        <td>{index + 1}</td><td>{line.item_name}</td><td>{line.shade}</td><td>{line.size}</td>
        <td className="numeric">{Number(line.qty).toFixed(3)}</td>
      </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

function ReceiptDetail({ data }) {
  return <div className="ledger-detail-content">
    <div><b>Receipt:</b> {data.receipt_no}</div>
    <div><b>Date:</b> {displayDate(data.receipt_date)}</div>
    <div><b>Customer:</b> {data.customer_name}</div>
    <div><b>Amount:</b> {formatMoney(data.amount)}</div>
    <div><b>Mode:</b> {data.mode}</div>
    {data.reference && <div><b>Reference:</b> {data.reference}</div>}
    {data.remarks && <div><b>Remarks:</b> {data.remarks}</div>}
  </div>;
}

function LedgerPrint({ company, report, onClose }) {
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });
  const opening = report.opening;
  const closing = report.closing;
  const now = new Date();
  const printed = `${String(now.getDate()).padStart(2, '0')}-${pad(now.getMonth() + 1)}-${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return <div className="modal-shade print-modal">
    <section ref={rootRef} className="print-preview-shell ledger-print-shell" role="dialog"
      aria-modal="true" aria-label="Print Preview">
      <div className="print-toolbar"><strong>Print Preview</strong>
        <div><button type="button" onClick={() => window.print()}>Print</button>
          <button type="button" onClick={onClose}>Close</button></div>
      </div>
      <article className="print-sheet ledger-print-sheet">
        <header className="ledger-print-header">
          <strong>{company}</strong>
          <div><b>CUSTOMER LEDGER</b><span>Period: {displayDate(report.from)} to {displayDate(report.to)}</span></div>
        </header>
        <div className="ledger-print-party"><b>Customer:</b><span>{report.customer.name}
          {(report.customer.city || report.customer.phone) &&
            <small>{[report.customer.city, report.customer.phone].filter(Boolean).join(' · ')}</small>}</span></div>
        <div className="ledger-summary-print">
          <div><span>Opening Balance</span><strong>{formatBalance(opening)}</strong></div>
          <div><span>Total Issued</span><strong>{formatMoney(report.totals.debit)}</strong></div>
          <div><span>Total Received</span><strong>{formatMoney(report.totals.credit)}</strong></div>
          <div><span>Closing Balance</span><strong>{formatBalance(closing)}</strong></div>
        </div>
        <table className="ledger-print-table">
          <thead><tr><th>Date</th><th>Doc No</th><th>Particulars</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead>
          <tbody>
            <tr><td>{displayDate(report.from)}</td><td>—</td><td>Opening Balance</td><td></td><td></td>
              <td className="numeric">{formatBalance(opening)}</td></tr>
            {report.rows.map((row, index) => <tr key={`${row.type}-${row.doc_no}-${index}`}>
              <td>{displayDate(row.date)}</td><td>{row.doc_no}</td><td>{row.particulars}</td>
              <td className="numeric">{row.debit == null ? '' : formatMoney(row.debit)}</td>
              <td className="numeric">{row.credit == null ? '' : formatMoney(row.credit)}</td>
              <td className="numeric">{formatBalance(row.balance)}</td>
            </tr>)}
            <tr className="ledger-print-closing"><td colSpan="3">Closing Balance</td>
              <td className="numeric">{formatMoney(report.totals.debit)}</td>
              <td className="numeric">{formatMoney(report.totals.credit)}</td>
              <td className="numeric">{formatBalance(closing)}</td></tr>
          </tbody>
        </table>
        {report.has_unpriced_vouchers && <p className="ledger-print-note">Some vouchers have no rates — their goods are listed but not included in the balance.</p>}
        <h3>Goods issued in this period</h3>
        <table className="ledger-print-goods"><thead><tr><th>Item</th><th>Shade</th><th>Size</th><th>Total Qty</th></tr></thead>
          <tbody>{report.goods.map((row, index) => <tr key={index}>
            <td>{row.item_name}</td><td>{row.shade}</td><td>{row.size}</td>
            <td className="numeric">{Number(row.total_qty).toFixed(3)}</td>
          </tr>)}</tbody>
        </table>
        <footer className="ledger-print-footer"><span>Printed on {printed}</span><span>Page 1 of 1</span></footer>
      </article>
    </section>
  </div>;
}

export default function LedgerPage({ company, onClose }) {
  const [customer, setCustomer] = useState(null);
  const [from, setFrom] = useState(monthStartIso());
  const [to, setTo] = useState(todayIso());
  const [report, setReport] = useState(null);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [hasShown, setHasShown] = useState(false);
  const screenRef = useRef(null);
  const rowRefs = useRef([]);
  useArrowNav(screenRef, { onEscape: onClose, trapTab: false });

  async function showReport() {
    if (!customer?.id) {
      setMessage('Select a customer');
      return;
    }
    try {
      const params = new URLSearchParams({ customer_id: customer.id, from, to });
      setReport(await api(`/ledger?${params.toString()}`));
      setHasShown(true);
      setMessage('');
    } catch (error) {
      setMessage(error.message);
    }
  }

  useEffect(() => {
    if (hasShown) showReport();
  }, [customer?.id, from, to]);

  function setRange(type) {
    const now = new Date();
    const iso = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    if (type === 'This Month') {
      setFrom(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`);
      setTo(todayIso());
    } else if (type === 'Last Month') {
      setFrom(iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      setTo(iso(new Date(now.getFullYear(), now.getMonth(), 0)));
    } else if (type === 'This Year') {
      setFrom(`${now.getFullYear()}-01-01`);
      setTo(todayIso());
    } else {
      setFrom('1900-01-01');
      setTo(todayIso());
    }
  }

  async function openDetail(row) {
    if (row.type === 'VOUCHER') setDetail({
      type: 'VOUCHER',
      data: await api(`/vouchers/${row.id}`)
    });
    else setDetail({
      type: 'RECEIPT',
      data: await api(`/receipts/${row.id}`)
    });
  }

  function printReport() {
    if (report) setPrintOpen(true);
  }

  return <main ref={screenRef} className="child-screen phase5-screen ledger-page">
    <TitleStrip title={`${company} - [Customer Ledger]`} onClose={onClose} />
    <div className="ledger-toolbar">
      <label>Customer<CustomerLookup value={customer} onChange={setCustomer} /></label>
      <label>From<DateInput value={from} required onChange={setFrom} /></label>
      <label>To<DateInput value={to} required onChange={setTo} /></label>
      <button type="button" className="primary" onClick={showReport}>Show</button>
      <div className="ledger-range-chips">
        {['This Month', 'Last Month', 'This Year', 'All'].map(label =>
          <button type="button" key={label} onClick={() => setRange(label)}>{label}</button>)}
      </div>
      <button type="button" className="ledger-print-button" disabled={!report} onClick={printReport}>Print</button>
    </div>
    {message && <div className="inline-error ledger-message" role="alert">{message}</div>}
    {!report && <div className="ledger-empty">Select a customer and choose a date range, then click Show.</div>}
    {report && <>
      {report.has_unpriced_vouchers && <div className="ledger-unpriced-note">
        Some vouchers have no rates — their goods are listed but not included in the balance.
      </div>}
      <div className="ledger-summary-cards">
        <div><span>Opening Balance</span><strong>{formatBalance(report.opening)}</strong></div>
        <div><span>Total Issued (Debit)</span><strong>{formatMoney(report.totals.debit)}</strong></div>
        <div><span>Total Received (Credit)</span><strong>{formatMoney(report.totals.credit)}</strong></div>
        <div className={report.closing < 0 ? 'credit' : ''}>
          <span>Closing Balance</span><strong>{formatBalance(report.closing)}</strong>
        </div>
      </div>
      <div className="table-wrap ledger-table-wrap">
        <table className="ledger-table">
          <thead><tr><th>Date</th><th>Type</th><th>Doc No</th><th>Particulars</th>
            <th>Debit</th><th>Credit</th><th>Balance</th></tr></thead>
          <tbody>
            <tr><td>{displayDate(report.from)}</td><td>Opening</td><td>—</td><td>Opening Balance</td>
              <td></td><td></td><td className="numeric">{formatBalance(report.opening)}</td></tr>
            {report.rows.map((row, index) => <tr key={`${row.type}-${row.doc_no}-${index}`}
              ref={element => { rowRefs.current[index] = element; }}
              tabIndex={0}
              onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); openDetail(row); }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  const next = index + (event.key === 'ArrowDown' ? 1 : -1);
                  if (rowRefs.current[next]) { event.preventDefault(); rowRefs.current[next].focus(); }
                }
              }}
              onClick={() => openDetail(row)}>
              <td>{displayDate(row.date)}</td>
              <td><span className={`ledger-type-chip ${row.type.toLowerCase()}`}>{row.type === 'VOUCHER' ? 'Voucher' : 'Receipt'}</span></td>
              <td>{row.doc_no}</td><td>{row.particulars}</td>
              <td className="numeric">{row.debit == null ? '' : formatMoney(row.debit)}</td>
              <td className="numeric">{row.credit == null ? '' : formatMoney(row.credit)}</td>
              <td className="numeric">{formatBalance(row.balance)}</td>
            </tr>)}
            {!report.rows.length && <tr><td colSpan="7" className="ledger-empty-row">No vouchers or receipts in this period</td></tr>}
            <tr className="ledger-closing-row"><td colSpan="6"><strong>Closing Balance</strong></td>
              <td className="numeric"><strong>{formatBalance(report.closing)}</strong></td></tr>
          </tbody>
        </table>
      </div>
      <section className="table-wrap ledger-goods">
        <h3>Goods issued in this period</h3>
        <table className="ledger-goods-table"><thead><tr><th>Item</th><th>Shade</th><th>Size</th><th>Total Qty</th></tr></thead>
          <tbody>{report.goods.map((row, index) => <tr key={index}><td>{row.item_name}</td><td>{row.shade}</td>
            <td>{row.size}</td><td className="numeric">{Number(row.total_qty).toFixed(3)}</td></tr>)}
            {!report.goods.length && <tr><td colSpan="4" className="ledger-empty-row">No goods issued in this period</td></tr>}
          </tbody>
        </table>
      </section>
    </>}
    {detail && <DetailModal report={report} detail={detail} onClose={() => setDetail(null)} />}
    {printOpen && <LedgerPrint company={company} report={report} onClose={() => setPrintOpen(false)} />}
  </main>;
}
