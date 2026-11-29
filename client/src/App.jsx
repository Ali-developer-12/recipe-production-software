import React, { useEffect, useState } from 'react';
import { api, setToken, setUnlock, clearUnlock } from './api.js';
import menu from './menuConfig.js';
import {
  TitleStrip, Toolbar, BlockCaption, LegacyGrid, FindPopup, MessageBox, PasswordDialog
} from './components/Legacy.jsx';

export default function App() {
  const [screen, setScreen] = useState('Login');
  const [company, setCompany] = useState('GSN Paint');
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(-1);
  const [flyout, setFlyout] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');
  const [confirmation, setConfirmation] = useState(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState('%');
  const [findSelection, setFindSelection] = useState(null);
  const [passwordGate, setPasswordGate] = useState(false);
  const [changePassword, setChangePassword] = useState(false);
  const [products, setProducts] = useState([]);
  const [productSelected, setProductSelected] = useState(-1);
  const [particulars, setParticulars] = useState([]);
  const [particularSelected, setParticularSelected] = useState(-1);
  const [formula, setFormula] = useState([]);
  const [formulaSelected, setFormulaSelected] = useState(-1);
  const [focusBlock, setFocusBlock] = useState('product');
  const [itemLookup, setItemLookup] = useState(false);
  const [copyLookup, setCopyLookup] = useState(false);
  const [copySelection, setCopySelection] = useState(null);
  const [copyRows, setCopyRows] = useState([]);

  useEffect(() => {
    api('/config').then(result => setCompany(result.companyName)).catch(() => {});
  }, []);

  useEffect(() => {
    const handler = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (screen === 'Items') saveItems();
      }
      if (event.key === 'Escape') setFlyout(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  async function loadItems() {
    const result = await api('/items');
    setItems(result);
    setSelected(result.length ? 0 : -1);
  }

  function enterScreen(name) {
    setFlyout(false);
    if (name === 'Items All') {
      clearUnlock();
      setPasswordGate(true);
      return;
    }
    setScreen(name);
    if (name === 'Items') loadItems();
  }

  async function loadProducts() {
    const result = await api('/products');
    setItems(await api('/items'));
    setProducts(result);
    if (result.length) selectProduct(0, result);
  }

  async function selectProduct(index, source = products) {
    setProductSelected(index);
    setFocusBlock('product');
    const product = source[index];
    if (!product) {
      setParticulars([]);
      setFormula([]);
      return;
    }
    const result = await api(`/products/${product.id}/particulars`);
    setParticulars(result);
    if (result.length) selectParticular(0, result);
    else {
      setParticularSelected(-1);
      try {
        const defaultParticular = await api(`/products/${product.id}/default-particular`, { method: 'POST' });
        const formulaLines = await api(`/products/particular/${defaultParticular.id}/formula`);
        setFormula(formulaLines);
      } catch {
        setFormula([]);
      }
    }
  }

  async function selectParticular(index, source = particulars) {
    setParticularSelected(index);
    setFocusBlock('particular');
    const particular = source[index];
    if (!particular) return;
    setFormula(await api(`/products/particular/${particular.id}/formula`));
    setFormulaSelected(-1);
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
      await loadProducts();
    } catch (error) {
      setMessageType('warning');
      setMessage(error.message);
    }
  }

  async function changeAdminPassword(values) {
    try {
      await api('/change-password', {
        method: 'POST',
        body: JSON.stringify(values)
      });
      setChangePassword(false);
      setMessageType('info');
      setMessage('Transaction complete: password changed.');
    } catch (error) {
      setMessageType('warning');
      setMessage(error.message);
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
      setScreen('Menu');
    } catch {
      setMessageType('warning');
      setMessage('Invalid username or password');
    }
  }

  function insertItem() {
    setItems([...items, { name: '', code: '', price: '0' }]);
    setSelected(items.length);
  }

  function updateItem(rowIndex, key, value) {
    setItems(items.map((item, index) => index === rowIndex ? { ...item, [key]: value } : item));
  }

  async function saveItems() {
    let applied = 0;
    try {
      for (const item of items) {
        const body = { name: item.name, code: item.code, price: item.price };
        if (item.id) {
          await api(`/items/${item.id}`, { method: 'PUT', body: JSON.stringify(body) });
        } else {
          await api('/items', { method: 'POST', body: JSON.stringify(body) });
        }
        applied += 1;
      }
      await loadItems();
      setMessageType('info');
      setMessage(`Transaction complete: ${applied} records applied and saved.`);
    } catch (error) {
      setMessageType('warning');
      setMessage(error.message);
    }
  }

  function deleteItem() {
    const item = items[selected];
    if (!item || !item.id) {
      setItems(items.filter((_item, index) => index !== selected));
      setSelected(Math.max(0, selected - 1));
      return;
    }
    setConfirmation({
      message: 'Delete the selected item?',
      yes: async () => {
        try {
          await api(`/items/${item.id}`, { method: 'DELETE' });
          await loadItems();
          setConfirmation(null);
          setMessageType('info');
          setMessage(`Transaction complete: 1 records applied and saved.`);
        } catch (error) {
          setConfirmation(null);
          setMessageType('warning');
          setMessage(error.message);
        }
      }
    });
  }

  function moveSelection(direction) {
    if (!items.length) return;
    if (direction === 'first') setSelected(0);
    if (direction === 'prev') setSelected(index => Math.max(0, index - 1));
    if (direction === 'next') setSelected(index => Math.min(items.length - 1, index + 1));
    if (direction === 'last') setSelected(items.length - 1);
  }

  function openFind() {
    setFindText('%');
    setFindSelection(null);
    setFindOpen(true);
  }

  function findRows() {
    const needle = findText === '%' ? '' : findText.toLowerCase();
    return items.filter(item =>
      !needle ||
      item.name?.toLowerCase().includes(needle) ||
      item.code?.toLowerCase().includes(needle)
    );
  }

  function chooseFoundItem() {
    if (findSelection) {
      const index = items.findIndex(item => String(item.id) === String(findSelection));
      if (index >= 0) setSelected(index);
    }
    setFindOpen(false);
  }

  function insertItemsAllRow() {
    if (focusBlock === 'product') {
      setProducts([...products, { name: '' }]);
      setProductSelected(products.length);
      setParticulars([]);
      setFormula([]);
    } else if (focusBlock === 'particular') {
      setParticulars([...particulars, { sr: particulars.length + 1, type: '', f_code: '', valid: 1 }]);
      setParticularSelected(particulars.length);
    } else {
      setFocusBlock('formula');
      setFormula([...formula, { item_id: '', item_name: '', rate: 0, value_per_kg: '0' }]);
      setFormulaSelected(formula.length);
    }
  }

  function updateProduct(rowIndex, key, value) {
    setProducts(products.map((row, index) => index === rowIndex ? { ...row, [key]: value } : row));
  }

  function updateParticular(rowIndex, key, value) {
    setParticulars(particulars.map((row, index) => index === rowIndex ? { ...row, [key]: value } : row));
  }

  function updateFormula(rowIndex, key, value) {
    setFormula(formula.map((row, index) => index === rowIndex ? { ...row, [key]: value } : row));
  }

  async function saveItemsAll() {
    try {
      let product = products[productSelected];
      if (!product) throw Error('Select or add a product');
      let applied = 1;
      if (product.id) {
        await api(`/products/${product.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name: product.name })
        });
      } else {
        const created = await api('/products', {
          method: 'POST',
          body: JSON.stringify({ name: product.name })
        });
        product = { ...product, id: created.id };
        setProducts(products.map((row, index) => index === productSelected ? product : row));
      }

      const real = particulars.filter(row => String(row.type || '').trim());
      const result = await api(`/products/${product.id}/particulars`, {
        method: 'PUT',
        body: JSON.stringify({ particulars: real })
      });
      setParticulars(result);
      applied += result.length;

      let target = result[particularSelected] || null;
      if (!target) {
        target = await api(`/products/${product.id}/default-particular`, { method: 'POST' });
      }
      if (target) {
        await api(`/products/particular/${target.id}/formula`, {
          method: 'PUT',
          body: JSON.stringify({
            lines: formula.map(row => ({
              item_id: row.item_id,
              value_per_kg: row.value_per_kg
            }))
          })
        });
      }
      await loadProducts();
      setMessageType('info');
      setMessage(`Transaction complete: ${applied} records applied and saved.`);
    } catch (error) {
      setMessageType('warning');
      setMessage(error.message);
    }
  }

  function deleteItemsAll() {
    setConfirmation({
      message: 'Delete the selected record?',
      yes: async () => {
        try {
          if (focusBlock === 'product') {
            const product = products[productSelected];
            if (product?.id) await api(`/products/${product.id}`, { method: 'DELETE' });
            await loadProducts();
          } else if (focusBlock === 'particular') {
            const particular = particulars[particularSelected];
            if (particular?.id) {
              setParticulars(particulars.filter((_row, index) => index !== particularSelected));
              setFormula([]);
            }

            async function copyFormulaFrom() {
              if (!copySelection) return;
              const target = await api(`/products/particular/${copySelection}/formula`);
              setFormula(target.map(row => ({
                item_id: row.item_id,
                item_name: row.item_name,
                rate: row.rate,
                value_per_kg: String(row.value_per_kg)
              })));
              setCopyLookup(false);
            }
          } else {
            setFormula(formula.filter((_row, index) => index !== formulaSelected));
          }
          setConfirmation(null);
          setMessageType('info');
          setMessage('Transaction complete: 1 records applied and saved.');
        } catch (error) {
          setConfirmation(null);
          setMessageType('warning');
          setMessage(error.message);
        }
      }
    });
  }

  if (passwordGate) {
    return <main className="menu-screen">
      <header className="menu-band"><span>{company}</span></header>
      <PasswordDialog
        changeMode={changePassword}
        onOk={unlockItems}
        onCancel={() => { clearUnlock(); setPasswordGate(false); setChangePassword(false); setScreen('Menu'); }}
        onChangePassword={values => {
          if (!changePassword) setChangePassword(true);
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
      <form className="login-panel" onSubmit={login}>
        <label><span>Username</span><input name="username" defaultValue="admin" /></label>
        <label><span>Password</span><input name="password" type="password" /></label>
        <button type="submit">Login</button>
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
            onClick={event => {
              event.stopPropagation();
              if (entry.children) setFlyout(current => !current);
              else if (entry.action === 'exit') setScreen('Login');
              else enterScreen(entry.screen);
            }}
          >
            <span>{entry.label}</span>
            {entry.children && flyout && <aside className="menu-flyout">
              {entry.children.map(child => {
                const childWidth = 267 + 53 * 0.25;
                return <div
                  className="menu-bar"
                  style={{ width: childWidth }}
                  key={child}
                  onClick={event => { event.stopPropagation(); enterScreen(child); }}
                >{child}</div>;
              })}
            </aside>}
          </div>;
        })}
      </section>
      <footer className="menu-footer">{company}</footer>
    </main>;
  }

  if (screen === 'Items All') {
    const product = products[productSelected];
    const particular = particulars[particularSelected];
    const totalValue = formula.reduce((sum, row) =>
      sum + (Number(row.value_per_kg) || 0), 0);
    const totalCost = formula.reduce((sum, row) =>
      sum + ((Number(row.value_per_kg) || 0) * (Number(row.rate) || 0)), 0);
    return <main className="child-screen items-all-screen">
      <TitleStrip title={`${company} - [Items All]`} onClose={() => {
        clearUnlock();
        setScreen('Menu');
      }} />
      <Toolbar actions={[
        { label: 'Insert', onClick: insertItemsAllRow },
        { label: 'Save', onClick: saveItemsAll },
        { label: 'Delete', onClick: deleteItemsAll },
        { label: 'Find', onClick: () => setItemLookup(true) }
      ]} />
      <div className="items-all-top">
        <section>
          <BlockCaption>ITEM LIST</BlockCaption>
          <LegacyGrid
            columns={[
              { key: 'id', title: 'ID', width: 70, readOnly: true },
              { key: 'name', title: 'Name' }
            ]}
            rows={products}
            selected={productSelected}
            onSelect={index => selectProduct(index)}
            onChange={updateProduct}
            fillers={6}
          />
        </section>
        <section>
          <BlockCaption>PARTICULARS</BlockCaption>
          <LegacyGrid
            columns={[
              { key: 'sr', title: 'Sr.', width: 60, readOnly: true },
              { key: 'type', title: 'Type', width: '50%' },
              { key: 'f_code', title: 'F.Code', width: 100, readOnly: true },
              { key: 'valid', title: 'Valid', width: 70, type: 'checkbox' }
            ]}
            rows={particulars.map((row, index) => ({
              ...row,
              sr: row.sr || index + 1,
              f_code: row.f_code || `${product?.id || ''}-${index + 1}`
            }))}
            selected={particularSelected}
            onSelect={index => selectParticular(index)}
            onChange={updateParticular}
            fillers={6}
          />
        </section>
      </div>
      <section className="formula-section">
        <BlockCaption>FORMULA</BlockCaption>
        <span className="formula-caption">
          for: {product?.name || ''} / {particular?.type || '(Default)'}
        </span>
        <button
          type="button"
          className="copy-formula"
          onClick={async () => {
            setCopySelection(null);
            const rows = [];
            for (const productRow of products) {
              const particularRows = await api(`/products/${productRow.id}/particulars`);
              particularRows.forEach(particularRow => rows.push({
                id: particularRow.id,
                name: `${productRow.name} / ${particularRow.type}`
              }));
            }
            setCopyRows(rows);
            setCopyLookup(true);
          }}
        >Copy Formula From…</button>
        <LegacyGrid
          columns={[
            { key: 'item_id', title: 'ID', width: 70, readOnly: true },
            { key: 'item_name', title: 'Item Name', width: '42%' },
            { key: 'value_per_kg', title: 'Value', width: '18%', type: 'number' },
            { key: 'rate', title: 'Rate', width: '18%', readOnly: true },
            { key: 'cost', title: 'Cost Value', width: '18%', readOnly: true }
          ]}
          rows={[
            ...formula.map(row => ({
              ...row,
              item_name: row.item_name || '',
              rate: Number(row.rate || 0).toFixed(2),
              cost: ((Number(row.value_per_kg) || 0) * (Number(row.rate) || 0)).toFixed(3)
            })),
            {
              item_id: '',
              item_name: 'Total',
              value_per_kg: totalValue.toFixed(6),
              rate: '',
              cost: totalCost.toFixed(3),
              readonlyTotal: true
            }
          ]}
          selected={formulaSelected}
          onSelect={setFormulaSelected}
          onChange={updateFormula}
          fillers={4}
        />
        {Math.abs(totalValue - 1) > 0.001 &&
          <div className="formula-warning">
            Formula total is {totalValue.toFixed(6)}, expected 1.000 per kg
          </div>}
      </section>
      {copyLookup && <FindPopup
        title="Copy Formula From"
        rows={copyRows}
        value=""
        onValue={() => {}}
        onFind={setCopySelection}
        onOk={() => {
          if (formula.length) {
            setCopyLookup(false);
            setConfirmation({
              message: 'Replace the current formula?',
              yes: async () => {
                await copyFormulaFrom();
                setConfirmation(null);
              }
            });
          } else copyFormulaFrom();
        }}
        onCancel={() => setCopyLookup(false)}
      />}
      {itemLookup && <FindPopup
        title="Item Name"
        rows={items}
        value={findText}
        onValue={setFindText}
        onFind={setFindSelection}
        onOk={() => {
          const item = items.find(row => String(row.id) === String(findSelection));
          if (item && formulaSelected >= 0) {
            setFormula(formula.map((row, index) =>
              index === formulaSelected
                ? { ...row, item_id: item.id, item_name: item.name, rate: item.price }
                : row
            ));
          }
          setItemLookup(false);
        }}
        onCancel={() => setItemLookup(false)}
      />}
      {confirmation && <MessageBox
        message={confirmation.message}
        type="question"
        confirmation
        onYes={confirmation.yes}
        onNo={() => setConfirmation(null)}
      />}
      <MessageBox message={message} type={messageType} close={() => setMessage('')} />
    </main>;
  }

  if (screen === 'Items') {
    return <main className="child-screen">
      <TitleStrip title={`${company} - [Items]`} onClose={() => setScreen('Menu')} />
      <Toolbar actions={[
        { label: 'Insert', onClick: insertItem },
        { label: 'Save', onClick: saveItems },
        { label: 'Delete', onClick: deleteItem },
        { label: 'First', onClick: () => moveSelection('first') },
        { label: 'Prev', onClick: () => moveSelection('prev') },
        { label: 'Next', onClick: () => moveSelection('next') },
        { label: 'Last', onClick: () => moveSelection('last') },
        { label: 'Find', onClick: openFind }
      ]} />
      <BlockCaption>ITEM LIST</BlockCaption>
      <LegacyGrid
        columns={[
          { key: 'id', title: 'ID', width: 70, readOnly: true },
          { key: 'name', title: 'Name', width: '35%' },
          { key: 'code', title: 'Code', width: '25%' },
          { key: 'price', title: 'Price', width: '20%', type: 'number' }
        ]}
        rows={items}
        selected={selected}
        onSelect={setSelected}
        onChange={updateItem}
      />
      {findOpen && <FindPopup
        title="Name"
        rows={findRows()}
        value={findText}
        onValue={setFindText}
        onFind={setFindSelection}
        onOk={chooseFoundItem}
        onCancel={() => setFindOpen(false)}
      />}
      {confirmation && <MessageBox
        message={confirmation.message}
        type="question"
        confirmation
        onYes={confirmation.yes}
        onNo={() => setConfirmation(null)}
      />}
      <MessageBox message={message} type={messageType} close={() => setMessage('')} />
    </main>;
  }

  return <main className="child-screen">
    <TitleStrip title={`${company} - [${screen}]`} onClose={() => setScreen('Menu')} />
  </main>;
}
