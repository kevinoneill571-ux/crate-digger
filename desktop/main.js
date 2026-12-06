// Crate-Digger as a standalone Mac app (Electron).
//
// The app's pages are served from inside the app under app://crate-digger/, a fixed
// address so settings (like the Freesound key) are remembered between launches.

const { app, BrowserWindow, protocol, net, shell, Menu, dialog } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const stems = require('./stems-host.js');
// Exports: the Mac's folder window, starting at the folder used last time (see save-host.js).
const saving = require('./save-host.js').makeSaver(async (start) => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose where to save your WAV files', defaultPath: start, buttonLabel: 'Save here', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

// Your sample folders in the sidebar (see folders-host.js), picked with the Mac's folder window.
const fs = require('fs');
const { Readable } = require('stream');
const folderHost = require('./folders-host.js');
const folders = folderHost.makeFolders(async (start) => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder of your samples', defaultPath: start, buttonLabel: 'Add folder', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
function folderFile(req, info) {
  const r = folderHost.rangeOf(req.headers.get('range'), info.size);
  const head = { 'Content-Type': info.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  if (r === 'bad') return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + info.size } });
  if (!r) return new Response(Readable.toWeb(fs.createReadStream(info.file)), { status: 200, headers: Object.assign(head, { 'Content-Length': String(info.size) }) });
  return new Response(Readable.toWeb(fs.createReadStream(info.file, r)), { status: 206,
    headers: Object.assign(head, { 'Content-Range': `bytes ${r.start}-${r.end}/${info.size}`, 'Content-Length': String(r.end - r.start + 1) }) });
}

const WEB = path.join(__dirname, 'web');
app.setName('Crate-Digger');

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
}]);

// Only one Crate-Digger window at a time; opening it again brings that one forward.
if (!app.requestSingleInstanceLock()) app.quit();

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 820, minHeight: 600,
    title: 'Crate-Digger', backgroundColor: '#0A0A0A', show: false,
    webPreferences: {
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      autoplayPolicy: 'no-user-gesture-required' // sounds play even after a slow archive lookup
    }
  });
  win.once('ready-to-show', () => win.show());
  // Links like "View on Internet Archive" open in your normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  win.loadURL('app://crate-digger/index.html');
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const here = new URL(req.url);
    // Jamendo files, the UCSB Cylinder Archive (its search pages and its audio) and the sample
    // pack ZIPs (SampleRadar's, and Goldbaby's on MediaFire) can't be read by a web page
    // directly, so the app fetches them here. Only those addresses pass.
    if (here.pathname === '/proxy') {
      let target;
      try { target = new URL(here.searchParams.get('url')); } catch (e) { return new Response('Not allowed', { status: 403 }); }
      if (target.protocol !== 'https:' || !/(^|\.)jamendo\.com$|^cylinders\.library\.ucsb\.edu$|^cylinders\.s3-us-west-2\.amazonaws\.com$|^cdn\.mos\.musicradar\.com$|^(www|download\d+)\.mediafire\.com$/.test(target.hostname)) return new Response('Not allowed', { status: 403 });
      const range = req.headers.get('range');
      return net.fetch(target.href, { headers: range ? { Range: range } : {}, bypassCustomProtocolHandlers: true });
    }
    if (here.pathname.startsWith('/api/export/')) {
      return saving.handle(req.method, here.pathname, here.searchParams, async () => Buffer.from(await req.arrayBuffer())).then((r) =>
        (r ? new Response(JSON.stringify(r.json), { status: r.status, headers: { 'Content-Type': 'application/json' } }) : new Response('Not found', { status: 404 })));
    }
    if (here.pathname === '/api/folders' || here.pathname.startsWith('/api/folders/')) {
      return folders.handle(req.method, here.pathname, here.searchParams).then((r) => {
        if (!r) return new Response('Not found', { status: 404 });
        if (r.file) return folderFile(req, r);
        return new Response(JSON.stringify(r.json), { status: r.status, headers: { 'Content-Type': 'application/json' } });
      });
    }
    // Stem separation with mix[flow]'s engine (see stems-host.js).
    if (here.pathname.startsWith('/api/stems/')) {
      return stems.handle(req.method, here.pathname, here.searchParams, async () => Buffer.from(await req.arrayBuffer())).then((r) => {
        if (!r) return new Response('Not found', { status: 404 });
        if (r.file) return net.fetch(pathToFileURL(r.file).toString());
        return new Response(JSON.stringify(r.json), { status: r.status, headers: { 'Content-Type': 'application/json' } });
      });
    }
    const rel = decodeURIComponent(here.pathname);
    const file = path.normalize(path.join(WEB, rel));
    if (!file.startsWith(WEB + path.sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // Allow the folder picker used by Export.
  require('electron').session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(['fileSystem', 'media', 'clipboard-sanitized-write'].includes(permission)));

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu', label: 'Crate-Digger' },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' }
  ]));
  createWindow();
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => stems.stopAll());
