// Crate-Digger plugin helper. The VST3/AU plugin starts one of these for each open
// plugin, using the Node.js built into the Crate-Digger Mac app, and shows the page it
// serves in the plugin window. It's the Live device's helper without the Live parts:
//
// - serves the app on a free port on this Mac only (127.0.0.1), and prints
//   "READY <port>" so the plugin knows where to look
// - /proxy for Jamendo files, the UCSB Cylinder Archive and sample pack ZIPs, /api/export (saving), /api/stems (stem separation)
// - /api/send: saves a WAV under ~/Music/Crate-Digger/Sent to DAW/ and answers with its
//   path; the page then hands that path to the plugin, which offers it for dragging
//
// It quits by itself when the plugin (or the DAW) goes away.

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const stems = require('./stems-host.js');
// SliceLab starts its own helper with a private transfer directory.
const digFolder = process.argv[3] || null;
const saving = require('./save-host.js').makeSaver(undefined, digFolder);
const folderHost = require('./folders-host.js');
const folders = folderHost.makeFolders(); // your sample folders in the sidebar

const SAVE_ROOT = path.join(os.homedir(), 'Music', 'Crate-Digger', 'Sent to DAW');
const APP_DIR = [path.join(__dirname, 'app'), path.join(__dirname, '..')]
  .find((d) => fs.existsSync(path.join(d, 'index.html')));

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.wav': 'audio/wav' };

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function serveFile(req, res) {
  if (!APP_DIR) return send(res, 500, 'Crate-Digger app files are missing from the plugin.', 'text/plain');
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

// Save the cut sound where the plugin can offer it for dragging into a track.
async function handleSend(req, res, url) {
  const q = url.searchParams;
  const wav = await readBody(req, 1024 * 1024 * 1024);
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return send(res, 400, { ok: false, message: 'That wasn\'t a WAV file.' });
  const dir = path.join(SAVE_ROOT, clean(q.get('folder') || new Date().toISOString().slice(0, 10), 60));
  fs.mkdirSync(dir, { recursive: true });
  const file = uniquePath(dir, clean(q.get('name'), 120).replace(/\.wav$/i, '') + '.wav');
  fs.writeFileSync(file, wav);
  send(res, 200, { ok: true, message: 'ready. Drag it from the strip at the bottom of this window into a track.', file });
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
  if (url.pathname === '/api/live') return send(res, 200, digFolder ? { live: false } : { live: true, host: 'plugin', folder: SAVE_ROOT });
  if (!digFolder && url.pathname === '/api/send' && req.method === 'POST') {
    return handleSend(req, res, url).catch((e) => send(res, 500, { ok: false, message: e.message || String(e) }));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'No', 'text/plain');
  serveFile(req, res);
});

function quit() { try { stems.stopAll(); } catch (e) { /* nothing running */ } process.exit(0); }

server.listen(0, '127.0.0.1', () => {
  const port = String(server.address().port);
  if (digFolder) {
    const ready = path.join(digFolder, 'ready');
    fs.writeFileSync(ready + '.tmp', port);
    fs.renameSync(ready + '.tmp', ready);
  }
  process.stdout.write('READY ' + port + '\n');
});
server.on('error', (e) => { process.stdout.write('ERROR ' + e.message + '\n'); process.exit(1); });

// The plugin's process id is passed in; once it's gone (plugin closed, DAW quit or
// crashed), stop. The plugin also stops this helper itself when it's removed.
const parent = Number(process.argv[2]) || process.ppid;
setInterval(() => { try { process.kill(parent, 0); } catch (e) { quit(); } if (process.ppid === 1) quit(); }, 2000);
process.on('SIGTERM', quit);
process.on('SIGINT', quit);
