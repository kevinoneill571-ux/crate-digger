// Crate-Digger helper. Runs inside the Max for Live device (node.script).
//
// 1. Serves the Crate-Digger app at http://127.0.0.1:8418 so the device window
//    (or Chrome) can show it.
// 2. Takes the WAVs you "Send to Live", saves them under
//    ~/Music/Crate-Digger/Sent to Live/, and asks crate-digger-live.js to put each
//    one on this track as a clip. It answers the page once Live has done it.

const maxApi = require('max-api');
const http = require('http');
const https = require('https');
const stems = require('./stems-host.js');
const saving = require('./save-host.js').makeSaver();
const folderHost = require('./folders-host.js');
const folders = folderHost.makeFolders(); // your sample folders in the sidebar
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 8418;
const SAVE_ROOT = path.join(os.homedir(), 'Music', 'Crate-Digger', 'Sent to Live');

// The app's files sit in ./app next to this script (installed device), or one
// folder up (while working on the project).
const APP_DIR = [path.join(__dirname, 'app'), path.join(__dirname, '..')]
  .find((d) => fs.existsSync(path.join(d, 'index.html')));

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.wav': 'audio/wav' };

const pending = new Map(); // job id -> function(ok, message)
let nextId = 1;

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function serveFile(req, res) {
  if (!APP_DIR) return send(res, 500, 'Crate-Digger app files are missing next to the device.', 'text/plain');
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(APP_DIR, rel));
  if (!file.startsWith(path.normalize(APP_DIR + path.sep))) return send(res, 403, 'No', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, data, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

const clean = (s, max) => String(s || '').replace(/[\/\\:*?"<>|\x00-\x1f]+/g, '-').replace(/^[.\s-]+|[\s-]+$/g, '').slice(0, max) || 'sample';

function uniquePath(dir, name) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  let p = path.join(dir, name);
  for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, base + '-' + i + ext);
  return p;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('That file is too big to send.')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

// Ask the Live script to make the clip, and wait for its answer.
function askLive(file, name, where) {
  return new Promise((resolve) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); resolve({ ok: false, message: 'Live didn\'t answer. The file is saved, so you can drag it in from the folder.' }); }, 10000);
    pending.set(id, (ok, message) => { clearTimeout(timer); pending.delete(id); resolve({ ok, message }); });
    maxApi.outlet('clip', id, file, name, where);
  });
}

maxApi.addHandler('done', (id, ok, ...message) => {
  const finish = pending.get(Number(id));
  if (finish) finish(Number(ok) === 1, message.join(' '));
});

async function handleSend(req, res, url) {
  const q = url.searchParams;
  const wav = await readBody(req, 1024 * 1024 * 1024);
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return send(res, 400, { ok: false, message: 'That wasn\'t a WAV file.' });
  const dir = path.join(SAVE_ROOT, clean(q.get('folder') || new Date().toISOString().slice(0, 10), 60));
  fs.mkdirSync(dir, { recursive: true });
  const file = uniquePath(dir, clean(q.get('name'), 120).replace(/\.wav$/i, '') + '.wav');
  fs.writeFileSync(file, wav);
  const where = q.get('where') === 'arrangement' ? 'arrangement' : 'session';
  const live = await askLive(file, clean(q.get('clip') || path.basename(file, '.wav'), 60), where);
  send(res, 200, { ok: live.ok, message: live.message, file });
}

// Jamendo files, the UCSB Cylinder Archive (its search pages and its audio) and the sample
// pack ZIPs (SampleRadar's, and Goldbaby's on MediaFire) can't be read by a web page
// directly, so the app asks for them here. Only those addresses pass.
const PROXY_HOSTS = /(^|\.)jamendo\.com$|^cylinders\.library\.ucsb\.edu$|^cylinders\.s3-us-west-2\.amazonaws\.com$|^cdn\.mos\.musicradar\.com$|^(www|download\d+)\.mediafire\.com$/;
function proxy(req, res, target, hops = 0) {
  let u;
  try { u = new URL(target); } catch (e) { return send(res, 403, 'Not allowed', 'text/plain'); }
  if (u.protocol !== 'https:' || !PROXY_HOSTS.test(u.hostname) || hops > 3) return send(res, 403, 'Not allowed', 'text/plain');
  const headers = req.headers.range ? { Range: req.headers.range } : {};
  https.get(u, { headers }, (up) => {
    if (up.statusCode >= 300 && up.statusCode < 400 && up.headers.location) {
      up.resume();
      return proxy(req, res, new URL(up.headers.location, u).href, hops + 1);
    }
    const out = { 'Cache-Control': 'no-store' };
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (up.headers[h]) out[h] = up.headers[h];
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  }).on('error', (e) => send(res, 502, e.message, 'text/plain'));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/proxy') return proxy(req, res, url.searchParams.get('url'));
  if (url.pathname.startsWith('/api/export/')) {
    saving.handle(req.method, url.pathname, url.searchParams, () => readBody(req, 1024 * 1024 * 1024))
      .then((r) => (r ? send(res, r.status, r.json) : send(res, 404, 'Not found', 'text/plain')));
    return;
  }
  if (url.pathname === '/api/folders' || url.pathname.startsWith('/api/folders/')) {
    folders.handle(req.method, url.pathname, url.searchParams).then((r) => {
      if (!r) return send(res, 404, 'Not found', 'text/plain');
      if (r.file) return folderHost.pipeFile(req, res, r);
      send(res, r.status, r.json);
    });
    return;
  }
  if (url.pathname.startsWith('/api/stems/')) {
    stems.handle(req.method, url.pathname, url.searchParams, () => readBody(req, 512 * 1024 * 1024)).then((r) => {
      if (!r) return send(res, 404, 'Not found', 'text/plain');
      if (r.file) return fs.readFile(r.file, (err, data) => (err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, data, 'audio/wav')));
      send(res, r.status, r.json);
    });
    return;
  }
  if (url.pathname === '/api/live') return send(res, 200, { live: true, folder: SAVE_ROOT });
  if (url.pathname === '/api/send' && req.method === 'POST') {
    return handleSend(req, res, url).catch((e) => send(res, 500, { ok: false, message: e.message || String(e) }));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'No', 'text/plain');
  serveFile(req, res);
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    maxApi.post('Crate-Digger is already running in another device (port ' + PORT + '). Use that one.');
    maxApi.outlet('busy');
  } else maxApi.post('Crate-Digger helper error: ' + e.message);
});

server.listen(PORT, '127.0.0.1', () => {
  maxApi.post('Crate-Digger is ready at http://127.0.0.1:' + PORT);
  maxApi.outlet('ready', 'http://127.0.0.1:' + PORT + '/');
});
