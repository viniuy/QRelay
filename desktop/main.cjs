// QRelay desktop shell. Serves the Expo web export (./web) from a private
// app:// origin so routing, the camera and crypto.subtle all get a secure,
// stable origin (a file:// page or a random localhost port would lose the
// saved history and settings on every launch).
const { app, BrowserWindow, dialog, ipcMain, protocol, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const SCHEME = 'app';
const HOST = 'qrelay';
const ORIGIN = `${SCHEME}://${HOST}`;
const WEB_ROOT = path.join(__dirname, 'web');

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Nothing loads from outside the app. Inline styles come from react-native-web.
const CSP = [
  "default-src 'self'",
  // blob: + wasm-unsafe-eval: the text reader runs Tesseract (WebAssembly) in a
  // worker built from a Blob. Still nothing is loaded from outside the app.
  "script-src 'self' blob: 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

function serve(request) {
  const url = new URL(request.url);
  if (url.host !== HOST) return new Response('Not found', { status: 404 });
  const rel = decodeURIComponent(url.pathname);
  const file = path.normalize(path.join(WEB_ROOT, rel));
  // Anything outside the web folder, or any route path, gets the app shell.
  const inside = file.startsWith(WEB_ROOT + path.sep);
  const target = inside && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(WEB_ROOT, 'index.html');
  const body = fs.readFileSync(target);
  const type = TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream';
  return new Response(body, { headers: { 'content-type': type, 'content-security-policy': CSP } });
}

// ---- Files ---------------------------------------------------------------

const filesRoot = () => path.join(app.getPath('documents'), 'QRelay');

// File names come from someone else's screen. Strip anything that could walk
// out of the folder or mean something special to Windows.
function safeName(name) {
  let s = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = `_${s}`;
  return s.slice(0, 180) || 'received.bin';
}

function insideRoot(p) {
  const root = filesRoot();
  const full = path.resolve(p);
  return full.startsWith(root + path.sep);
}

// Only these open with their default app. Everything else (.exe, .bat, .lnk,
// .js, .html …) is shown in Explorer, never run.
const OPENABLE = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.heic',
  '.txt', '.md', '.csv', '.json',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.odp', '.rtf',
  '.zip',
]);

ipcMain.on('qrelay:save', (event, name, bytes, sub) => {
  try {
    const dir = path.join(filesRoot(), sub === 'edited' ? 'edited' : 'received');
    fs.mkdirSync(dir, { recursive: true });
    const safe = safeName(name);
    const ext = path.extname(safe);
    const stem = ext ? safe.slice(0, -ext.length) : safe;
    let candidate = path.join(dir, safe);
    for (let n = 2; fs.existsSync(candidate); n++) candidate = path.join(dir, `${stem} (${n})${ext}`);
    fs.writeFileSync(candidate, Buffer.from(bytes), { flag: 'wx' });
    event.returnValue = { ok: true, path: candidate, name: path.basename(candidate) };
  } catch (e) {
    event.returnValue = { ok: false, error: String(e && e.message ? e.message : e) };
  }
});

ipcMain.on('qrelay:exists', (event, p) => {
  event.returnValue = typeof p === 'string' && insideRoot(p) && fs.existsSync(p);
});

ipcMain.handle('qrelay:open', async (_event, p) => {
  if (typeof p !== 'string' || !insideRoot(p) || !fs.existsSync(p)) throw new Error('That copy is gone.');
  if (OPENABLE.has(path.extname(p).toLowerCase())) {
    const err = await shell.openPath(p);
    if (!err) return 'opened';
  }
  shell.showItemInFolder(p);
  return 'revealed';
});

ipcMain.handle('qrelay:reveal', async (_event, p) => {
  if (typeof p !== 'string' || !insideRoot(p)) throw new Error('That copy is gone.');
  shell.showItemInFolder(p);
});

ipcMain.handle('qrelay:saveAs', async (event, name, bytes) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), safeName(name)) });
  if (result.canceled || !result.filePath) return 'cancelled';
  fs.writeFileSync(result.filePath, Buffer.from(bytes));
  return 'saved';
});

// ---- Window --------------------------------------------------------------

function createWindow() {
  const win = new BrowserWindow({
    width: 440,
    height: 900,
    minWidth: 360,
    minHeight: 640,
    title: 'QRelay',
    backgroundColor: '#F3F4F0',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // The sender's QR stream runs on timers; Chromium would slow them to a
      // crawl whenever the window loses focus or sits behind another one.
      backgroundThrottling: false,
    },
  });

  // Stay on the app's own origin; real links open in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) e.preventDefault();
  });

  void win.loadURL(`${ORIGIN}/`);
}

app.whenReady().then(() => {
  protocol.handle(SCHEME, serve);

  // The app sends only, so it never needs the camera or microphone. The one
  // permission it asks for keeps the screen on while streaming.
  const fromApp = (wc, origin) => (origin ?? wc?.getURL() ?? '').startsWith(ORIGIN);
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(fromApp(wc, details.requestingUrl) && permission === 'screen-wake-lock');
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) =>
    fromApp(wc, origin) && permission === 'screen-wake-lock',
  );

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
