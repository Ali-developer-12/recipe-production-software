import React, { useEffect, useState } from 'react';
import { api, setToken } from './api.js';
import menu from './menuConfig.js';
import {
  TitleStrip, Toolbar, BlockCaption, LegacyGrid, FindPopup, MessageBox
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
    setScreen(name);
    if (name === 'Items') loadItems();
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
