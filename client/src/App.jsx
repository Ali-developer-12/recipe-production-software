import React, { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import { api, setToken, setUnlock, clearUnlock } from './api.js';
import menu from './menuConfig.js';
import {
  TitleStrip, Toolbar, BlockCaption, FindPopup, MessageBox, PasswordDialog
} from './components/Legacy.jsx';
import { ItemsAllPage, ItemsPage } from './components/Phase5.jsx';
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

export default function App() {
  const [screen, setScreen] = useState('Login');
  const [company, setCompany] = useState('GSN Paint');
  const [flyout, setFlyout] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');
  const [confirmation, setConfirmation] = useState(null);
  const [passwordGate, setPasswordGate] = useState(false);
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
  const [inlineLoginError, setInlineLoginError] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [menuFocus, setMenuFocus] = useState(0);
  const menuFlyoutTimer = useRef(null);
  const productionQuantityRef = useRef(null);
  const productionFormRef = useRef(null);
  const loginRef = useRef(null);
  const productionItemLookupRef = useRef(null);
  const productionShadeLookupRef = useRef(null);
  const menuRefs = useRef([]);
  const flyoutRefs = useRef([]);
  useArrowNav(productionFormRef, { trapTab: false, active: screen === 'Production' });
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
        setPrintPreview(true);
      }
      if (event.key === 'Delete' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        if (screen === 'Production') deleteProduction();
      }
      if (event.key === 'Escape') {
        setFlyout(false);
        if (document.querySelector('.modal-shade')) return;
        if (screen === 'Items') setScreen('Menu');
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
        const next = event.key === 'ArrowDown'
          ? Math.min(menu.length - 1, menuFocus + 1)
          : Math.max(0, menuFocus - 1);
        setMenuFocus(next);
        menuRefs.current[next]?.focus();
      }
      if (screen === 'Menu' && event.key === 'Enter' && document.activeElement?.classList.contains('menu-bar')) {
        event.preventDefault();
        document.activeElement.click();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [screen, menuFocus, productionForm]);

  function enterScreen(name) {
    setFlyout(false);
    if (name === 'Items All') {
      clearUnlock();
      setPasswordGate(true);
      return;
    }
    setScreen(name);
    if (name === 'Production') loadProduction();
  }

  function todayDDMMYYYY() {
    const date = new Date();
    return `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}`;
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
      setScreen('Items All');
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
        onCancel={() => { clearUnlock(); setPasswordGate(false); setChangePassword(false); setScreen('Menu'); }}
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
    return <main className="menu-screen" onClick={() => setFlyout(false)}>
      <header className="menu-band"><span>{company}</span></header>
      <section className="menu-stack">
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
              if (entry.children) setFlyout(true);
            }}
            onKeyDown={event => {
              if (entry.children && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                event.preventDefault();
                const child = event.key === 'ArrowDown' ? entry.children[0] : entry.children[entry.children.length - 1];
                flyoutRefs.current[entry.label + child]?.focus();
              }
            }}
            onMouseEnter={() => {
              if (entry.children) setFlyout(true);
              else if (menuFlyoutTimer.current) clearTimeout(menuFlyoutTimer.current);
            }}
            onMouseLeave={() => {
              if (entry.children) {
                menuFlyoutTimer.current = setTimeout(() => setFlyout(false), 150);
              }
            }}
            onClick={event => {
              event.stopPropagation();
              if (entry.children) setFlyout(current => !current);
              else if (entry.action === 'exit') setScreen('Login');
              else enterScreen(entry.screen);
            }}
          >
            <span>{entry.label}</span>
            {entry.children && flyout && <aside className="menu-flyout"
              role="menu"
              onMouseEnter={() => menuFlyoutTimer.current && clearTimeout(menuFlyoutTimer.current)}
              onMouseLeave={() => { menuFlyoutTimer.current = setTimeout(() => setFlyout(false), 150); }}>
              {entry.children.map(child => {
                const childWidth = 267 + 53 * 0.25;
                return <div
                  className="menu-bar"
                  style={{ width: childWidth }}
                  key={child}
                  role="menuitem"
                  tabIndex={0}
                  ref={element => { flyoutRefs.current[entry.label + child] = element; }}
                  onFocus={() => setFlyout(true)}
                  onClick={event => { event.stopPropagation(); enterScreen(child); }}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      event.stopPropagation();
                      enterScreen(child);
                    }
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      event.stopPropagation();
                      const childIndex = entry.children.indexOf(child);
                      const next = event.key === 'ArrowDown'
                        ? Math.min(entry.children.length - 1, childIndex + 1)
                        : Math.max(0, childIndex - 1);
                      flyoutRefs.current[entry.label + entry.children[next]]?.focus();
                    }
                  }}
                >{child}</div>;
              })}
            </aside>}
          </div>;
        })}
      </section>
      <footer className="menu-footer">{company}</footer>
    </main>;
  }

  if (screen === 'Items') {
    return <ItemsPage company={company} onClose={() => setScreen('Menu')} />;
  }

  if (screen === 'Items All') {
    return <ItemsAllPage company={company} onClose={() => {
      clearUnlock();
      setScreen('Menu');
    }} />;
  }

  if (screen === 'Production') {
    const totalQty = materialLines.reduce((sum, row) => sum.plus(safeDecimal(row.qty)), new Decimal(0));
    const printQuantity = Number(productionForm.quantity || 0).toFixed(3).replace(/\.?0+$/, '');
    return <main className="child-screen production-screen">
      <TitleStrip title={`${company} - [Production]`} onClose={() => setScreen('Menu')} />
      <Toolbar actions={[
        { label: 'Insert', onClick: loadProduction },
        { label: 'Save', onClick: saveProduction },
        { label: 'Delete', onClick: deleteProduction },
        { label: 'First', onClick: () => openSavedProduction(0) },
        { label: 'Prev', onClick: () => openSavedProduction(Math.max(0, productionSelected - 1)) },
        { label: 'Next', onClick: () => openSavedProduction(Math.min(productionRows.length - 1, productionSelected + 1)) },
        { label: 'Last', onClick: () => openSavedProduction(productionRows.length - 1) },
        { label: 'Print', onClick: () => setPrintPreview(true) }
      ]} />
      <div className="production-layout">
        <section className="production-fields">
          <BlockCaption teal>Production</BlockCaption>
          <div className="production-form" ref={productionFormRef}>
            <label>Production ID
              <input className="readonly" readOnly value={productionForm.prod_no} />
            </label>
            <label>Production Date
              <input data-nav-skip value={productionForm.prod_date} onChange={event =>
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
                <span>{productionForm.product_name || 'Select product'}</span><span>...</span>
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
                <span>{productionForm.shade || 'Select colour/shade'}</span><span>...</span>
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
                        event.preventDefault();
                        const nextUnit = event.key === 'ArrowRight' ? 'GALLON' : 'KG';
                        updateProductionField('unit', nextUnit);
                        event.currentTarget.parentElement?.querySelector(`[aria-label="${nextUnit}"]`)?.focus();
                      }
                    }}>{unit}</button>)}
                </span>
              </span>
            </label>
            <button type="button" className="load-usage"
              onClick={() => calculateProduction()}>Load Usage &gt;&gt;&gt;</button>
          </div>
        </section>
        <section className="material-grid">
          <BlockCaption teal>Material</BlockCaption>
          <table className="legacy-grid production-grid">
            <thead><tr><th style={{ width: 56 }}>Sr</th><th>Item Name</th>
              <th style={{ width: 140 }}>Qty Used</th></tr></thead>
            <tbody>
              {materialLines.map((row, index) => <tr key={`${row.item_name}-${index}`}>
                <td className="row-selector">{row.sr}</td>
                <td>{row.item_name}</td>
                <td className="qty-cell">{Number(row.qty).toFixed(3)}</td>
              </tr>)}
            </tbody>
            <tfoot><tr><td className="row-selector"></td><td><strong>Total</strong></td>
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
      {printPreview && <div className="modal-shade print-modal" onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation(); setPrintPreview(false);
        } else if (event.key === 'Enter' && event.target.tagName !== 'BUTTON') {
          event.preventDefault(); window.print();
        }
      }}>
        <div className="print-preview-shell">
          <div className="print-toolbar">
            <strong>Print Preview</strong>
            <div>
              <button type="button" autoFocus onClick={() => window.print()}>Print</button>
              <button type="button" onClick={() => setPrintPreview(false)}>Close</button>
            </div>
          </div>
          <article className="print-sheet">
            <div className="print-block">
              <div className="print-header-row"><strong>{productionForm.prod_no}</strong><span>Date: {productionForm.prod_date}</span></div>
              <div className="print-product">{productionForm.product_name}</div>
              {productionForm.shade && <div className="print-shade">{productionForm.shade}</div>}
              <div className="print-qty">Qty: {printQuantity} {productionForm.unit === 'GALLON' ? 'GLN' : 'KG'}</div>
            </div>
            <table className="print-table">
              <thead><tr><th>Item Name</th><th>Qty</th><th>Remarks</th></tr></thead>
              <tbody>
                {materialLines.filter(row => !row.total).map(row =>
                  <tr key={`${row.sr}-${row.item_name}`}><td>{row.item_name}</td><td>{Number(row.qty).toFixed(3)}</td><td></td></tr>)}
              </tbody>
              <tfoot><tr><td>Total:</td><td>{totalQty.toFixed(3)}</td><td></td></tr></tfoot>
            </table>
            <div className="print-page-number">Page 1 of 1</div>
          </article>
        </div>
      </div>}
    </main>;
  }

  return <main className="child-screen">
    <TitleStrip title={`${company} - [${screen}]`} onClose={() => setScreen('Menu')} />
  </main>;
}
