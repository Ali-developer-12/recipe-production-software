import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { api } from '../api.js';
import { TitleStrip, Toolbar, FindPopup, MessageBox } from './Legacy.jsx';
import CustomerLookup from './CustomerLookup.jsx';
import DateInput, { isValidIsoDate } from './DateInput.jsx';
import DecimalInput from './DecimalInput.jsx';
import useArrowNav from './useArrowNav.js';
import { buildChallanSummary } from '../../../shared/challanSummary.js';

const EMPTY_DRAFT = Object.freeze({ item: null, shade: '', size: '', qty: '' });
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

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

function dateInputIso(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value || ''));
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return isValidIsoDate(iso) ? iso : null;
}

function challanDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return iso || '';
  const [year, month, day] = iso.split('-');
  return `${day}-${MONTHS[Number(month) - 1]}-${year.slice(-2)}`;
}

function lineItemName(line) {
  return line.shade ? `${line.item_name} - ${line.shade}` : line.item_name;
}

function formatQuantity(value) {
  return new Decimal(String(value)).toString();
}

function voucherState(date, customerId, remarks, lines, draft = EMPTY_DRAFT) {
  return JSON.stringify({
    voucherDate: date,
    customer: customerId || null,
    remarks: remarks || '',
    lines,
    draft: {
      item: draft.item?.name || null,
      shade: draft.shade || '',
      size: draft.size || '',
      qty: draft.qty || ''
    }
  });
}

export default function VouchersPage({ company, initialVoucherId = null, initialPrint = false, onClose }) {
  const [voucherList, setVoucherList] = useState([]);
  const [voucher, setVoucher] = useState(null);
  const [voucherDate, setVoucherDate] = useState(todayIso());
  const [baseline, setBaseline] = useState(() =>
    voucherState(voucherDate, null, '', [], EMPTY_DRAFT));
  const [voucherNo, setVoucherNo] = useState('');
  const [customer, setCustomer] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState([]);
  const [toast, setToast] = useState('');
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findRows, setFindRows] = useState([]);
  const [findValue, setFindValue] = useState('%');
  const [printOpen, setPrintOpen] = useState(false);
  const [sizes, setSizes] = useState([]);
  const [voucherItems, setVoucherItems] = useState([]);
  const [item, setItem] = useState(null);
  const [shade, setShade] = useState('');
  const [size, setSize] = useState('');
  const [qty, setQty] = useState('');
  const [editIndex, setEditIndex] = useState(-1);
  const [selectedLine, setSelectedLine] = useState(-1);
  const screenRef = useRef(null);
  const customerRef = useRef(null);
  const remarksRef = useRef(null);
  const voucherDateRef = useRef(null);
  const itemRef = useRef(null);
  const shadeRef = useRef(null);
  const sizeRef = useRef(null);
  const qtyRef = useRef(null);
  const lineRefs = useRef([]);
  const actionRefs = useRef(null);
  const numberRequestRef = useRef(0);
  useArrowNav(screenRef, { trapTab: false, onEscape: () => requestLeave(onClose) });

  const draft = { item, shade, size, qty };
  const dirtyState = voucherState(voucherDate, customer?.id, remarks, lines, draft);
  const dirty = baseline !== dirtyState;
  const challanSummary = buildChallanSummary(lines);
  const totalQty = challanSummary.total;

  async function refreshList() {
    setVoucherList(await api('/vouchers'));
  }

  async function previewNo(date = voucherDate) {
    const requestId = ++numberRequestRef.current;
    try {
      const result = await api(`/vouchers/next-no?date=${encodeURIComponent(date)}`);
      if (requestId === numberRequestRef.current) setVoucherNo(result.voucher_no);
    } catch (error) {
      if (requestId === numberRequestRef.current) {
        setVoucherNo('');
        setMessage(error.message);
      }
    }
  }

  async function loadVoucher(row) {
    numberRequestRef.current += 1;
    const saved = await api(`/vouchers/${row.id}`);
    const savedCustomer = {
      id: saved.customer_id,
      customer_no: saved.customer_no,
      name: saved.customer_name,
      city: saved.customer_city || '',
      phone: saved.customer_phone || ''
    };
    const savedLines = saved.lines.map(line => ({
      product_id: line.product_id,
      item_name: line.item_name,
      shade: line.shade || '',
      size: line.size || '',
      qty: String(line.qty)
    }));
    setVoucher(saved);
    setVoucherDate(saved.voucher_date);
    setVoucherNo(saved.voucher_no);
    setCustomer(savedCustomer);
    setRemarks(saved.remarks || '');
    setLines(savedLines);
    setItem(null);
    setShade('');
    setSize('');
    setQty('');
    setEditIndex(-1);
    setSelectedLine(saved.lines.length ? 0 : -1);
    setBaseline(voucherState(saved.voucher_date, saved.customer_id, saved.remarks || '', savedLines));
    return saved;
  }

  async function newVoucher() {
    const reset = async () => {
      setConfirmation(null);
      setVoucher(null);
      const date = todayIso();
      setVoucherDate(date);
      setCustomer(null);
      setRemarks('');
      setLines([]);
      setItem(null);
      setShade('');
      setSize('');
      setQty('');
      setEditIndex(-1);
      setSelectedLine(-1);
      setBaseline(voucherState(date, null, '', [], EMPTY_DRAFT));
      await previewNo(date);
      setTimeout(() => customerRef.current?.focus(), 0);
    };
    requestLeave(reset);
  }

  function requestClose() {
    requestLeave(onClose);
  }

  function requestLeave(action) {
    if (!dirty) {
      performLeave(action);
      return;
    }
    setConfirmation({
      type: 'unsaved',
      yes: async () => {
        setConfirmation(null);
        const saved = await saveVoucher();
        if (saved) performLeave(action);
      },
      no: () => {
        setConfirmation(null);
        performLeave(action);
      },
      cancel: () => setConfirmation(null)
    });
  }

  async function performLeave(action) {
    try {
      await action();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function refreshSizes() {
    const rows = await api('/voucher-sizes');
    setSizes(rows.map(row => row.name));
  }

  useEffect(() => {
    refreshList().catch(error => setMessage(error.message));
    if (initialVoucherId) {
      loadVoucher({ id: initialVoucherId })
        .then(() => { if (initialPrint) setPrintOpen(true); })
        .catch(error => setMessage(error.message));
    } else previewNo(todayIso());
    refreshSizes().catch(error => setMessage(error.message));
    api('/voucher-items').then(setVoucherItems).catch(error => setMessage(error.message));
    const handler = event => {
      if (document.activeElement?.closest('.modal-shade')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        actionRefs.current?.save();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        actionRefs.current?.new();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        actionRefs.current?.print();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  async function openFind() {
    try {
      setFindRows(await api('/vouchers'));
      setFindValue('%');
      setFindOpen(true);
    } catch (error) {
      setMessage(error.message);
    }
  }

  function chooseItem(selected) {
    setItem(selected);
    setShade('');
    setTimeout(() => {
      if (selected.shades.length) shadeRef.current?.focus();
      else sizeRef.current?.focus();
    }, 0);
  }

  function clearAddBlock() {
    setItem(null);
    setShade('');
    setSize('');
    setQty('');
    setEditIndex(-1);
    setTimeout(() => itemRef.current?.focus(), 0);
  }

  function addLine(event) {
    event?.preventDefault();
    if (!item) {
      setMessage('Select an item');
      return;
    }
    if (item.shades.length && !shade) {
      setMessage('Shade is required for this item');
      return;
    }
    const sizeText = String(size).trim();
    if (!sizeText) {
      setMessage('Select a size');
      return;
    }
    if (sizeText.length > 30) {
      setMessage('Size must be at most 30 characters');
      return;
    }
    const qtyText = String(qty).trim();
    if (!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(qtyText) || Number(qtyText) <= 0) {
      setMessage('Quantity must be greater than 0 and have at most 3 decimals');
      return;
    }
    const nextLine = {
      product_id: item.legacyProductId ?? null,
      item_name: item.name,
      shade,
      size: sizeText,
      qty: qtyText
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
    const master = voucherItems.find(candidate =>
      candidate.name.toLocaleLowerCase() === line.item_name.toLocaleLowerCase());
    setItem(master
      ? { ...master, legacyProductId: line.product_id }
      : { id: line.product_id, name: line.item_name, shades: [], legacyProductId: line.product_id });
    setShade(line.shade || '');
    setSize(line.size || '');
    setQty(String(line.qty));
    setTimeout(() => qtyRef.current?.focus(), 0);
  }

  async function saveVoucher() {
    const enteredDate = dateInputIso(voucherDateRef.current?.value);
    if (!enteredDate) {
      setMessage('Enter a valid voucher date');
      return null;
    }
    if (editIndex >= 0 || item || shade || size || qty) {
      setMessage('Add or cancel the current line before saving');
      return null;
    }
    if (!customer) {
      setMessage('Select a customer');
      return null;
    }
    if (!lines.length) {
      setMessage('At least one voucher line is required');
      return null;
    }
    try {
      let saved;
      const payload = {
        voucher_date: enteredDate,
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
      try {
        await Promise.all([refreshList(), refreshSizes()]);
      } catch (error) {
        setMessage(`Voucher saved, but refresh failed: ${error.message}`);
      }
      setToast(`Voucher ${saved.voucher_no} saved`);
      setTimeout(() => setToast(''), 2500);
      return saved;
    } catch (error) {
      setMessage(error.message);
      return null;
    }
  }

  async function deleteVoucher() {
    if (!voucher?.id) return;
    try {
      await api(`/vouchers/${voucher.id}`, { method: 'DELETE' });
      setConfirmation(null);
      setVoucher(null);
      const date = todayIso();
      setVoucherDate(date);
      setCustomer(null);
      setRemarks('');
      setLines([]);
      setItem(null);
      setShade('');
      setSize('');
      setQty('');
      setEditIndex(-1);
      setSelectedLine(-1);
      setBaseline(voucherState(date, null, '', [], EMPTY_DRAFT));
      await previewNo(date);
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

  async function printVoucher() {
    if (!voucher?.id || dirty) {
      const saved = await saveVoucher();
      if (!saved) return;
    }
    setPrintOpen(true);
  }

  actionRefs.current = { save: saveVoucher, new: newVoucher, print: printVoucher };
  const printLines = [...lines].sort((left, right) =>
    lineItemName(left).localeCompare(lineItemName(right), undefined, { sensitivity: 'base' }));
  const displayedVoucherNo = voucher?.voucher_no || voucherNo;

  return <main ref={screenRef} className="child-screen phase5-screen vouchers-page">
    <TitleStrip title={`${company} - [Issue Voucher]`} onClose={requestClose} dirty={dirty} />
    <Toolbar actions={[
      { label: 'New', onClick: newVoucher },
      { label: 'Save', onClick: saveVoucher },
      { label: 'Delete', onClick: requestDelete },
      { label: 'Find', onClick: openFind },
      { label: 'Print', onClick: printVoucher }
    ]} />
    <div className="voucher-layout">
      <BlockVoucherHeader>
        <div className="voucher-header-grid form-grid">
          <label>Voucher No
            <input className="readonly" readOnly value={displayedVoucherNo} />
          </label>
          <label>Customer
            <CustomerLookup inputRef={customerRef} value={customer} onChange={setCustomer} />
          </label>
          <label>Remarks
            <input ref={remarksRef} value={remarks} onChange={event => setRemarks(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  itemRef.current?.focus();
                }
              }} />
          </label>
          <label>Date
            <DateInput inputRef={voucherDateRef} data-voucher-date required value={voucherDate}
              onChange={date => {
                setVoucherDate(date);
                if (!voucher?.id) previewNo(date);
              }}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  itemRef.current?.focus();
                }
              }} />
          </label>
        </div>
      </BlockVoucherHeader>
      <BlockVoucherHeader title="ADD GOODS">
        <div className="voucher-add-grid">
          <label>Item
            <VoucherPicker ref={itemRef} value={item?.name || ''} options={voucherItems}
              placeholder="Select item" onTyping={() => { setItem(null); setShade(''); }}
              onSelect={chooseItem} getLabel={option => option.name} />
          </label>
          {item?.shades.length > 0 && <label>Shade
            <VoucherPicker ref={shadeRef} value={shade} options={item.shades}
              placeholder="Select shade" onTyping={() => setShade('')}
              onSelect={selected => {
                setShade(selected);
                setTimeout(() => sizeRef.current?.focus(), 0);
              }} />
          </label>}
          <label>Size
            <VoucherPicker ref={sizeRef} value={size} options={sizes}
              placeholder="Select or type size" allowCustom
              onTyping={setSize}
              onSelect={selected => {
                setSize(selected);
                setTimeout(() => qtyRef.current?.focus(), 0);
              }} />
          </label>
          <label>Qty
            <DecimalInput ref={qtyRef} maxDecimals={3} value={qty}
              onChange={event => setQty(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  addLine(event);
                }
              }} />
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
          <thead><tr><th>Sr</th><th>Item Name</th><th>Size</th>
            <th className="numeric">Qty</th><th>Actions</th></tr></thead>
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
              <td>{index + 1}</td><td>{lineItemName(line)}</td><td>{line.size}</td>
              <td className="numeric">{formatQuantity(line.qty)}</td>
              <td className="phase5-actions">
                <button type="button" className="secondary" onClick={() => editLine(index)}>✎ Edit</button>
                <button type="button" className="danger-outline" onClick={() => setConfirmation({
                  type: 'delete-line',
                  yes: () => { setLines(current => current.filter((_line, lineIndex) => lineIndex !== index)); setConfirmation(null); },
                  no: () => setConfirmation(null)
                })}>🗑 Delete</button>
              </td>
            </tr>)}
            {!lines.length && <tr><td colSpan="5" className="phase5-empty">No goods added.</td></tr>}
          </tbody>
        </table>
      </div>
      <BlockVoucherHeader title="SUMMARY">
        <table className="phase5-table voucher-summary-table">
          <thead><tr><th>Summary</th><th>Size</th><th className="numeric">Quantity</th></tr></thead>
          <tbody>
            {challanSummary.rows.map(row => <tr key={`${row.item_name}-${row.shade}-${row.size}`}>
              <td>{lineItemName(row)}</td><td>{row.size}</td><td className="numeric">{row.qty}</td>
            </tr>)}
            {!challanSummary.rows.length && <tr><td colSpan="3" className="phase5-empty">No goods added.</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan="2"><strong>Total:</strong></td>
            <td className="numeric"><strong>{totalQty}</strong></td></tr></tfoot>
        </table>
      </BlockVoucherHeader>
    </div>
    <footer className="voucher-footer">
      <span>Lines: {lines.length} · Total Qty: {totalQty}</span>
      <button type="button" className="primary" onClick={printVoucher}>Print</button>
    </footer>
    {findOpen && <FindPopup title="Voucher" rows={findRows.map(row =>
      ({ id: row.id, name: `${row.voucher_no} — ${row.customer_name} — ${displayDate(row.voucher_date)}` }))}
      value={findValue} onValue={setFindValue}
      onOk={async id => {
        const row = findRows.find(candidate => String(candidate.id) === String(id));
        if (row) requestLeave(async () => {
          setFindOpen(false);
          await loadVoucher(row);
        });
      }} onCancel={() => setFindOpen(false)} />}
    {confirmation && <MessageBox message={
      confirmation.type === 'delete' ? 'Delete the selected voucher?' :
      confirmation.type === 'delete-line' ? 'Delete the selected line?' :
      'Save changes before leaving this voucher?'
    } type="question" confirmation onYes={confirmation.yes}
      onNo={confirmation.no} onCancel={confirmation.cancel} threeChoice={confirmation.type === 'unsaved'} />}
    {message && <MessageBox message={message} type="warning" close={() => setMessage('')} />}
    {toast && <div className="toast phase5-toast" role="status">{toast}</div>}
    {printOpen && <VoucherPrintPreview voucher={{
      voucher_no: displayedVoucherNo,
      voucher_date: challanDate(voucherDate),
      customer,
      remarks,
      lines: printLines,
      summary: challanSummary
    }} onClose={() => setPrintOpen(false)} />}
  </main>;
}

function BlockVoucherHeader({ title, children }) {
  return <section className="voucher-block">
    {title && <div className="voucher-block-caption">{title}</div>}
    {children}
  </section>;
}

function VoucherPrintPreview({ voucher, onClose }) {
  const rootRef = useRef(null);
  const viewportRef = useRef(null);
  const firstPageRef = useRef(null);
  const measureRef = useRef(null);
  const [scale, setScale] = useState({ factor: 1, width: null, height: null });
  const [pages, setPages] = useState([
    { lines: voucher.lines, showHeader: true, showSummary: true }
  ]);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });

  useLayoutEffect(() => {
    const measurePage = measureRef.current;
    if (!measurePage) return;
    const content = measurePage.querySelector('.challan-page-content');
    const header = measurePage.querySelector('.challan-header');
    const itemTable = measurePage.querySelector('.challan-items-table');
    const itemHead = itemTable?.querySelector('thead');
    const itemRows = [...(itemTable?.querySelectorAll('tbody tr') || [])];
    const summary = measurePage.querySelector('.challan-summary');
    if (!content || !itemTable || !itemHead || !summary) return;

    const contentHeight = content.clientHeight;
    const headerHeight = header.getBoundingClientRect().height;
    const headHeight = itemHead.getBoundingClientRect().height;
    const rowHeights = itemRows.map(row => row.getBoundingClientRect().height);
    const tableStyle = window.getComputedStyle(itemTable);
    const tableSpacing = parseFloat(tableStyle.marginTop) + parseFloat(tableStyle.marginBottom);
    const summaryHeight = summary.getBoundingClientRect().height +
      parseFloat(window.getComputedStyle(summary).marginTop);
    const pageGroups = [{ lines: [], showHeader: true, showSummary: false }];
    let pageIndex = 0;
    let rowHeightOnPage = 0;

    rowHeights.forEach((rowHeight, index) => {
      const current = pageGroups[pageIndex];
      const overhead = (current.showHeader ? headerHeight : 0) + headHeight + tableSpacing;
      const available = contentHeight - overhead;
      if (current.lines.length && rowHeightOnPage + rowHeight > available) {
        pageGroups.push({ lines: [], showHeader: false, showSummary: false });
        pageIndex += 1;
        rowHeightOnPage = 0;
      }
      pageGroups[pageIndex].lines.push(voucher.lines[index]);
      rowHeightOnPage += rowHeight;
    });

    const lastPage = pageGroups[pageIndex];
    const lastOverhead = (lastPage.showHeader ? headerHeight : 0) +
      (lastPage.lines.length ? headHeight + tableSpacing : 0);
    if (rowHeightOnPage + summaryHeight > contentHeight - lastOverhead) {
      pageGroups.push({ lines: [], showHeader: false, showSummary: true });
    } else {
      lastPage.showSummary = true;
    }
    setPages(pageGroups);
  }, [voucher]);

  useLayoutEffect(() => {
    const updateScale = () => {
      const viewport = viewportRef.current;
      const page = firstPageRef.current;
      if (!viewport || !page) return;
      const factor = Math.min(1, Math.max(0.1, (viewport.clientWidth - 24) / page.offsetWidth));
      setScale({
        factor,
        width: page.offsetWidth * factor,
        height: page.offsetHeight * factor
      });
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    if (viewportRef.current) observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, []);

  return <div className="modal-shade print-modal challan-print-modal">
    <section ref={rootRef} className="print-preview-shell challan-preview-shell" role="dialog"
      aria-modal="true" aria-label="Delivery Challan Preview" onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
          event.preventDefault();
          window.print();
        } else if (event.key === 'Enter' && event.target.tagName !== 'BUTTON') {
          event.preventDefault();
          window.print();
        }
      }}>
      <div className="print-toolbar challan-preview-toolbar"><strong>Delivery Challan Preview</strong>
        <div><button type="button" className="primary" data-autofocus onClick={() => window.print()}>Print</button>
          <button type="button" onClick={onClose}>Close</button></div>
      </div>
      <div className="challan-preview-viewport" ref={viewportRef}>
        <div className="challan-preview-pages">
          {pages.map((page, index) => <div key={index}
            className="challan-page-stage" style={{
              '--challan-scale': scale.factor,
              width: scale.width ? `${scale.width}px` : undefined,
              height: scale.height ? `${scale.height}px` : undefined
            }}>
            <ChallanPageContent ref={index === 0 ? firstPageRef : null}
              voucher={voucher} page={page} />
          </div>)}
        </div>
      </div>
      <div className="challan-measure" aria-hidden="true">
        <ChallanPageContent ref={measureRef} voucher={voucher}
          page={{ lines: voucher.lines, showHeader: true, showSummary: true }} />
      </div>
    </section>
  </div>;
}

const ChallanPageContent = React.forwardRef(function ChallanPageContent({ voucher, page }, ref) {
  return <article ref={ref} className="challan-print-sheet">
    <div className="challan-page-content">
      {page.showHeader && <header className="challan-header">
        <h1>Delivery Challan</h1>
        <div className="challan-details">
          <div className="challan-field challan-number-row">
            <strong>Voucher No.</strong><span className="challan-underlined">{voucher.voucher_no}</span>
            <span className="challan-date">{voucher.voucher_date}</span>
          </div>
          <div className="challan-field">
            <strong>Customer</strong>
            <span className="challan-underlined">
              {voucher.customer?.customer_no ? <>{voucher.customer.customer_no}&nbsp;&nbsp;</> : null}
              {voucher.customer?.name || ''}
            </span>
          </div>
          <div className="challan-field">
            <strong>Remarks</strong><span className="challan-underlined">{voucher.remarks || ''}</span>
          </div>
        </div>
      </header>}
      {!!page.lines.length && <table className="challan-table challan-items-table">
        <colgroup><col /><col /><col /></colgroup>
        <thead><tr><th>Item Name</th><th>Size</th><th>Quantity</th></tr></thead>
        <tbody>{page.lines.map((line, index) => <tr key={`${line.item_name}-${line.shade}-${index}`}>
          <td>{lineItemName(line)}</td><td>{line.size}</td><td className="challan-quantity">{formatQuantity(line.qty)}</td>
        </tr>)}</tbody>
      </table>}
      {page.showSummary && <section className="challan-summary">
        <table className="challan-table">
          <colgroup><col /><col /><col /></colgroup>
          <thead><tr><th>Summary</th><th>Size</th><th>Quantity</th></tr></thead>
          <tbody>{voucher.summary.rows.map(row => <tr key={`${row.item_name}-${row.shade}-${row.size}`}>
            <td>{lineItemName(row)}</td><td>{row.size}</td><td className="challan-quantity">{row.qty}</td>
          </tr>)}</tbody>
          <tfoot><tr><td colSpan="2"><strong>Total:</strong></td>
            <td className="challan-quantity"><strong>{voucher.summary.total}</strong></td></tr></tfoot>
        </table>
      </section>}
    </div>
  </article>;
});

const VoucherPicker = React.forwardRef(function VoucherPicker({
  value = '', options = [], onSelect, onTyping, getLabel = option => option,
  placeholder = '', allowCustom = false
}, ref) {
  const [query, setQuery] = useState(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const labelFor = option => String(getLabel(option) ?? '');
  const normalizedQuery = String(query ?? '').trim().toLocaleLowerCase();
  const filtered = options.filter(option =>
    labelFor(option).toLocaleLowerCase().includes(normalizedQuery));

  function choose(option) {
    onSelect(option);
    setQuery(null);
    setOpen(false);
    setActive(-1);
  }

  return <div className="challan-picker">
    <input ref={ref} data-nav-field data-keyboard-managed role="combobox" aria-expanded={open}
      aria-autocomplete="list" value={open && query !== null ? query : value}
      placeholder={placeholder}
      onFocus={event => {
        setOpen(true);
        setQuery(null);
        setActive(-1);
        event.currentTarget.select();
      }}
      onClick={() => setOpen(true)}
      onChange={event => {
        const next = event.target.value;
        setQuery(next);
        setOpen(true);
        setActive(-1);
        onTyping?.(next);
      }}
      onBlur={() => {
        setOpen(false);
        setQuery(null);
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
          if (filtered.length) {
            setActive(index => {
              if (index < 0) return event.key === 'ArrowDown' ? 0 : filtered.length - 1;
              const offset = event.key === 'ArrowDown' ? 1 : -1;
              return (index + offset + filtered.length) % filtered.length;
            });
          }
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          setQuery(null);
          return;
        }
        if (event.key === 'F4') {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          if (allowCustom) {
            const hasQuery = query !== null;
            const typed = String(query ?? value).trim();
            const existing = options.find(option =>
              labelFor(option).toLocaleLowerCase() === typed.toLocaleLowerCase());
            if (existing) choose(existing);
            else if (hasQuery && filtered[active < 0 ? 0 : active]) {
              choose(filtered[active < 0 ? 0 : active]);
            } else if (typed) choose(typed);
            else if (filtered[active < 0 ? 0 : active]) {
              choose(filtered[active < 0 ? 0 : active]);
            }
          } else if (filtered[active < 0 ? 0 : active]) {
            choose(filtered[active < 0 ? 0 : active]);
          }
        }
      }} />
    {open && <div className="challan-picker-options" role="listbox">
      {filtered.map((option, index) => <button type="button" role="option"
        aria-selected={index === (active < 0 ? 0 : active)} key={`${labelFor(option)}-${index}`}
        onMouseDown={event => event.preventDefault()}
        onMouseEnter={() => setActive(index)}
        onClick={() => choose(option)}>{labelFor(option)}</button>)}
      {!filtered.length && !allowCustom && <span className="challan-picker-empty">No matches</span>}
    </div>}
  </div>;
});
