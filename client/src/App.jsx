import React, { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { api, setToken, setUnlock, clearUnlock } from './api.js';
import menu from './menuConfig.js';
import {
  TitleStrip, Toolbar, BlockCaption, FindPopup, MessageBox, PasswordDialog
} from './components/Legacy.jsx';
import { ItemsAllPage, ItemsPage } from './components/Phase5.jsx';
import CustomersPage from './components/Customers.jsx';
import VoucherItemsPage from './components/VoucherItems.jsx';
import VouchersPage from './components/Vouchers.jsx';
import ReceiptsPage from './components/Receipts.jsx';
import LedgerPage from './components/Ledger.jsx';
import DecimalInput from './components/DecimalInput.jsx';
import useArrowNav from './components/useArrowNav.js';

const safeDecimal = value => {
  try {
    const result = new Decimal(value || 0);
    return result.isFinite() ? result : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
};

function ProductionPrintBlock({ production }) {
  const lines = production.lines || [];
  const total = lines.reduce((sum, line) =>
    sum.plus(safeDecimal(line.qty)), new Decimal(0)).toFixed(3);
  const quantity = Number(production.quantity || 0).toFixed(3).replace(/\.?0+$/, '');
  return <article className="print-block">
    <div className="print-header-row">
      <strong>{production.prod_no}</strong><span>{production.prod_date}</span>
    </div>
    <div className="print-product-row">
      <strong>{production.product_name}{production.shade ? ` - ${production.shade}` : ''}</strong>
      <span>Qty: {quantity} {production.unit === 'GALLON' ? 'GLN' : 'KG'}</span>
    </div>
    <table className="print-table">
      <thead><tr><th>Item Name</th><th>Qty</th><th>Remarks</th></tr></thead>
      <tbody>{lines.map((line, index) => <tr key={`${line.item_name}-${index}`}>
        <td>{line.item_name}</td><td>{Number(line.qty).toFixed(3)}</td><td></td>
      </tr>)}</tbody>
      <tfoot><tr><td>Total:</td><td>{total}</td><td></td></tr></tfoot>
    </table>
  </article>;
}

function PrintSeveralDialog({
  rows, selectedIds, date, search, onDate, onSearch, onToggle, onSelectAll,
  onPreview, onClose
}) {
  const rootRef = useRef(null);
  const rowRefs = useRef([]);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });

  function handleKeyDown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      onSelectAll();
    } else if (event.key === 'Enter' && !event.target.matches('button')) {
      event.preventDefault();
      onPreview();
    }
  }

  return <div className="modal-shade print-modal-shade">
    <section className="print-several-dialog" role="dialog" aria-modal="true"
      aria-label="Print Several" ref={rootRef} onKeyDown={handleKeyDown}>
      <header className="print-several-title"><strong>Print Several</strong>
        <button type="button" className="close-button" aria-label="Close" onClick={onClose}>✕</button>
      </header>
      <div className="print-several-filters">
        <label>Date<input className="date-field" type="text" value={date} placeholder="DD-MM-YYYY"
          onChange={event => onDate(event.target.value)} /></label>
        <label>Search<input type="search" value={search} placeholder="No, item, or shade"
          onChange={event => onSearch(event.target.value)} /></label>
        <button type="button" onClick={onSelectAll}>Select All</button>
        <span>{selectedIds.length} selected</span>
      </div>
      <div className="print-several-list" role="list">
        {rows.map((row, index) => <div key={row.id} role="checkbox" aria-checked={selectedIds.includes(row.id)}
          tabIndex={0} ref={element => { rowRefs.current[index] = element; }}
          className={`print-several-row ${selectedIds.includes(row.id) ? 'selected' : ''}`}
          onClick={() => onToggle(row.id)}
          onKeyDown={event => {
            if (event.key === ' ') {
              event.preventDefault();
              onToggle(row.id);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              const next = index + (event.key === 'ArrowDown' ? 1 : -1);
              if (rowRefs.current[next]) {
                event.preventDefault();
                rowRefs.current[next].focus();
              }
            }
          }}>
          <span className="print-several-check" aria-hidden="true">{selectedIds.includes(row.id) ? '✓' : ''}</span>
          <span>{row.prod_no}</span><span>{row.prod_date}</span>
          <span>{row.product_name}{row.shade ? ` - ${row.shade}` : ''}</span>
          <span>{row.quantity} {row.unit === 'GALLON' ? 'GLN' : 'KG'}</span>
        </div>)}
        {!rows.length && <div className="phase5-empty">No saved productions match these filters.</div>}
      </div>
      <footer className="print-several-actions">
        <button type="button" className="primary" disabled={!selectedIds.length} onClick={onPreview}>Preview</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </footer>
    </section>
  </div>;
}

function PrintPreviewDialog({ productions, onClose }) {
  const rootRef = useRef(null);
  useArrowNav(rootRef, { onEscape: onClose, autoFocus: true });

  return <div className="modal-shade print-modal">
    <section className="print-preview-shell" role="dialog" aria-modal="true"
      aria-label="Print Preview" ref={rootRef} onKeyDown={event => {
        if (event.key === 'Enter' && event.target.tagName !== 'BUTTON') {
          event.preventDefault();
          window.print();
        }
      }}>
      <div className="print-toolbar">
        <strong>Print Preview</strong>
        <div>
          <button type="button" data-autofocus onClick={() => window.print()}>Print</button>
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
      <article className="print-sheet">
        <div className="print-grid">
          {productions.map((production, index) =>
            <ProductionPrintBlock key={`${production.id || production.prod_no}-${index}`} production={production} />)}
        </div>
      </article>
    </section>
  </div>;
}

export default function App() {
  const [screen, setScreen] = useState('Login');
  const [voucherLaunch, setVoucherLaunch] = useState(null);
  const [company, setCompany] = useState('GSN Paint');
  const [openFlyout, setOpenFlyout] = useState(null);
  const [flyoutSides, setFlyoutSides] = useState({});
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');
  const [confirmation, setConfirmation] = useState(null);
  const [passwordGate, setPasswordGate] = useState(false);
  const [protectedScreen, setProtectedScreen] = useState('');
  const [changePassword, setChangePassword] = useState(false);
  const [passwordDialogError, setPasswordDialogError] = useState('');
  const [productionRows, setProductionRows] = useState([]);
  const [productionSelected, setProductionSelected] = useState(-1);
  const [productionForm, setProductionForm] = useState({
    id: null, prod_no: '', prod_date: '', product_id: null,
    product_name: '', particular_id: null, shade: '',
    quantity: '1', unit: 'KG'
  });
  const [materialLines, setMaterialLines] = useState([]);
  const [productionLookup, setProductionLookup] = useState('');
  const [productionLookupSearch, setProductionLookupSearch] = useState('');
  const [productionLookupRows, setProductionLookupRows] = useState([]);
  const [productionShadeOptions, setProductionShadeOptions] = useState([]);
  const [printPreview, setPrintPreview] = useState(false);
  const [printSeveralOpen, setPrintSeveralOpen] = useState(false);
  const [printDate, setPrintDate] = useState(todayDDMMYYYY());
  const [printSearch, setPrintSearch] = useState('');
  const [printSelectedIds, setPrintSelectedIds] = useState([]);
  const [printProductions, setPrintProductions] = useState([]);
  const [inlineLoginError, setInlineLoginError] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [menuFocus, setMenuFocus] = useState(0);
  const menuFlyoutTimer = useRef(null);
  const menuOpenTimer = useRef(null);
  const productionQuantityRef = useRef(null);
  const productionFormRef = useRef(null);
  const productionScreenRef = useRef(null);
  const menuScreenRef = useRef(null);
  const loginRef = useRef(null);
  const productionItemLookupRef = useRef(null);
  const productionShadeLookupRef = useRef(null);
  const menuRefs = useRef([]);
  const flyoutRefs = useRef([]);
  useArrowNav(productionFormRef, { trapTab: false, active: screen === 'Production' });
  useArrowNav(productionScreenRef, {
    trapTab: false, active: screen === 'Production', onEscape: () => setScreen('Menu')
  });
  useArrowNav(menuScreenRef, {
    trapTab: false, active: screen === 'Menu', onEscape: () => setOpenFlyout(null)
  });
  useArrowNav(loginRef, { trapTab: false, autoFocus: true, active: screen === 'Login' });

  useEffect(() => {
    api('/config').then(result => setCompany(result.companyName)).catch(() => {});
  }, []);

  useEffect(() => {
    let timer;
    if (screen === 'Menu') timer = setTimeout(() => menuRefs.current[menuFocus]?.focus(), 0);
    if (screen === 'Production') timer = setTimeout(() => {
      if (!productionForm.product_id) productionItemLookupRef.current?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [screen]);

  useEffect(() => {
    const handler = event => {
      if (event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (screen === 'Production') saveProduction();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        if (screen === 'Production') loadProduction();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p' && screen === 'Production') {
        event.preventDefault();
        if (!document.querySelector('.modal-shade')) openSinglePrintPreview();
      }
      if (event.key === 'Delete' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        if (screen === 'Production') deleteProduction();
      }
      if (event.key === 'Escape') {
        setOpenFlyout(null);
        if (document.querySelector('.modal-shade')) return;
        if (screen === 'Items') {
          clearUnlock();
          setScreen('Menu');
        }
        if (screen === 'Items All') {
          clearUnlock();
          setScreen('Menu');
        }

        if (screen === 'Production') setScreen('Menu');
      }
      if (screen === 'Menu' && document.activeElement?.closest('.menu-flyout') &&
          ['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      if (screen === 'Menu' && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        const currentRoot = menuRefs.current.indexOf(document.activeElement);
        if (event.key === 'ArrowDown' && currentRoot >= 0 && menu[currentRoot]?.children) {
          const entry = menu[currentRoot];
          setOpenFlyout(entry.label);
          requestAnimationFrame(() => {
            const first = entry.children[0];
            const firstLabel = typeof first === 'string' ? first : first.label;
            flyoutRefs.current[`${entry.label}/${firstLabel}`]?.focus();
          });
          return;
        }
        const next = event.key === 'ArrowDown'
          ? Math.min(menu.length - 1, menuFocus + 1)
          : Math.max(0, menuFocus - 1);
        setMenuFocus(next);
        menuRefs.current[next]?.focus();
      }
      if (screen === 'Menu' && event.key === 'Enter' &&
          document.activeElement?.classList.contains('menu-bar') &&
          !document.activeElement?.closest('.menu-flyout')) {
        event.preventDefault();
        const index = menuRefs.current.indexOf(document.activeElement);
        if (menu[index]?.children) {
          const entry = menu[index];
          setOpenFlyout(entry.label);
          requestAnimationFrame(() => {
            const first = entry.children[0];
            const firstLabel = typeof first === 'string' ? first : first.label;
            flyoutRefs.current[`${entry.label}/${firstLabel}`]?.focus();
          });
        } else {
          document.activeElement.click();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [screen, menuFocus, productionForm, materialLines]);

  function enterScreen(name) {
    setOpenFlyout(null);
    clearTimeout(menuOpenTimer.current);
    clearTimeout(menuFlyoutTimer.current);
    const target = name === 'Factory Items' ? 'Items' : name;
    if (target === 'Items All' || target === 'Items') {
      clearUnlock();
      setProtectedScreen(target);
      setPasswordGate(true);
      return;
    }
    setScreen(target);
    if (target === 'Production') loadProduction();
  }

  function todayDDMMYYYY() {
    const date = new Date();
    return `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}`;
  }

  function openPrintSeveral() {
    setPrintDate(todayDDMMYYYY());
    setPrintSearch('');
    setPrintSelectedIds([]);
    setPrintSeveralOpen(true);
  }

  function openSinglePrintPreview() {
    setPrintProductions([{
      ...productionForm,
      lines: materialLines.filter(row => !row.total)
    }]);
    setPrintPreview(true);
  }

  async function previewSelectedProductions() {
    try {
      const saved = await Promise.all(printSelectedIds.map(id => api(`/production/${id}`)));
      setPrintProductions(saved);
      setPrintSeveralOpen(false);
      setPrintPreview(true);
    } catch (error) {
      setMessageType('warning');
      setMessage(error.message);
    }
  }

  async function loadProduction() {
    const rows = await api('/production');
    let preview = '';
    try {
      preview = (await api(`/production/next-no?date=${encodeURIComponent(todayDDMMYYYY())}`)).prod_no;
    } catch {}
    setProductionRows(rows);
    setProductionSelected(-1);
    setProductionShadeOptions([]);
    setProductionForm({
      id: null,
      prod_no: preview,
      prod_date: todayDDMMYYYY(),
      product_id: null,
      product_name: '',
      particular_id: null,
      shade: '',
      quantity: '1',
      unit: 'KG'
    });
    setMaterialLines([]);
  }

  async function calculateProduction(form = productionForm) {
    if (!form.product_id) {
      setMaterialLines([]);
      return;
    }
    try {
      const result = await api('/production/calculate', {
        method: 'POST',
        body: JSON.stringify({
          product_id: form.product_id,
          particular_id: form.particular_id,
          quantity: form.quantity,
          unit: form.unit
        })
      });
      setMaterialLines(result.lines.map((line, index) => ({
        sr: index + 1,
        item_name: line.item_name,
        qty: line.qty
      })));
    } catch (error) {
      setMaterialLines([]);
      setMessageType('warning');
      setMessage(error.message);
    }
  }

  async function openProductionLookup(type, initialSearch = '') {
    setProductionLookupSearch(initialSearch);
    if (type === 'product') {
      setProductionLookup('Item');
      setProductionLookupRows(await api('/production/lookup/products'));
    } else {
      if (!productionForm.product_id) return;
      setProductionLookup('Colour/Shade');
      setProductionLookupRows(await api(`/production/lookup/products/${productionForm.product_id}/particulars`));
    }
  }

  function chooseProductionLookup(row) {
    if (productionLookup === 'Item') {
      const next = {
        ...productionForm,
        product_id: row.id,
        product_name: row.name,
        particular_id: null,
        shade: ''
      };
      setProductionForm(next);
      setProductionLookup('');
      setProductionLookupSearch('');
      api(`/production/lookup/products/${row.id}/particulars`).then(options => {
        setProductionShadeOptions(options);
        if (options.length === 0) {
          calculateProduction(next);
          setTimeout(() => productionQuantityRef.current?.focus(), 0);
        } else {
          setMaterialLines([]);
          setTimeout(() => productionShadeLookupRef.current?.focus(), 0);
        }
      });
    } else {
      const next = { ...productionForm, particular_id: row.id, shade: row.type };
      setProductionForm(next);
      setProductionLookup('');
      setProductionLookupSearch('');
      calculateProduction(next);
      setTimeout(() => productionQuantityRef.current?.focus(), 0);
    }
  }

  function updateProductionField(key, value) {
    const next = { ...productionForm, [key]: value };
    setProductionForm(next);
    clearTimeout(window.__gsnProductionTimer);
    window.__gsnProductionTimer = setTimeout(() => calculateProduction(next), 250);
  }

  async function saveProduction() {
    try {
      let result;
      if (productionForm.id) {
        await api(`/production/${productionForm.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...productionForm,
            changed: true
          })
        });
        result = 1;
      } else {
        await api('/production', {
          method: 'POST',
          body: JSON.stringify(productionForm)
        });
        result = 1;
        await loadProduction();
      }
      setMessageType('info');
      setMessage(`Transaction complete: ${result} records applied and saved.`);
    } catch (error) {
      setMessageType('warning');
      setMessage(error.message);
    }
  }

  async function openSavedProduction(index) {
    const row = productionRows[index];
    if (!row) return;
    setProductionSelected(index);
    const saved = await api(`/production/${row.id}`);
    setProductionForm({
      id: saved.id,
      prod_no: saved.prod_no,
      prod_date: saved.prod_date,
      product_id: saved.product_id,
      product_name: saved.product_name,
      particular_id: saved.particular_id,
      shade: saved.shade || '',
      quantity: String(saved.quantity),
      unit: saved.unit
    });
    setMaterialLines(saved.lines.map((line, lineIndex) => ({
      sr: lineIndex + 1,
      item_name: line.item_name,
      qty: Number(line.qty).toFixed(3),
    })));
  }

  function deleteProduction() {
    if (!productionForm.id) return;
    setConfirmation({
      message: 'Delete the selected production?',
      yes: async () => {
        await api(`/production/${productionForm.id}`, { method: 'DELETE' });
        setConfirmation(null);
        await loadProduction();
        setMessageType('info');
        setMessage('Transaction complete: 1 records applied and saved.');
      }
    });
  }

  async function unlockItems(password) {
    try {
      const result = await api('/unlock', {
        method: 'POST',
        body: JSON.stringify({ password })
      });
      setUnlock(result.token);
      setPasswordGate(false);
      setChangePassword(false);
      setScreen(protectedScreen);
      setProtectedScreen('');
    } catch (error) {
      setMessageType('warning');
      setMessage(error.message);
    }
  }

  async function changeAdminPassword(values) {
    if (values.newPassword.length < 4) {
      setPasswordDialogError('New password must contain at least 4 characters');
      return;
    }
    if (values.newPassword !== values.confirmPassword) {
      setPasswordDialogError('New passwords do not match');
      return;
    }
    try {
      await api('/change-password', {
        method: 'POST',
        body: JSON.stringify(values)
      });
      setChangePassword(false);
      setPasswordDialogError('');
      setMessageType('info');
      setMessage('Transaction complete: password changed.');
    } catch (error) {
      setPasswordDialogError(error.message);
    }
  }

  async function login(event) {
    event.preventDefault();
    try {
      const result = await api('/login', {
        method: 'POST',
        body: JSON.stringify({
          username: event.target.username.value,
          password: event.target.password.value
        })
      });
      setToken(result.token);
      setInlineLoginError('');
      setScreen('Menu');
    } catch {
      setMessageType('warning');
      setMessage('Invalid username or password');
      setInlineLoginError('Invalid username or password');
    }
  }

  if (passwordGate) {
    return <main className="menu-screen">
      <header className="menu-band"><span>{company}</span></header>
      <PasswordDialog
        changeMode={changePassword}
        error={passwordDialogError}
        onOk={unlockItems}
        onCancel={() => {
          clearUnlock();
          setPasswordGate(false);
          setChangePassword(false);
          setProtectedScreen('');
          setScreen('Menu');
        }}
        onChangePassword={values => {
          if (!changePassword) {
            setPasswordDialogError('');
            setChangePassword(true);
          }
          else changeAdminPassword(values);
        }}
      />
      <MessageBox
        message={message}
        type={messageType}
        close={() => setMessage('')}
      />
    </main>;
  }

  if (screen === 'Login') {
    return <main className="login-screen">
      <header className="login-header"><span>{company}</span></header>
      <form ref={loginRef} className="login-panel" onSubmit={login}>
        <label><span>Username</span><input name="username" autoFocus defaultValue="admin" onChange={() => setInlineLoginError('')} /></label>
        <label><span>Password</span><span className="login-password">
          <input name="password" type={showLoginPassword ? 'text' : 'password'} onChange={() => setInlineLoginError('')} />
          <button type="button" onClick={() => setShowLoginPassword(value => !value)}>{showLoginPassword ? 'Hide' : 'Show'}</button>
        </span></label>
        {inlineLoginError && <div className="inline-error">{inlineLoginError}</div>}
        <button type="submit" className="primary login-submit">Login</button>
      </form>
      <MessageBox message={message} type={messageType} close={() => setMessage('')} />
    </main>;
  }

  if (screen === 'Menu') {
    const counts = menu.length;
    const mid = (counts - 1) / 2;
    const childLabel = child => typeof child === 'string' ? child : child.label;
    const childrenFor = child => typeof child === 'string' ? null : child.children;
    const screenFor = child => typeof child === 'string' ? child : child.screen || child.label;
    const setFlyoutPosition = (path, element, childCount) => {
      const bounds = element.getBoundingClientRect();
      const rightSpace = window.innerWidth - bounds.right - 8;
      const leftSpace = bounds.left - 8;
      const side = rightSpace >= 286 ? 'right' : leftSpace >= 286 ? 'left' : rightSpace >= leftSpace ? 'right' : 'left';
      const maxWidth = Math.max(0, Math.floor(side === 'right' ? rightSpace : leftSpace));
      const vertical = bounds.bottom + childCount * 48 > window.innerHeight - 8 ? 'bottom' : 'top';
      setFlyoutSides(current => ({ ...current, [path]: `${side} ${vertical} ${maxWidth}` }));
    };
    const cancelMenuTimers = () => {
      clearTimeout(menuOpenTimer.current);
      clearTimeout(menuFlyoutTimer.current);
    };
    const closeFlyoutsSoon = () => {
      clearTimeout(menuFlyoutTimer.current);
      menuFlyoutTimer.current = setTimeout(() => setOpenFlyout(null), 250);
    };
    const openFromHover = (path, hasChildren) => {
      cancelMenuTimers();
      if (!hasChildren) {
        closeFlyoutsSoon();
      } else if (openFlyout && openFlyout.split('/')[0] !== path.split('/')[0]) {
        setOpenFlyout(path);
      } else if (openFlyout === path) {
        return;
      } else {
        menuOpenTimer.current = setTimeout(() => setOpenFlyout(path), 80);
      }
    };
    const renderFlyout = (children, parentPath) => {
      const [side, vertical, maxWidth] = (flyoutSides[parentPath] || 'right top 286').split(' ');
      return <div
        className={`menu-flyout-shell ${side === 'left' ? 'menu-flyout-shell-left' : ''} ${vertical === 'bottom' ? 'menu-flyout-shell-bottom' : ''}`}>
        <aside className="menu-flyout" role="menu"
          style={{ maxWidth: `${maxWidth}px` }}
          onMouseEnter={cancelMenuTimers}
          onMouseLeave={closeFlyoutsSoon}>
          {children.map((child, childIndex) => {
            const label = childLabel(child);
            const path = `${parentPath}/${label}`;
            const nested = childrenFor(child);
            const isOpen = openFlyout === path || openFlyout?.startsWith(`${path}/`);
            return <div
              className="menu-bar menu-flyout-item"
              key={path}
              ref={element => { flyoutRefs.current[path] = element; }}
              onMouseEnter={event => {
                if (nested) openFromHover(path, true);
                else cancelMenuTimers();
                if (nested) setFlyoutPosition(path, event.currentTarget, nested.length);
              }}
              onClick={event => {
                event.stopPropagation();
                if (nested) setOpenFlyout(current => current === path ? null : path);
                else enterScreen(screenFor(child));
              }}
              onKeyDown={event => {
                if (event.key === 'ArrowLeft' || event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setOpenFlyout(null);
                  const parent = parentPath.includes('/')
                    ? parentPath
                    : null;
                  if (parent) flyoutRefs.current[parent]?.focus();
                  else menuRefs.current[menu.findIndex(item => item.label === parentPath)]?.focus();
                  return;
                }
                if (event.key === 'Enter' && !nested) {
                  event.preventDefault();
                  event.stopPropagation();
                  enterScreen(screenFor(child));
                  return;
                }
                if (event.key === 'Enter' && nested) {
                  event.preventDefault();
                  event.stopPropagation();
                  setOpenFlyout(path);
                  const firstLabel = childLabel(nested[0]);
                  requestAnimationFrame(() => flyoutRefs.current[`${path}/${firstLabel}`]?.focus());
                  return;
                }
                if (event.key === 'ArrowRight' && nested) {
                  event.preventDefault();
                  event.stopPropagation();
                  setOpenFlyout(path);
                  const firstLabel = childLabel(nested[0]);
                  requestAnimationFrame(() => flyoutRefs.current[`${path}/${firstLabel}`]?.focus());
                  return;
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  event.stopPropagation();
                  const next = event.key === 'ArrowDown'
                    ? Math.min(children.length - 1, childIndex + 1)
                    : Math.max(0, childIndex - 1);
                  flyoutRefs.current[`${parentPath}/${childLabel(children[next])}`]?.focus();
                }
              }}
              role="menuitem"
              aria-haspopup={nested ? 'menu' : undefined}
              aria-expanded={nested ? isOpen : undefined}
              tabIndex={0}>
              <span>{label}</span>
              {nested && isOpen && renderFlyout(nested, path)}
            </div>;
          })}
        </aside>
      </div>;
    };
    return <main ref={menuScreenRef} className="menu-screen" onClick={() => setOpenFlyout(null)}>
      <header className="menu-band"><span>{company}</span></header>
      <section className="menu-stack" onMouseLeave={closeFlyoutsSoon}>
        {menu.map((entry, index) => {
          const distance = mid === 0 ? 0 : (index - mid) / mid;
          const width = Math.round(267 + 53 * distance * distance);
          return <div
            className="menu-bar"
            style={{ width }}
            key={entry.label}
            tabIndex={0}
            ref={element => { menuRefs.current[index] = element; }}
            onFocus={() => {
              setMenuFocus(index);
              if (!entry.children) setOpenFlyout(null);
            }}
            onKeyDown={event => {
              if (entry.children && (event.key === 'ArrowRight' || event.key === 'Enter')) {
                event.preventDefault();
                setOpenFlyout(entry.label);
                const first = entry.children[0];
                const firstLabel = typeof first === 'string' ? first : first.label;
                requestAnimationFrame(() =>
                  flyoutRefs.current[`${entry.label}/${firstLabel}`]?.focus());
              }
            }}
            onMouseEnter={() => {
              openFromHover(entry.label, Boolean(entry.children));
              if (entry.children) setFlyoutPosition(entry.label, menuRefs.current[index], entry.children.length);
            }}
            onMouseLeave={closeFlyoutsSoon}
            onClick={event => {
              event.stopPropagation();
              if (entry.children) setOpenFlyout(current => current === entry.label ? null : entry.label);
              else if (entry.action === 'exit') setScreen('Login');
              else enterScreen(entry.screen);
            }}
          >
            <span>{entry.label}</span>
            {entry.children && openFlyout === entry.label && renderFlyout(entry.children, entry.label)}
          </div>;
        })}
      </section>
      <footer className="menu-footer">{company}</footer>
    </main>;
  }

  if (screen === 'Items') {
    return <ItemsPage company={company} onClose={() => {
      clearUnlock();
      setScreen('Menu');
    }} />;
  }

  if (screen === 'Items All') {
    return <ItemsAllPage company={company} onClose={() => {
      clearUnlock();
      setScreen('Menu');
    }} />;
  }

  if (screen === 'Customers') {
    return <CustomersPage company={company} onClose={() => setScreen('Menu')}
      onOpenVoucher={(id, print) => {
        setVoucherLaunch({ id, print });
        setScreen('Issue Voucher');
      }} />;
  }

  if (screen === 'Voucher Items') {
    return <VoucherItemsPage company={company} onClose={() => setScreen('Menu')} />;
  }

  if (screen === 'Issue Voucher') {
    return <VouchersPage company={company} initialVoucherId={voucherLaunch?.id}
      initialPrint={voucherLaunch?.print} onClose={() => {
        setVoucherLaunch(null);
        setScreen('Menu');
      }} />;
  }

  if (screen === 'Customer Receipts') {
    return <ReceiptsPage company={company} onClose={() => setScreen('Menu')} />;
  }

  if (screen === 'Customer Ledger') {
    return <LedgerPage company={company} onClose={() => setScreen('Menu')} />;
  }

  if (screen === 'Production') {
    const totalQty = materialLines.reduce((sum, row) => sum.plus(safeDecimal(row.qty)), new Decimal(0));
    const printRows = productionRows.filter(row => {
      if (printDate && row.prod_date !== printDate) return false;
      const searchable = `${row.prod_no} ${row.prod_date} ${row.product_name} ${row.shade || ''}`.toLowerCase();
      return !printSearch.trim() || searchable.includes(printSearch.trim().toLowerCase());
    });
    const allPrintRowsSelected = printRows.length > 0 &&
      printRows.every(row => printSelectedIds.includes(row.id));
    return <main ref={productionScreenRef} className="child-screen production-screen">
      <TitleStrip title={`${company} - [Production]`} onClose={() => setScreen('Menu')} />
      <Toolbar actions={[
        { label: 'Insert', onClick: loadProduction },
        { label: 'Save', onClick: saveProduction },
        { label: 'Delete', onClick: deleteProduction },
        { label: 'First', onClick: () => openSavedProduction(0) },
        { label: 'Prev', onClick: () => openSavedProduction(Math.max(0, productionSelected - 1)) },
        { label: 'Next', onClick: () => openSavedProduction(Math.min(productionRows.length - 1, productionSelected + 1)) },
        { label: 'Last', onClick: () => openSavedProduction(productionRows.length - 1) },
        { label: 'Print', onClick: openSinglePrintPreview },
        { label: 'Print Several…', onClick: openPrintSeveral }
      ]} />
      <div className="production-layout">
        <section className="production-fields">
          <BlockCaption teal>Production</BlockCaption>
          <div className="production-form form-grid" ref={productionFormRef}>
            <label>Production ID
              <input className="readonly" readOnly value={productionForm.prod_no} />
            </label>
            <label>Production Date
              <input className="date-field" value={productionForm.prod_date} onChange={event =>
                updateProductionField('prod_date', event.target.value)} />
            </label>
            <label>Item
              <button type="button" className="lookup-field-button"
                ref={productionItemLookupRef}
                data-nav-field title="Enter = choose from list"
                onClick={() => openProductionLookup('product')}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === 'F4' ||
                      (event.altKey && event.key === 'ArrowDown') ||
                      (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey)) {
                    event.preventDefault();
                    openProductionLookup('product', event.key.length === 1 ? event.key : '');
                  }
                }}>
                <span className="lookup-field-label">{productionForm.product_name || 'Select product'}</span><span>...</span>
              </button><small className="lookup-hint">Enter = choose from list</small>
            </label>
            <label>Colour/Shade
              <button type="button" className="lookup-field-button"
                ref={productionShadeLookupRef}
                onClick={() => openProductionLookup('shade')}
                data-nav-field title="Enter = choose from list"
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === 'F4' ||
                      (event.altKey && event.key === 'ArrowDown') ||
                      (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey)) {
                    event.preventDefault();
                    openProductionLookup('shade', event.key.length === 1 ? event.key : '');
                  }
                }}
                disabled={!productionForm.product_id || productionShadeOptions.length === 0}>
                <span className="lookup-field-label">{productionForm.shade || 'Select colour/shade'}</span><span>...</span>
              </button><small className="lookup-hint">Enter = choose from list</small>
            </label>
            <label>Quantity
              <span className="quantity-unit">
                <DecimalInput ref={productionQuantityRef} maxDecimals={3} value={productionForm.quantity}
                  onChange={event => updateProductionField('quantity', event.target.value)} />
                <span className="unit-segment" role="group" aria-label="Production unit">
                  {['KG', 'GALLON'].map(unit => <button key={unit} type="button"
                    data-nav-field={unit === 'KG' ? '' : undefined}
                    aria-label={unit}
                    aria-pressed={productionForm.unit === unit}
                    className={productionForm.unit === unit ? 'active' : ''}
                    onClick={() => updateProductionField('unit', unit)}
                    onKeyDown={event => {
                      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                        const nextUnit = event.key === 'ArrowRight' ? 'GALLON' : 'KG';
                        if (nextUnit !== productionForm.unit) {
                          event.preventDefault();
                          updateProductionField('unit', nextUnit);
                          event.currentTarget.parentElement?.querySelector(`[aria-label="${nextUnit}"]`)?.focus();
                        }
                      }
                    }}>{unit}</button>)}
                </span>
              </span>
            </label>
            <button type="button" className="load-usage"
              onClick={() => calculateProduction()}>Load Usage &gt;&gt;&gt;</button>
          </div>
        </section>
        <section className="material-grid table-wrap">
          <BlockCaption teal>Material</BlockCaption>
          <table className="legacy-grid production-grid">
            <thead><tr><th style={{ width: 56 }}>Sr</th><th>Item Name</th>
              <th style={{ width: 140 }}>Qty Used</th></tr></thead>
            <tbody>
              {materialLines.map((row, index) => <tr key={`${row.item_name}-${index}`} tabIndex={0}>
                <td className="row-selector">{row.sr}</td>
                <td>{row.item_name}</td>
                <td className="qty-cell">{Number(row.qty).toFixed(3)}</td>
              </tr>)}
            </tbody>
            <tfoot><tr tabIndex={0}><td className="row-selector"></td><td><strong>Total</strong></td>
              <td className="qty-cell"><strong>{totalQty.toFixed(3)}</strong></td></tr></tfoot>
          </table>
        </section>
      </div>
      {productionLookup && <FindPopup
        title={productionLookup}
        rows={productionLookupRows.map(row =>
          productionLookup === 'Item'
            ? { id: row.id, name: row.name }
            : { id: row.id, name: row.type }
        )}
        value={productionLookupSearch || '%'}
        onValue={setProductionLookupSearch}
        onFind={() => {}}
        onOk={id => {
          const row = productionLookupRows.find(candidate => String(candidate.id) === String(id));
          if (row) chooseProductionLookup(productionLookup === 'Item'
            ? { id: row.id, name: row.name }
            : { id: row.id, type: row.type });
          else setProductionLookup('');
        }}
        onCancel={() => setProductionLookup('')}
      />}
      {confirmation && <MessageBox
        message={confirmation.message}
        type="question"
        confirmation
        threeChoice={confirmation.threeChoice}
        onYes={confirmation.yes}
        onNo={confirmation.no || (() => setConfirmation(null))}
        onCancel={confirmation.cancel || (() => setConfirmation(null))}
      />}
      <MessageBox message={message} type={messageType} close={() => setMessage('')} />
      {printSeveralOpen && <PrintSeveralDialog
        rows={printRows}
        selectedIds={printSelectedIds}
        date={printDate}
        search={printSearch}
        onDate={setPrintDate}
        onSearch={setPrintSearch}
        onToggle={id => setPrintSelectedIds(current => current.includes(id)
          ? current.filter(selected => selected !== id) : [...current, id])}
        onSelectAll={() => setPrintSelectedIds(allPrintRowsSelected
          ? current => current.filter(id => !printRows.some(row => row.id === id))
          : current => [...new Set([...current, ...printRows.map(row => row.id)])])}
        onPreview={previewSelectedProductions}
        onClose={() => setPrintSeveralOpen(false)}
      />}
      {printPreview && <PrintPreviewDialog
        productions={printProductions}
        onClose={() => setPrintPreview(false)}
      />}
    </main>;
  }

  return <main className="child-screen">
    <TitleStrip title={`${company} - [${screen}]`} onClose={() => setScreen('Menu')} />
  </main>;
}
