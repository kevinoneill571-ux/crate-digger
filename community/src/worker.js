// Crate-Digger Community: the online part of Community packs.
//
// A Cloudflare Worker. Packs (ZIP files) and covers live in R2 storage; the list of
// packs, uploaders and reports lives in a D1 database. Crate-Digger talks to it:
//
//   Anyone      GET  /packs                  the live packs (no download counts)
//               GET  /packs/:id/zip          the pack, or any part of it (Range)
//               GET  /packs/:id/cover        its cover picture
//               GET  /p/:id                  a plain web page for the pack, to share
//               POST /packs/:id/report       "Report this pack" (emails the owner)
//
//   Uploaders   (header X-Invite-Code: the code the owner gave them)
//               GET  /me                     who the code belongs to
//               GET  /mine                   their packs, with status
//               POST /uploads                start a pack: name, details, size
//               PUT  /uploads/:id/parts/:n   one piece of the ZIP (each up to 50 MB)
//               PUT  /uploads/:id/cover      the cover picture (JPEG/PNG, 2 MB)
//               POST /uploads/:id/complete   finish: check the ZIP, email the owner
//               DELETE /packs/:id            remove their pack
//
//   Owner       (header X-Admin-Key: the ADMIN_KEY secret)
//               GET  /admin/packs?status=    packs waiting for review (or any status)
//               POST /admin/packs/:id        { action: approve | reject | pause, note }
//               GET  /admin/invites          invite codes
//               POST /admin/invites          { name } makes a new code
//               POST /admin/invites/:code    { active: true | false }
//               GET  /admin/reports          reports not yet dealt with
//               POST /admin/reports/:id      marks one dealt with

const MAX_PACK = 500 * 1024 * 1024;          // 500 MB per pack
const MAX_PART = 50 * 1024 * 1024 + 1024;    // the app sends 50 MB pieces
const MAX_COVER = 2 * 1024 * 1024;
const MAX_FILES = 5000;
const AUDIO = /\.(wav|aif|aiff|flac)$/i;
const KINDS = ['drums', 'loops', 'one-shots', 'vocals', 'textures', 'instruments', 'other'];
const LICENSES = ['cc0', 'ccby'];

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    try {
      const res = await route(request, env, ctx);
      for (const [k, v] of Object.entries(cors())) res.headers.set(k, v);
      return res;
    } catch (e) {
      if (e instanceof Answer) return json({ error: e.message }, e.status);
      console.error(e && e.stack || e);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }
  }
};

class Answer extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new Answer(status, message); };

function cors() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Range, X-Invite-Code, X-Admin-Key',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
    'Access-Control-Max-Age': '86400'
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const m = request.method;
  const at = (...want) => want.length === parts.length && want.every((w, i) => w === '*' || w === parts[i]);

  if (parts.length === 0 && m === 'GET') return json({ service: 'Crate-Digger Community', ok: true });

  // ---------- Anyone ----------
  if (at('packs') && m === 'GET') return listPacks(env);
  if (at('packs', '*', 'zip') && (m === 'GET' || m === 'HEAD')) return packZip(request, env, parts[1], url);
  if (at('packs', '*', 'cover') && m === 'GET') return packCover(env, parts[1], url, request);
  if (at('p', '*') && m === 'GET') return packPage(env, parts[1], url);
  if (at('packs', '*', 'report') && m === 'POST') return report(request, env, ctx, parts[1]);

  // ---------- Uploaders ----------
  if (at('me') && m === 'GET') { const u = await uploader(request, env); return json({ name: u.name }); }
  if (at('mine') && m === 'GET') return mine(request, env);
  if (at('uploads') && m === 'POST') return startUpload(request, env);
  if (at('uploads', '*', 'parts', '*') && m === 'PUT') return uploadPart(request, env, parts[1], parts[3]);
  if (at('uploads', '*', 'cover') && m === 'PUT') return uploadCover(request, env, parts[1]);
  if (at('uploads', '*', 'complete') && m === 'POST') return completeUpload(request, env, ctx, parts[1]);
  if (at('packs', '*') && m === 'DELETE') return removePack(request, env, parts[1]);

  // ---------- Owner ----------
  if (parts[0] === 'admin') {
    admin(request, env);
    if (at('admin', 'packs') && m === 'GET') return adminPacks(env, url.searchParams.get('status') || 'pending');
    if (at('admin', 'packs', '*') && m === 'POST') return adminPack(request, env, parts[2]);
    if (at('admin', 'invites') && m === 'GET') return json({ invites: (await env.DB.prepare('SELECT code, name, active, created_at FROM uploaders ORDER BY created_at DESC').all()).results });
    if (at('admin', 'invites') && m === 'POST') return newInvite(request, env);
    if (at('admin', 'invites', '*') && m === 'POST') return setInvite(request, env, parts[2]);
    if (at('admin', 'reports') && m === 'GET') return json({ reports: (await env.DB.prepare('SELECT r.id, r.pack, r.reason, r.created_at, p.name, p.status FROM reports r LEFT JOIN packs p ON p.id = r.pack WHERE r.done = 0 ORDER BY r.id DESC').all()).results });
    if (at('admin', 'reports', '*') && m === 'POST') { await env.DB.prepare('UPDATE reports SET done = 1 WHERE id = ?').bind(Number(parts[2])).run(); return json({ ok: true }); }
  }
  return json({ error: 'Not found.' }, 404);
}

// ---------- Who's asking ----------

async function uploader(request, env) {
  const code = (request.headers.get('X-Invite-Code') || '').trim().toUpperCase();
  if (!code) fail(401, 'Type your invite code first.');
  const u = await env.DB.prepare('SELECT code, name, active FROM uploaders WHERE code = ?').bind(code).first();
  if (!u || !u.active) fail(401, 'That invite code doesn\'t work. Check it with the person who gave it to you.');
  return u;
}

function admin(request, env) {
  const key = request.headers.get('X-Admin-Key') || '';
  if (!env.ADMIN_KEY || !same(key, env.ADMIN_KEY)) fail(401, 'That reviewer key isn\'t right.');
}

// Compares without giving away how much of the key matched.
function same(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

// May this request see a pack that isn't live yet? (Its uploader, or the owner.)
async function insider(request, env, pack, url) {
  const key = request.headers.get('X-Admin-Key') || url.searchParams.get('key') || '';
  if (key && env.ADMIN_KEY && same(key, env.ADMIN_KEY)) return true;
  const code = (request.headers.get('X-Invite-Code') || url.searchParams.get('code') || '').trim().toUpperCase();
  return !!code && code === pack.uploader;
}

// ---------- Anyone ----------

function publicPack(p) {
  return {
    id: p.id, name: p.name, by: p.by, description: p.description, tags: p.tags,
    license: p.license, kind: p.kind, files: p.files, size: p.size, words: p.words,
    cover: !!p.has_cover, added: p.live_at || p.created_at
  };
}

async function listPacks(env) {
  const { results } = await env.DB.prepare(
    'SELECT p.*, u.name AS by FROM packs p JOIN uploaders u ON u.code = p.uploader WHERE p.status = \'live\' ORDER BY p.live_at DESC'
  ).all();
  const res = json({ packs: results.map(publicPack) });
  res.headers.set('Cache-Control', 'public, max-age=60');
  return res;
}

async function packRow(env, id) {
  return env.DB.prepare('SELECT p.*, u.name AS by FROM packs p JOIN uploaders u ON u.code = p.uploader WHERE p.id = ?').bind(id).first();
}

async function packZip(request, env, id, url) {
  const p = await packRow(env, id);
  if (!p || p.status === 'uploading' || p.status === 'removed') fail(404, 'No such pack.');
  if (p.status !== 'live' && !(await insider(request, env, p, url))) fail(404, 'No such pack.');
  const name = (p.name.replace(/[^\w .()'-]+/g, '').trim() || 'pack') + '.zip';
  const headers = new Headers({
    'Content-Type': 'application/zip', 'Accept-Ranges': 'bytes',
    'Content-Disposition': 'attachment; filename="' + name + '"',
    'Cache-Control': p.status === 'live' ? 'public, max-age=3600' : 'no-store'
  });
  const range = request.headers.get('Range');
  if (request.method === 'HEAD') {
    const head = await env.PACKS.head(zipKey(id));
    if (!head) fail(404, 'No such pack.');
    headers.set('Content-Length', String(head.size));
    return new Response(null, { headers });
  }
  const head = range ? await env.PACKS.head(zipKey(id)) : null;
  const want = head ? byteRange(range, head.size) : null;
  if (want === false) {
    headers.set('Content-Range', 'bytes */' + head.size);
    return new Response(null, { status: 416, headers });
  }
  const obj = await env.PACKS.get(zipKey(id), want ? { range: { offset: want.start, length: want.end - want.start + 1 } } : {});
  if (!obj) fail(404, 'No such pack.');
  if (want) {
    headers.set('Content-Range', 'bytes ' + want.start + '-' + want.end + '/' + obj.size);
    headers.set('Content-Length', String(want.end - want.start + 1));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers });
}

async function packCover(env, id, url, request) {
  const p = await packRow(env, id);
  if (!p || !p.has_cover) fail(404, 'No cover.');
  if (p.status !== 'live' && !(await insider(request, env, p, url))) fail(404, 'No cover.');
  const obj = await env.PACKS.get(coverKey(id));
  if (!obj) fail(404, 'No cover.');
  return new Response(obj.body, {
    headers: { 'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'public, max-age=3600' }
  });
}

// "bytes=100-199", "bytes=100-" or "bytes=-500" -> { start, end }; null to send it all;
// false if the range is past the end.
function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) return false;
  return { start, end };
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
}

const LICENSE_TEXT = {
  cc0: ['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'Use these sounds in anything, including music you sell. No credit needed.'],
  ccby: ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'Use these sounds in anything, including music you sell, as long as you credit the maker.']
};

async function packPage(env, id, url) {
  const p = await packRow(env, id);
  if (!p || p.status !== 'live') {
    return new Response('<!DOCTYPE html><meta charset="utf-8"><title>Not found</title><p>That pack isn\'t available.</p>', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  const [lic, licUrl, licNote] = LICENSE_TEXT[p.license] || LICENSE_TEXT.cc0;
  const mb = Math.max(1, Math.round(p.size / 1048576));
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.name)} by ${esc(p.by)} · Crate-Digger Community</title>
<style>body{margin:0;background:#0A0A0A;color:#EEE;font:16px/1.5 -apple-system,system-ui,sans-serif}main{max-width:640px;margin:48px auto;padding:0 20px}
h1{margin:0 0 4px;font-size:28px}.by{color:#AAA}.cover{width:160px;height:160px;border-radius:8px;object-fit:cover;margin-bottom:20px}
.lic{display:inline-block;margin:16px 0;padding:4px 10px;border:1px solid #E2B13C;border-radius:4px;color:#F0D58A}
a{color:#F0D58A}.dl{display:inline-block;margin-top:12px;padding:10px 16px;background:#E2B13C;color:#111;border-radius:6px;text-decoration:none;font-weight:600}
.small{color:#888;font-size:14px;margin-top:32px}</style></head><body><main>
${p.has_cover ? `<img class="cover" src="${esc(url.origin)}/packs/${esc(p.id)}/cover" alt="">` : ''}
<h1>${esc(p.name)}</h1><div class="by">by ${esc(p.by)} · ${p.files} sounds · ${mb} MB</div>
${p.description ? `<p>${esc(p.description)}</p>` : ''}
<div class="lic"><a href="${licUrl}">${lic}</a></div><p>${licNote}${p.license === 'ccby' ? ` Credit: “${esc(p.name)}” by ${esc(p.by)}, ${lic}.` : ''}</p>
<a class="dl" href="${esc(url.origin)}/packs/${esc(p.id)}/zip">Download the pack (ZIP)</a>
<p class="small">A free pack from Crate-Digger Community. In Crate-Digger, open Community to play and grab single sounds without downloading the whole pack.</p>
</main></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}

async function report(request, env, ctx, id) {
  const p = await packRow(env, id);
  if (!p || p.status !== 'live') fail(404, 'No such pack.');
  const body = await readJson(request);
  const reason = clean(body.reason, 2000);
  if (reason.length < 3) fail(400, 'Say what\'s wrong with the pack.');
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE pack = ? AND created_at > ?').bind(id, new Date(Date.now() - 3600e3).toISOString()).first();
  if (recent.n >= 20) return json({ ok: true });   // plenty already; don't flood the inbox
  await env.DB.prepare('INSERT INTO reports (pack, reason, created_at) VALUES (?, ?, ?)').bind(id, reason, now()).run();
  ctx.waitUntil(email(env, 'Crate-Digger: a pack was reported: ' + p.name,
    `Someone reported "${p.name}" by ${p.by}.\n\nWhat they said:\n${reason}\n\n` +
    `To pause it while you look, open Crate-Digger › Settings › Community reviewer.`));
  return json({ ok: true });
}

// ---------- Uploaders ----------

async function mine(request, env) {
  const u = await uploader(request, env);
  const { results } = await env.DB.prepare(
    'SELECT p.*, u.name AS by FROM packs p JOIN uploaders u ON u.code = p.uploader WHERE p.uploader = ? AND p.status NOT IN (\'uploading\', \'removed\') ORDER BY p.created_at DESC'
  ).bind(u.code).all();
  return json({ name: u.name, packs: results.map((p) => Object.assign(publicPack(p), { status: p.status, note: p.note })) });
}

async function startUpload(request, env) {
  const u = await uploader(request, env);
  const b = await readJson(request);
  const name = clean(b.name, 80);
  const description = clean(b.description, 1000);
  const tags = clean(b.tags, 200).split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12).join(', ');
  const kind = String(b.kind || '').toLowerCase();
  const license = String(b.license || '').toLowerCase();
  const size = Number(b.size);
  if (!name) fail(400, 'Give the pack a name.');
  if (!KINDS.includes(kind)) fail(400, 'Pick what kind of pack it is.');
  if (!LICENSES.includes(license)) fail(400, 'Pick a license: CC0 or CC BY.');
  if (b.confirmed !== true) fail(400, 'Please tick the boxes to confirm the sounds are yours.');
  if (!Number.isFinite(size) || size < 22) fail(400, 'The pack is empty.');
  if (size > MAX_PACK) fail(413, 'Packs can be up to 500 MB. This one is ' + Math.ceil(size / 1048576) + ' MB.');
  // Unfinished uploads from this person (a dropped connection, say) are cleared away.
  const stale = await env.DB.prepare('SELECT id, upload_id FROM packs WHERE uploader = ? AND status = \'uploading\'').bind(u.code).all();
  for (const s of stale.results) await dropUpload(env, s.id, s.upload_id);
  const id = newId();
  const mp = await env.PACKS.createMultipartUpload(zipKey(id), { httpMetadata: { contentType: 'application/zip' } });
  await env.DB.prepare(
    'INSERT INTO packs (id, uploader, name, description, tags, license, kind, status, size, upload_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, \'uploading\', ?, ?, ?)'
  ).bind(id, u.code, name, description, tags, license, kind, size, mp.uploadId, now()).run();
  return json({ id, partSize: 50 * 1024 * 1024 });
}

async function ownUpload(request, env, id) {
  const u = await uploader(request, env);
  const p = await env.DB.prepare('SELECT * FROM packs WHERE id = ?').bind(id).first();
  if (!p || p.uploader !== u.code) fail(404, 'No such upload.');
  return { u, p };
}

async function uploadPart(request, env, id, n) {
  const { p } = await ownUpload(request, env, id);
  if (p.status !== 'uploading') fail(409, 'That upload is already finished.');
  const number = Number(n);
  if (!Number.isInteger(number) || number < 1 || number > 20) fail(400, 'Bad piece number.');
  const length = Number(request.headers.get('Content-Length'));
  if (!(length > 0) || length > MAX_PART) fail(413, 'That piece is too big.');
  const mp = env.PACKS.resumeMultipartUpload(zipKey(id), p.upload_id);
  const part = await mp.uploadPart(number, request.body);
  return json({ partNumber: part.partNumber, etag: part.etag });
}

async function uploadCover(request, env, id) {
  const { p } = await ownUpload(request, env, id);
  if (p.status !== 'uploading' && p.status !== 'pending') fail(409, 'You can only change the cover before the pack is reviewed.');
  const type = (request.headers.get('Content-Type') || '').split(';')[0];
  if (type !== 'image/jpeg' && type !== 'image/png') fail(400, 'The cover must be a JPEG or PNG picture.');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_COVER) fail(413, 'The cover picture can be up to 2 MB.');
  const b = new Uint8Array(bytes);
  const jpeg = b[0] === 0xFF && b[1] === 0xD8, png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47;
  if (!jpeg && !png) fail(400, 'The cover must be a JPEG or PNG picture.');
  await env.PACKS.put(coverKey(id), bytes, { httpMetadata: { contentType: jpeg ? 'image/jpeg' : 'image/png' } });
  await env.DB.prepare('UPDATE packs SET has_cover = 1 WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

async function completeUpload(request, env, ctx, id) {
  const { u, p } = await ownUpload(request, env, id);
  if (p.status !== 'uploading') fail(409, 'That upload is already finished.');
  const b = await readJson(request);
  const list = Array.isArray(b.parts) ? b.parts : [];
  if (!list.length) fail(400, 'No pieces were uploaded.');
  const mp = env.PACKS.resumeMultipartUpload(zipKey(id), p.upload_id);
  await mp.complete(list.map((x) => ({ partNumber: Number(x.partNumber), etag: String(x.etag) })));

  // Check the ZIP before anyone is asked to listen to it.
  let check;
  try {
    check = await checkZip(env, zipKey(id));
  } catch (e) {
    await dropUpload(env, id, null);
    fail(400, e instanceof Answer ? e.message : 'That file isn\'t a ZIP Crate-Digger can read.');
  }
  await env.DB.prepare('UPDATE packs SET status = \'pending\', size = ?, files = ?, words = ?, upload_id = NULL WHERE id = ?')
    .bind(check.size, check.files, check.words, id).run();
  ctx.waitUntil(email(env, 'Crate-Digger: new pack to review: ' + p.name,
    `${u.name} uploaded a pack.\n\n` +
    `Name: ${p.name}\nKind: ${p.kind}\nLicense: ${p.license === 'ccby' ? 'CC BY (credit)' : 'CC0'}\n` +
    `Sounds: ${check.files} (${Math.max(1, Math.round(check.size / 1048576))} MB)\n` +
    (p.tags ? `Tags: ${p.tags}\n` : '') + (p.description ? `\n${p.description}\n` : '') +
    `\nTo listen and approve it, open Crate-Digger › Settings › Community reviewer.`));
  return json({ ok: true, id, status: 'pending', files: check.files });
}

async function removePack(request, env, id) {
  const { p } = await ownUpload(request, env, id);
  await dropUpload(env, id, p.status === 'uploading' ? p.upload_id : null);
  return json({ ok: true });
}

// Deletes a pack's files and marks it removed (the row stays, so reports still make sense).
async function dropUpload(env, id, uploadId) {
  if (uploadId) { try { await env.PACKS.resumeMultipartUpload(zipKey(id), uploadId).abort(); } catch (e) { /* already gone */ } }
  await env.PACKS.delete([zipKey(id), coverKey(id)]);
  await env.DB.prepare('UPDATE packs SET status = \'removed\', upload_id = NULL WHERE id = ?').bind(id).run();
}

// Reads the ZIP's list of files (at its end) and checks every file is a sound
// Crate-Digger can open. Returns the size, the number of sounds and words for search.
async function checkZip(env, key) {
  const head = await env.PACKS.head(key);
  if (!head) fail(400, 'The upload didn\'t arrive.');
  if (head.size > MAX_PACK) fail(413, 'Packs can be up to 500 MB.');
  const tailLen = Math.min(head.size, 65557);
  const tail = new Uint8Array(await (await env.PACKS.get(key, { range: { offset: head.size - tailLen, length: tailLen } })).arrayBuffer());
  const v = new DataView(tail.buffer);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) fail(400, 'That file isn\'t a ZIP.');
  const count = v.getUint16(end + 10, true), size = v.getUint32(end + 12, true), offset = v.getUint32(end + 16, true);
  if (count === 0xFFFF || offset === 0xFFFFFFFF) fail(400, 'That ZIP is in a format Crate-Digger can\'t open (ZIP64).');
  if (count > MAX_FILES) fail(400, 'Packs can have up to ' + MAX_FILES + ' files.');
  if (offset + size > head.size) fail(400, 'That ZIP is damaged.');
  const dir = new Uint8Array(await (await env.PACKS.get(key, { range: { offset, length: size } })).arrayBuffer());
  const d = new DataView(dir.buffer);
  const text = new TextDecoder();
  const words = new Set();
  let sounds = 0;
  const bad = [];
  for (let n = 0, p = 0; n < count; n++) {
    if (p + 46 > dir.length || d.getUint32(p, true) !== 0x02014b50) fail(400, 'That ZIP is damaged.');
    const method = d.getUint16(p + 10, true);
    const nameLen = d.getUint16(p + 28, true), extra = d.getUint16(p + 30, true), comment = d.getUint16(p + 32, true);
    const name = text.decode(dir.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, '/');
    p += 46 + nameLen + extra + comment;
    if (name.endsWith('/') || name.includes('__MACOSX') || /(^|\/)\./.test(name)) continue;
    if (!AUDIO.test(name)) { bad.push(name); continue; }
    if (method !== 0 && method !== 8) fail(400, 'A sound in the ZIP is packed in a way Crate-Digger can\'t open: ' + name);
    sounds++;
    for (const w of name.replace(AUDIO, '').toLowerCase().split(/[^a-z0-9]+/)) if (w.length > 1 && !/^\d+$/.test(w)) words.add(w);
  }
  if (bad.length) fail(400, 'Packs can only hold WAV, AIFF or FLAC sounds. Take out: ' + bad.slice(0, 5).join(', ') + (bad.length > 5 ? ' and ' + (bad.length - 5) + ' more' : ''));
  if (!sounds) fail(400, 'There are no sounds in that ZIP.');
  return { size: head.size, files: sounds, words: [...words].slice(0, 400).join(' ') };
}

// ---------- Owner ----------

async function adminPacks(env, status) {
  const q = status === 'all'
    ? env.DB.prepare('SELECT p.*, u.name AS by FROM packs p JOIN uploaders u ON u.code = p.uploader WHERE p.status NOT IN (\'uploading\', \'removed\') ORDER BY p.created_at DESC')
    : env.DB.prepare('SELECT p.*, u.name AS by FROM packs p JOIN uploaders u ON u.code = p.uploader WHERE p.status = ? ORDER BY p.created_at').bind(status);
  const { results } = await q.all();
  return json({ packs: results.map((p) => Object.assign(publicPack(p), { status: p.status, note: p.note })) });
}

async function adminPack(request, env, id) {
  const b = await readJson(request);
  const p = await env.DB.prepare('SELECT * FROM packs WHERE id = ?').bind(id).first();
  if (!p || p.status === 'uploading' || p.status === 'removed') fail(404, 'No such pack.');
  const note = clean(b.note, 500);
  if (b.action === 'approve') {
    await env.DB.prepare('UPDATE packs SET status = \'live\', note = \'\', live_at = COALESCE(live_at, ?) WHERE id = ?').bind(now(), id).run();
  } else if (b.action === 'reject') {
    await env.DB.prepare('UPDATE packs SET status = \'rejected\', note = ? WHERE id = ?').bind(note, id).run();
  } else if (b.action === 'pause') {
    await env.DB.prepare('UPDATE packs SET status = \'paused\', note = ? WHERE id = ?').bind(note, id).run();
  } else if (b.action === 'delete') {
    await dropUpload(env, id, null);
  } else fail(400, 'Unknown action.');
  return json({ ok: true });
}

async function newInvite(request, env) {
  const b = await readJson(request);
  const name = clean(b.name, 40);
  if (!name) fail(400, 'Type the uploader\'s name, as it should show on their packs.');
  // Easy to read out loud: no 0/O or 1/I.
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(10));
  const code = [...r].map((x) => abc[x % abc.length]).join('').replace(/^(.{5})/, '$1-');
  await env.DB.prepare('INSERT INTO uploaders (code, name, created_at) VALUES (?, ?, ?)').bind(code, name, now()).run();
  return json({ code, name });
}

async function setInvite(request, env, code) {
  const b = await readJson(request);
  await env.DB.prepare('UPDATE uploaders SET active = ? WHERE code = ?').bind(b.active ? 1 : 0, code).run();
  return json({ ok: true });
}

// ---------- Email ----------

// Sends the owner an email through Resend. Without a Resend key (testing on your own
// computer) it's written to the log instead.
async function email(env, subject, text) {
  if (!env.RESEND_API_KEY || !env.ADMIN_EMAIL) {
    console.log('[email, not sent: no RESEND_API_KEY / ADMIN_EMAIL]\nSubject: ' + subject + '\n\n' + text);
    return;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.FROM_EMAIL || 'Crate-Digger <onboarding@resend.dev>', to: [env.ADMIN_EMAIL], subject, text })
    });
    if (!res.ok) console.error('Resend said ' + res.status + ': ' + (await res.text()).slice(0, 300));
  } catch (e) {
    console.error('Email failed: ' + e);
  }
}

// ---------- Small helpers ----------

const zipKey = (id) => 'packs/' + id + '.zip';
const coverKey = (id) => 'covers/' + id;
const now = () => new Date().toISOString();

function newId() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint8Array(10))].map((x) => abc[x % abc.length]).join('');
}

function clean(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);
}

async function readJson(request) {
  if (Number(request.headers.get('Content-Length') || 0) > 20000) fail(413, 'Too much text.');
  try { return (await request.json()) || {}; } catch (e) { return {}; }
}
