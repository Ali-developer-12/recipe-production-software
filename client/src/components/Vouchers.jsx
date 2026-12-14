import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { TitleStrip, Toolbar, FindPopup, MessageBox } from './Legacy.jsx';
import CustomerLookup from './CustomerLookup.jsx';
import DateInput from './DateInput.jsx';
import DecimalInput from './DecimalInput.jsx';
import useArrowNav from './useArrowNav.js';
import { formatMoney } from '../utils.js';

function todayIso() {
  const date = new Date();
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function displayDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return iso || '';
  const [year, month, day] = iso.split('-');
  return `${day}-${month}-${year}`;
}

function lineAmount(line) {
  if (line.rate === '' || line.rate == null) return 0;
  const result = Number(line.qty || 0) * Number(line.rate || 0);
  return Number.isFinite(result) ? result : 0;
}

export default function VouchersPage({ company, initialVoucherId = null, initialPrint = false, onClose }) {
  const [voucherList, setVoucherList] = useState([]);
  const [voucher, setVoucher] = useState(null);
  const [voucherDate, setVoucherDate] = useState(todayIso());
  const [voucherNo, setVoucherNo] = useState('');
  const [customer, setCustomer] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState([]);
  const [baseline, setBaseline] = useState('');
  const [toast, setToast] = useState('');
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findRows, setFindRows] = useState([]);
  const [findValue, setFindValue] = useState('%');
  const [printOpen, setPrintOpen] = useState(false);
  const [productLookupOpen, setProductLookupOpen] = useState(false);
  const [shadeLookupOpen, setShadeLookupOpen] = useState(false);
  const [products, setProducts] = useState([]);
  const [shades, setShades] = useState([]);
  const [sizes, setSizes] = useState([]);
  const [item, setItem] = useState(null);
  const [shade, setShade] = useState('');
  const [size, setSize] = useState('');
  const [qty, setQty] = useState('');
  const [rate, setRate] = useState('');
  const [editIndex, setEditIndex] = useState(-1);
  const [selectedLine, setSelectedLine] = useState(-1);
  const screenRef = useRef(null);
  const itemRef = useRef(null);
  const shadeRef = useRef(null);
  const sizeRef = useRef(null);
  const qtyRef = useRef(null);
  const rateRef = useRef(null);
  const lineRefs = useRef([]);
  useArrowNav(screenRef, { trapTab: false, onEscape: () => {
    if (dirty) setConfirmation({
      type: 'unsaved-new',
      yes: () => { setConfirmation(null); onClose(); },
      no: () => setConfirmation(null),
      cancel: () => setConfirmation(null)
    });
    else onClose();
  } });

  const dirtyState = JSON.stringify({ voucherDate, customer: customer?.id || null, remarks, lines });
  const dirty = Boolean(voucher ? baseline !== dirtyState : customer || remarks || lines.length);
  const hasRates = lines.some(line => line.rate !== '' && line.rate != null);
  const totalAmount = lines.reduce((sum, line) => sum + lineAmount(line), 0);
  const totalQty = lines.reduce((sum, line) => sum + Number(line.qty || 0), 0);

  async function refreshList() {
    setVoucherList(await api('/vouchers'));
  }

  async function previewNo(date = voucherDate) {
    try {
      const result = await api(`/vouchers/next-no?date=${encodeURIComponent(date)}`);
      setVoucherNo(result.voucher_no);
    } catch {
      setVoucherNo('');
    }
  }

  async function loadVoucher(row) {
    const saved = await api(`/vouchers/${row.id}`);
    setVoucher(saved);
    setVoucherDate(saved.voucher_date);
    setVoucherNo(saved.voucher_no);
    setCustomer({
      id: saved.customer_id,
      customer_no: saved.customer_no,
      name: saved.customer_name,
      city: saved.customer_city || '',
      phone: saved.customer_phone || ''
    });
    setRemarks(saved.remarks || '');
    setLines(saved.lines.map(line => ({
      product_id: line.product_id,
      item_name: line.item_name,
      shade: line.shade || '',
      size: line.size || '',
      qty: String(line.qty),
      rate: line.rate == null ? '' : String(line.rate)
    })));
    setEditIndex(-1);
    setSelectedLine(saved.lines.length ? 0 : -1);
    setBaseline(JSON.stringify({
      voucherDate: saved.voucher_date,
      customer: saved.customer_id,
      remarks: saved.remarks || '',
      lines: saved.lines.map(line => ({
        product_id: line.product_id,
        item_name: line.item_name,
        shade: line.shade || '',
        size: line.size || '',
        qty: String(line.qty),
        rate: line.rate == null ? '' : String(line.rate)
      }))
    }));
    return saved;
  }

  async function newVoucher() {
    const reset = async () => {
      setConfirmation(null);
      setVoucher(null);
      setVoucherDate(todayIso());
      setCustomer(null);
      setRemarks('');
      setLines([]);
      setEditIndex(-1);
      setSelectedLine(-1);
      setBaseline('');
      await previewNo(todayIso());
      setTimeout(() => document.querySelector('[data-voucher-date]')?.focus(), 0);
    };
    if (dirty) setConfirmation({ type: 'unsaved-new', yes: reset, no: () => setConfirmation(null) });
    else await reset();
  }

  function requestClose() {
    if (dirty) setConfirmation({
      type: 'unsaved-new',
      yes: () => { setConfirmation(null); onClose(); },
      no: () => setConfirmation(null),
      cancel: () => setConfirmation(null)
    });
    else onClose();
  }

  useEffect(() => {
    refreshList().catch(error => setMessage(error.message));
    previewNo(todayIso());
    if (initialVoucherId) {
      loadVoucher({ id: initialVoucherId })
        .then(() => { if (initialPrint) setPrintOpen(true); })
        .catch(error => setMessage(error.message));
    }
    api('/vouchers/sizes').then(setSizes).catch(() => setSizes([]));
    api('/vouchers/lookup/products').then(setProducts).catch(() => setProducts([]));
    const handler = event => {
      if (document.activeElement?.closest('.modal-shade')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveVoucher();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        newVoucher();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        printVoucher();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  async function openFind() {
    setFindRows(await api('/vouchers'));
    setFindValue('%');
    setFindOpen(true);
  }

  async function openProductLookup() {
    setFindRows(products.map(row => ({ id: row.id, name: row.name })));
    setFindValue('%');
    setProductLookupOpen(true);
  }

  async function chooseProduct(row) {
    setItem(row);
    setShade('');
    setProductLookupOpen(false);
    try {
      const options = await api(`/vouchers/lookup/products/${row.id}/shades`);
      setShades(options.map(option => ({ id: option.id, name: option.type })));
      setTimeout(() => {
        if (options.length) shadeRef.current?.focus();
        else sizeRef.current?.focus();
      }, 0);
    } catch {
      setShades([]);
      setTimeout(() => sizeRef.current?.focus(), 0);
    }
  }

  function openShadeLookup() {
    if (!item || !shades.length) return;
    setFindRows(shades);
    setFindValue('%');
    setShadeLookupOpen(true);
  }

  function clearAddBlock() {
    setItem(null);
    setShade('');
    setSize('');
    setQty('');
    setRate('');
    setEditIndex(-1);
    setTimeout(() => itemRef.current?.focus(), 0);
  }

  function addLine(event) {
    event?.preventDefault();
    if (!item) {
      setMessage('Select an item');
      return;
    }
    if (shades.length && !shade) {
      setMessage('Shade is required for this item');
      return;
    }
    const qtyText = String(qty).trim();
    if (!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(qtyText) || Number(qtyText) <= 0) {
      setMessage('Quantity must be greater than 0 and have at most 3 decimals');
      return;
    }
    const rateText = String(rate).trim();
    if (rateText && (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(rateText) || Number(rateText) < 0)) {
      setMessage('Rate must be non-negative and have at most 2 decimals');
      return;
    }
    const nextLine = {
      product_id: item.id,
      item_name: item.name,
      shade,
      size: String(size).trim(),
      qty: qtyText,
      rate: rateText
    };
    setLines(current => editIndex >= 0
      ? current.map((line, index) => index === editIndex ? nextLine : line)
      : [...current, nextLine]);
    clearAddBlock();
  }

  function editLine(index) {
    const line = lines[index];
    if (!line) return;
    setEditIndex(index);
    setItem({ id: line.product_id, name: line.item_name });
    setShade(line.shade || '');
    setSize(line.size || '');
    setQty(String(line.qty));
    setRate(line.rate == null ? '' : String(line.rate));
    setTimeout(() => qtyRef.current?.focus(), 0);
  }

  async function saveVoucher() {
    if (!customer) {
      setMessage('Select a customer');
      return;
    }
    if (!lines.length) {
      setMessage('At least one voucher line is required');
      return;
    }
    try {
      let saved;
      const payload = {
        voucher_date: voucherDate,
        customer_id: customer.id,
        remarks,
        lines
      };
      if (voucher?.id) {
        await api(`/vouchers/${voucher.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        saved = await api(`/vouchers/${voucher.id}`);
      } else {
        saved = await api('/vouchers', { method: 'POST', body: JSON.stringify(payload) });
        saved = await api(`/vouchers/${saved.id}`);
      }
      await loadVoucher(saved);
      await refreshList();
      setToast(`Voucher ${saved.voucher_no} saved`);
      setTimeout(() => setToast(''), 2500);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function deleteVoucher() {
    if (!voucher?.id) return;
    try {
      await api(`/vouchers/${voucher.id}`, { method: 'DELETE' });
      setConfirmation(null);
      setVoucher(null);
      setVoucherDate(todayIso());
      setCustomer(null);
      setRemarks('');
      setLines([]);
      setEditIndex(-1);
      setSelectedLine(-1);
      setBaseline('');
      await previewNo(todayIso());
      await refreshList();
      setToast('Voucher deleted');
      setTimeout(() => setToast(''), 2500);
    } catch (error) {
      setConfirmation(null);
      setMessage(error.message);
    }
  }

  function requestDelete() {
    if (!voucher?.id) return;
    setConfirmation({ type: 'delete', yes: deleteVoucher, no: () => setConfirmation(null) });
  }

  function printVoucher() {
    if (!voucher?.id) {
      setConfirmation({
        type: 'unsaved-print',
        yes: async () => {
          setConfirmation(null);
          await saveVoucher();
          setPrintOpen(true);
        },
        no: () => setConfirmation(null),
        cancel: () => setConfirmation(null)
      });
      return;
    }
    setPrintOpen(true);
  }

  async function navigateVoucher(index) {
    const row = voucherList[index];
    if (row) await loadVoucher(row);
  }

  const printLines = lines;

  return <main ref={screenRef} className="child-screen phase5-screen vouchers-page">
    <TitleStrip title={`${company} - [Issue Voucher]`} onClose={requestClose} dirty={dirty} />
    <Toolbar actions={[
      { label: 'New', onClick: newVoucher },
      { label: 'Save', onClick: saveVoucher },
      { label: 'Delete', onClick: requestDelete },
      { label: 'First', onClick: () => navigateVoucher(0) },
      { label: 'Prev', onClick: () => navigateVoucher(Math.max(0, voucherList.findIndex(row => row.id === voucher?.id) - 1)) },
      { label: 'Next', onClick: () => navigateVoucher(Math.min(voucherList.length - 1, voucherList.findIndex(row => row.id === voucher?.id) + 1)) },
      { label: 'Last', onClick: () => navigateVoucher(voucherList.length - 1) },
      { label: 'Find', onClick: openFind },
      { label: 'Print', onClick: printVoucher }
    ]} />
    <div className="voucher-layout">
      <BlockVoucherHeader>
        <div className="voucher-header-grid form-grid">
          <label>Voucher No
            <input className="readonly" readOnly value={voucherNo} />
          </label>
          <label>Date
            <DateInput data-voucher-date required value={voucherDate} onChange={setVoucherDate} />
          </label>
          <label>Customer
            <CustomerLookup value={customer} onChange={setCustomer} />
          </label>
          <label>Remarks
            <input value={remarks} onChange={event => setRemarks(event.target.value)} />
          </label>
        </div>
      </BlockVoucherHeader>
      <BlockVoucherHeader title="ADD GOODS">
        <div className="voucher-add-grid">
          <label>Item
            <button type="button" ref={itemRef} data-nav-field className="lookup-field-button"
              onClick={openProductLookup} onKeyDown={event => {
                if (event.key === 'Enter' || event.key === 'F4') {
                  event.preventDefault();
                  openProductLookup();
                }
              }} title={item?.name || 'Select item'}>
              <span className="lookup-field-label">{item?.name || 'Select item'}</span><span>...</span></button>
          </label>
          <label>Shade
            <button type="button" ref={shadeRef} data-nav-field className="lookup-field-button"
              disabled={!shades.length} onClick={openShadeLookup} title={shade || 'Select shade'}>
              <span className="lookup-field-label">{shade || 'Select shade'}</span><span>...</span></button>
          </label>
          <label>Size
            <input ref={sizeRef} list="voucher-size-options" value={size}
              onChange={event => setSize(event.target.value)}
              placeholder="GALLON / BKT / BAG" />
            <datalist id="voucher-size-options">{sizes.map(option =>
              <option key={option} value={option} />)}</datalist>
          </label>
          <label>Qty
            <DecimalInput ref={qtyRef} maxDecimals={3} value={qty}
              onChange={event => setQty(event.target.value)} />
          </label>
          <label>Rate
            <DecimalInput ref={rateRef} maxDecimals={2} value={rate}
              onChange={event => setRate(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') addLine(event); }} />
          </label>
          <div className="voucher-add-actions">
            <button type="button" className="primary" onClick={addLine}>
              {editIndex >= 0 ? 'Update' : '+ Add'}
            </button>
            {editIndex >= 0 && <button type="button" onClick={clearAddBlock}>Cancel edit</button>}
          </div>
        </div>
      </BlockVoucherHeader>
      <div className="table-wrap phase5-table-wrap voucher-table-wrap">
        <table className="phase5-table voucher-table">
          <thead><tr><th>Sr</th><th>Item Name</th><th>Shade</th><th>Size</th>
            <th className="numeric">Qty</th>{hasRates && <><th className="numeric">Rate</th><th className="numeric">Amount</th></>}
            <th>Actions</th></tr></thead>
          <tbody>
            {lines.map((line, index) => <tr key={`${line.product_id}-${index}`}
              ref={element => { lineRefs.current[index] = element; }}
              tabIndex={0}
              className={selectedLine === index ? 'selected' : ''}
              onFocus={() => setSelectedLine(index)}
              onKeyDown={event => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === 'F2') { event.preventDefault(); editLine(index); }
                if (event.key === 'Delete') {
                  event.preventDefault();
                  setConfirmation({
                    type: 'delete-line',
                    yes: () => { setLines(current => current.filter((_line, lineIndex) => lineIndex !== index)); setConfirmation(null); },
                    no: () => setConfirmation(null)
                  });
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  const next = index + (event.key === 'ArrowDown' ? 1 : -1);
                  if (lineRefs.current[next]) {
                    event.preventDefault();
                    lineRefs.current[next].focus();
                  }
                }
              }}>
              <td>{index + 1}</td><td>{line.item_name}</td><td>{line.shade}</td><td>{line.size}</td>
              <td className="numeric">{Number(line.qty).toFixed(3)}</td>
              {hasRates && <><td className="numeric">{line.rate === '' ? '' : formatMoney(line.rate)}</td>
                <td className="numeric">{line.rate === '' ? '' : formatMoney(lineAmount(line))}</td></>}
              <td className="phase5-actions">
                <button type="button" className="secondary" onClick={() => editLine(index)}>✎ Edit</button>
                <button type="button" className="danger-outline" onClick={() => setConfirmation({
                  type: 'delete-line',
                  yes: () => { setLines(current => current.filter((_line, lineIndex) => lineIndex !== index)); setConfirmation(null); },
                  no: () => setConfirmation(null)
                })}>🗑 Delete</button>
              </td>
            </tr>)}
            {!lines.length && <tr><td colSpan={hasRates ? 8 : 6} className="phase5-empty">No goods added.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
    <footer className="voucher-footer">
      <span>Lines: {lines.length} · Total Qty: {totalQty.toFixed(3)}</span>
      {hasRates && <strong>Total Amount: {formatMoney(totalAmount)}</strong>}
      <button type="button" className="primary" onClick={printVoucher}>Print</button>
    </footer>
    {findOpen && <FindPopup title="Voucher" rows={findRows.map(row =>
      ({ id: row.id, name: `${row.voucher_no} — ${row.customer_name} — ${displayDate(row.voucher_date)}` }))}
      value={findValue} onValue={setFindValue}
      onOk={async id => {
        setFindOpen(false);
        const row = findRows.find(candidate => String(candidate.id) === String(id));
        if (row) await loadVoucher(row);
      }} onCancel={() => setFindOpen(false)} />}
    {productLookupOpen && <FindPopup title="Item" rows={findRows} value={findValue}
      onValue={setFindValue} onOk={id => {
        const row = products.find(candidate => String(candidate.id) === String(id));
        if (row) chooseProduct(row);
      }} onCancel={() => setProductLookupOpen(false)} />}
    {shadeLookupOpen && <FindPopup title="Shade" rows={findRows} value={findValue}
      onValue={setFindValue} onOk={id => {
        const row = shades.find(candidate => String(candidate.id) === String(id));
        if (row) { setShade(row.name); setShadeLookupOpen(false); setTimeout(() => sizeRef.current?.focus(), 0); }
      }} onCancel={() => setShadeLookupOpen(false)} />}
    {confirmation && <MessageBox message={
      confirmation.type === 'delete' ? 'Delete the selected voucher?' :
      confirmation.type === 'delete-line' ? 'Delete the selected line?' :
      confirmation.type === 'unsaved-print' ? 'Save this voucher before printing?' :
      'Unsaved changes. Leave this voucher?'
    } type="question" confirmation onYes={confirmation.yes}
      onNo={confirmation.no} onCancel={confirmation.cancel} threeChoice={confirmation.type === 'unsaved-print' || confirmation.type === 'unsaved-new'} />}
    {message && <MessageBox message={message} type="warning" close={() => setMessage('')} />}
    {toast && <div className="toast phase5-toast" role="status">{toast}</div>}
    {printOpen && <VoucherPrintPreview company={company} voucher={{
      voucher_no: voucherNo,
      voucher_date: displayDate(voucherDate),
      customer,
      remarks,
      lines: printLines
    }} onClose={() => setPrintOpen(false)} />}
  </main>;
}

function BlockVoucherHeader({ title, children }) {
  return <section className="voucher-block">
    {title && <div className="voucher-block-caption">{title}</div>}
    {children}
  </section>;
}

function VoucherPrintPreview({ company, voucher, onClose }) {
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });
  const hasRates = voucher.lines.some(line => line.rate !== '' && line.rate != null);
  const totalAmount = voucher.lines.reduce((sum, line) => sum + lineAmount(line), 0);
  const totalQty = voucher.lines.reduce((sum, line) => sum + Number(line.qty || 0), 0);
  const now = new Date();
  const printed = `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return <div className="modal-shade print-modal">
    <section ref={rootRef} className="print-preview-shell" role="dialog"
      aria-modal="true" aria-label="Print Preview">
      <div className="print-toolbar"><strong>Print Preview</strong>
        <div><button type="button" onClick={() => window.print()}>Print</button>
          <button type="button" onClick={onClose}>Close</button></div>
      </div>
      <article className="print-sheet voucher-print-sheet">
        <header className="voucher-print-header">
          <strong>{company}</strong>
          <div><b>ISSUE VOUCHER</b><span>Voucher No: {voucher.voucher_no}</span>
            <span>Date: {voucher.voucher_date}</span></div>
        </header>
        <div className="voucher-print-party">
          <strong>Customer:</strong>
          <div>{voucher.customer?.name || ''}
            {voucher.customer?.customer_no ? <span>Customer No: {voucher.customer.customer_no}</span> : null}
            {(voucher.customer?.city || voucher.customer?.phone) &&
              <span>{[voucher.customer?.city, voucher.customer?.phone].filter(Boolean).join(' · ')}</span>}
          </div>
        </div>
        {voucher.remarks && <div className="voucher-print-remarks">Remarks: {voucher.remarks}</div>}
        <table className="voucher-print-table">
          <thead><tr><th>Sr</th><th>Item</th><th>Shade</th><th>Size</th><th>Qty</th>
            {hasRates && <><th>Rate</th><th>Amount</th></>}</tr></thead>
          <tbody>{voucher.lines.map((line, index) => <tr key={index}>
            <td>{index + 1}</td><td>{line.item_name}</td><td>{line.shade}</td><td>{line.size}</td>
            <td className="numeric">{Number(line.qty).toFixed(3)}</td>
            {hasRates && <><td className="numeric">{line.rate === '' ? '' : formatMoney(line.rate)}</td>
              <td className="numeric">{line.rate === '' ? '' : formatMoney(lineAmount(line))}</td></>}
          </tr>)}</tbody>
          <tfoot><tr><td colSpan={hasRates ? 5 : 5}><strong>Total items: {voucher.lines.length} · Total qty: {totalQty.toFixed(3)}</strong></td>
            {hasRates && <td colSpan="2"><strong>Total Amount: {formatMoney(totalAmount)}</strong></td>}</tr></tfoot>
        </table>
        <div className="voucher-signatures"><span>Issued by: ____________</span><span>Received by: ____________</span></div>
        <footer className="voucher-print-footer"><span>Printed on {printed}</span><span>Page 1 of 1</span></footer>
      </article>
    </section>
  </div>;
}
