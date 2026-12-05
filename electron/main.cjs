const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, dialog, Menu, shell } = require('electron');

let mainWindow;
let serverRuntime;
let shutdownPromise;
let serverClosed = false;

app.setName('GSN Paint');
app.setPath('userData', path.join(app.getPath('appData'), 'GSN Paint'));

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('window-all-closed', () => app.quit());

  app.on('before-quit', event => {
    if (!serverRuntime || serverClosed) return;
    event.preventDefault();
    if (shutdownPromise) return;
    shutdownPromise = serverRuntime.close().then(() => {
      serverClosed = true;
      app.quit();
    }).catch(error => {
      console.error('GSN Paint server shutdown failed:', error);
      dialog.showErrorBox('GSN Paint', `The local server could not shut down cleanly.\n\n${error.message}`);
      app.exit(1);
    });
  });

  app.whenReady().then(startDesktopApp).catch(error => {
    console.error('GSN Paint desktop startup failed:', error);
    dialog.showErrorBox('GSN Paint', `The application could not start.\n\n${error.message}`);
    app.quit();
  });
}

function getJwtSecret(userData) {
  const secretPath = path.join(userData, 'jwt.secret');
  try {
    const secret = fs.readFileSync(secretPath, 'utf8').trim();
    if (!secret) throw new Error(`The JWT secret file is empty: ${secretPath}`);
    return secret;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const secret = crypto.randomBytes(48).toString('hex');
  try {
    fs.writeFileSync(secretPath, secret, { flag: 'wx', mode: 0o600 });
    return secret;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return getJwtSecret(userData);
  }
}

function openExternal(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (parsed.protocol === 'https:') {
    shell.openExternal(parsed.toString()).catch(error => {
      console.error('Could not open external link:', error);
    });
  }
}

async function startDesktopApp() {
  Menu.setApplicationMenu(null);

  const userData = app.getPath('userData');
  const dataDir = path.join(userData, 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const dbPath = path.join(dataDir, 'gsn.sqlite');
  process.env.DB_PATH = dbPath;
  process.env.JWT_SECRET = getJwtSecret(userData);
  process.env.COMPANY_NAME = 'GSN Paint';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  process.env.NODE_ENV = 'production';

  const appPath = app.getAppPath();
  const serverIndexPath = path.join(appPath, 'server', 'index.js');
  const staticDir = path.join(appPath, 'client', 'dist');
  const { startServer } = await import(pathToFileURL(serverIndexPath).href);
  serverRuntime = await startServer({
    port: 0,
    host: '127.0.0.1',
    dbPath,
    staticDir
  });

  const appUrl = `http://127.0.0.1:${serverRuntime.port}`;
  const localOrigin = new URL(appUrl).origin;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100,
    minHeight: 680,
    show: false,
    title: 'GSN Paint',
    backgroundColor: '#E9E0C6',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(appPath, 'electron', 'preload.cjs'),
      devTools: !app.isPackaged
    }
  });

  const denyExternalNavigation = (event, url) => {
    let origin;
    try {
      origin = new URL(url).origin;
    } catch {
      event.preventDefault();
      return;
    }
    if (origin === localOrigin) return;
    event.preventDefault();
    openExternal(url);
  };
  mainWindow.webContents.on('will-navigate', denyExternalNavigation);
  mainWindow.webContents.on('will-redirect', denyExternalNavigation);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  await mainWindow.loadURL(appUrl);
}
