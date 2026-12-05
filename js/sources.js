// Where Crate-Digger looks for sounds.
// Each source turns a search into a list of "finds" that all have the same shape:
// { id, source, title, creator, year, duration, license, pageUrl, tracks, trackIndex, resolved }

const STOPWORDS = new Set(('a an and the of with for in on to some sound sounds sample samples ' +
  'loop loops style type kind like that this from by').split(' '));

// Turn "dusty 1970s jazz piano chords" into words + a year range.
function parseQuery(text) {
  let yearFrom = null, yearTo = null;
  let rest = text.toLowerCase();
  const decade = rest.match(/\b(19|20)(\d)0'?s\b/) || rest.match(/\b'?(\d)0'?s\b/);
  if (decade) {
    const start = decade.length === 3 ? Number(decade[1] + decade[2] + '0') : Number('19' + decade[1] + '0');
    yearFrom = start; yearTo = start + 9;
    rest = rest.replace(decade[0], ' ');
  } else {
    const year = rest.match(/\b(19|20)\d\d\b/);
    if (year) { yearFrom = yearTo = Number(year[0]); rest = rest.replace(year[0], ' '); }
  }
  const words = rest.replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w && !STOPWORDS.has(w));
  const core = words.filter((w) => !VIBE_WORDS.has(w));
  return { words, core: core.length ? core : words, yearFrom, yearTo };
}

// Words that describe a feel rather than what the record is. Archives rarely tag
// things "dusty", so if a search comes back thin we try again without these.
const VIBE_WORDS = new Set(('dusty warm dark lofi lo-fi vintage old crispy crunchy mellow smooth gritty chill ' +
  'eerie dreamy soulful funky raw clean grimy moody sad happy spooky lush airy heavy chords chord stab stabs ' +
  'break breaks melody melodies riff riffs vibe vibes texture textures one-shot one-shots').split(' '));

// Try the full search first; if it finds too little, loosen it step by step.
async function withFallback(q, minResults, run) {
  const attempts = [[q.words, 'AND'], [q.core, 'AND'], [q.core, 'OR']];
  let all = [], seen = new Set(), lastKey = '';
  for (const [words, joiner] of attempts) {
    const key = words.join(' ') + joiner;
    // Spoken word searches are usually names ("martin luther king"), where any-word
    // matches bring up the wrong people, so those never loosen to any-word.
    if (key === lastKey || (joiner === 'OR' && (words.length < 2 || q.speech))) continue;
    lastKey = key;
    for (const r of await run(words, joiner)) if (!seen.has(r.id)) { seen.add(r.id); all.push(r); }
    if (all.length >= minResults) break;
  }
  return all;
}

// Sort a license into one of four plain-language groups.
function classifyLicense(text) {
  const t = (text || '').toLowerCase();
  if (!t) return { tier: 'unclear', label: 'UNCLEAR', note: 'No license listed. Preview only.' };
  if (t.includes('publicdomain') || t.includes('public domain') || t.includes('cc0') || t === 'pd' || t.startsWith('pd-') || t === 'pdm')
    return { tier: 'clear', label: 'CLEAR', note: 'Public domain or CC0. Free to use.' };
  if (/(^|[^a-z])(nc|nd)([^a-z]|$)|non-?commercial|noderivs|sampling\+/.test(t))
    return { tier: 'limited', label: 'NON-COMMERCIAL', note: 'Fine for practice. Not for beats you sell or release.' };
  if (t.includes('by') || t.includes('creativecommons'))
    return { tier: 'credit', label: 'CREDIT', note: 'Free to use if you credit the creator.' };
  return { tier: 'unclear', label: 'UNCLEAR', note: 'License unclear: ' + text + '. Preview only.' };
}

async function getJSON(url, tries = 2) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 600)); }
  }
  throw lastErr;
}

// ---------- Spoken word mode ----------
// With "Spoken word & speeches" ticked, each source looks only for talking: speeches,
// interviews, sermons, lectures, poetry, old radio. (q.speech is set by the search.)
//
// Internet Archive: things tagged as spoken, or in its old-time radio and poetry
// collections. Its station-recording, podcast and audiobook collections are left out:
// they're mostly hour-long broadcasts or book readings, which bury the speeches.
const IA_SPEECH = '-collection:radioprograms AND -collection:podcasts AND -collection:librivoxaudio AND ' +
  '(subject:(speech OR speeches OR "spoken word" OR lecture OR interview OR sermon OR oration OR address OR ' +
  '"old time radio" OR poetry OR "oral history") OR collection:(oldtimeradio OR audio_bookspoetry))';
// Wikimedia Commons: its "Audio files of speeches" category first, then your words
// together with each of these (one small search each, run side by side; Commons drops
// your words if they're combined with an "OR" list). Readings of Wikipedia articles and
// one-word pronunciation clips (En-us-hello.ogg, LL-...) are left out.
const WM_SPEECH_CAT = 'deepcat:"Audio files of speeches"';
const WM_SPEECH_KINDS = ['speech', 'address', 'interview', 'sermon', 'lecture', 'poem'];
const WM_SPEECH_SKIP = ' -incategory:"Spoken Wikipedia" -intitle:LL-';
const isPronunciation = (title) => /^File:(LL-|[A-Z][a-z]{1,2}(-[a-z]{2,3})?-)/.test(title);

// ---------- Internet Archive ----------
const InternetArchive = {
  id: 'ia', name: 'Internet Archive', needsKey: false,
  async search(q, limit = 20) {
    // Match words in the title or subject tags (not long descriptions, which pull in
    // unrelated concert recordings), and skip the live-concert tape collection.
    const run = async (words, joiner) => {
      const w = words.map((x) => x.replace(/[^a-z0-9-]/g, '')).filter(Boolean).join(' ' + joiner + ' ');
      let query = 'mediatype:audio AND -collection:etree';
      if (w) query = `(title:(${w}) OR subject:(${w})) AND ` + query;
      if (q.speech) query += ' AND ' + IA_SPEECH;
      if (q.yearFrom) query += ` AND year:[${q.yearFrom} TO ${q.yearTo}]`;
      const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(query) +
        ['identifier', 'title', 'year', 'licenseurl', 'creator'].map((f) => '&fl[]=' + f).join('') +
        `&rows=${limit}&output=json`;
      return (await getJSON(url)).response.docs.map((d) => Object.assign(d, { id: d.identifier }));
    };
    const docs = await withFallback(q, 8, run);
    return docs.slice(0, limit).map((d) => ({
      id: 'ia:' + d.identifier,
      source: 'ia', sourceName: 'Internet Archive',
      title: String(d.title || d.identifier),
      creator: Array.isArray(d.creator) ? d.creator.join(', ') : (d.creator || ''),
      year: d.year ? String(d.year) : '',
      duration: null,
      license: Object.assign(classifyLicense(d.licenseurl), { url: d.licenseurl || '' }),
      pageUrl: 'https://archive.org/details/' + d.identifier,
      identifier: d.identifier,
      tracks: [], trackIndex: 0, resolved: false
    }));
  },
  // An archive item is often a whole album. Look up its MP3 tracks.
  async resolve(find) {
    const data = await getJSON('https://archive.org/metadata/' + encodeURIComponent(find.identifier) + '/files', 3);
    let files = (data.result || []).filter((f) => /\.mp3$/i.test(f.name));
    if (!files.length) files = (data.result || []).filter((f) => /\.(ogg|flac|wav)$/i.test(f.name));
    // Prefer the original MP3s; skip the low-quality 64kb copies when better ones exist.
    let pick = files.filter((f) => !/_64kb\.mp3$/i.test(f.name));
    if (!pick.length) pick = files;
    find.tracks = pick.map((f) => ({
      name: f.name,
      title: f.title || f.name.replace(/\.(mp3|ogg|flac|wav)$/i, ''),
      duration: f.length ? parseLength(f.length) : null,
      size: f.size ? Number(f.size) : null,
      url: 'https://archive.org/download/' + encodeURIComponent(find.identifier) + '/' + f.name.split('/').map(encodeURIComponent).join('/'),
      mime: /\.mp3$/i.test(f.name) ? 'audio/mpeg' : 'audio/other'
    }));
    find.resolved = true;
    return find;
  }
};

function parseLength(v) {
  if (typeof v === 'number') return v;
  if (String(v).includes(':')) return String(v).split(':').reduce((acc, p) => acc * 60 + Number(p), 0);
  return Number(v) || null;
}

// ---------- Wikimedia Commons ----------
const WikimediaCommons = {
  id: 'wm', name: 'Wikimedia Commons', needsKey: false,
  async search(q, limit = 20) {
    const run = async (words, joiner, extra = '') => {
      const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
        '&generator=search&gsrnamespace=6&gsrlimit=' + limit +
        '&gsrsearch=' + encodeURIComponent('filetype:audio ' + (joiner === 'OR' && words.length > 1 ? '(' + words.join(' OR ') + ')' : words.join(' ')) + extra) +
        '&prop=imageinfo&iiprop=url|size|mime|extmetadata' +
        '&iiextmetadatafilter=LicenseShortName|Artist|DateTimeOriginal|ObjectName';
      const data = await getJSON(url);
      return Object.values((data.query && data.query.pages) || {}).sort((a, b) => a.index - b.index)
        .map((p) => Object.assign(p, { id: p.pageid }));
    };
    let pages;
    if (q.speech) {
      // The speeches category first; if that's thin, add files named as speeches.
      pages = await withFallback(q, 5, (w, j) => run(w, j, ' ' + WM_SPEECH_CAT));
      if (pages.length < 8) {
        const seen = new Set(pages.map((p) => p.id));
        const lists = await Promise.all(WM_SPEECH_KINDS.map((k) =>
          withFallback(q, 3, (w, j) => run(w, j, ' ' + k + WM_SPEECH_SKIP)).catch(() => [])));
        // Take them in turns, so one kind (say, sermons) doesn't crowd out the rest.
        for (let i = 0; i < limit; i++) for (const l of lists) if (l[i] && !seen.has(l[i].id)) { seen.add(l[i].id); pages.push(l[i]); }
      }
      pages = pages.filter((p) => !isPronunciation(p.title));
    } else pages = await withFallback(q, 5, run);
    return pages.slice(0, limit).filter((p) => p.imageinfo && p.imageinfo[0]).map((p) => {
      const info = p.imageinfo[0], meta = info.extmetadata || {};
      const strip = (h) => String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const lic = strip(meta.LicenseShortName && meta.LicenseShortName.value);
      const date = strip(meta.DateTimeOriginal && meta.DateTimeOriginal.value);
      const track = { name: p.title, title: p.title, duration: info.duration || null, size: info.size, url: info.url.split('?')[0], mime: info.mime };
      return {
        id: 'wm:' + p.pageid,
        source: 'wm', sourceName: 'Wikimedia Commons',
        title: p.title.replace(/^File:/, '').replace(/\.(ogg|oga|opus|wav|flac|mp3|webm|mid)$/i, '').replace(/_/g, ' '),
        creator: strip(meta.Artist && meta.Artist.value).slice(0, 80),
        year: (date.match(/\b(1[89]|20)\d\d\b/) || [''])[0],
        duration: info.duration || null,
        license: Object.assign(classifyLicense(lic), { url: info.descriptionurl, text: lic }),
        pageUrl: info.descriptionurl,
        tracks: [track], trackIndex: 0, resolved: true
      };
    }).filter((f) => !/midi/i.test(f.tracks[0].mime || ''));
  },
  async resolve(find) { return find; }
};

// ---------- Freesound (needs a free API key) ----------
const Freesound = {
  id: 'fs', name: 'Freesound', needsKey: true,
  async search(q, limit = 20, key) {
    if (!key) return [];
    // Freesound's own tags include feel words like "dusty", so keep the full search here.
    const url = 'https://freesound.org/apiv2/search/text/?query=' + encodeURIComponent(q.words.join(' ')) +
      (q.speech ? '&filter=' + encodeURIComponent('tag:(speech OR speaking OR spoken OR voice OR talk OR interview OR speeches)') : '') +
      '&page_size=' + limit + '&fields=id,name,username,duration,license,previews,url,created' +
      '&token=' + encodeURIComponent(key);
    const data = await getJSON(url, 1);
    return (data.results || []).map((s) => ({
      id: 'fs:' + s.id,
      source: 'fs', sourceName: 'Freesound',
      title: s.name.replace(/\.(wav|aiff?|mp3|flac|ogg)$/i, ''),
      creator: s.username,
      year: (s.created || '').slice(0, 4),
      duration: s.duration,
      license: Object.assign(classifyLicense(s.license), { url: s.license }),
      pageUrl: s.url,
      tracks: [{ name: s.name, title: s.name, duration: s.duration, size: null, url: s.previews['preview-hq-mp3'], mime: 'audio/mpeg' }],
      trackIndex: 0, resolved: true
    }));
  },
  async resolve(find) { return find; }
};

// ---------- Openverse (no key needed) ----------
// Searches openly licensed audio from Jamendo (full songs by independent artists) and
// Freesound. Jamendo does not let web pages read its files directly, so those go through
// Crate-Digger itself on this Mac (the /proxy address, which only passes Jamendo files).
function viaProxy(url) { return new URL("/proxy?url=" + encodeURIComponent(url), location.href).href; }

const Openverse = {
  id: "ov", name: "Openverse", needsKey: false,
  async search(q, limit = 20, key) {
    // With a Freesound key, Freesound has its own source, so only add Jamendo here.
    // Jamendo is all music, so spoken word searches only look in Freesound.
    if (q.speech && key) return [];
    const from = q.speech ? "freesound" : key ? "jamendo" : "jamendo,freesound";
    const run = async (words, joiner) => {
      if (q.speech) words = words.concat("speech");
      const url = "https://api.openverse.org/v1/audio/?q=" + encodeURIComponent(words.join(joiner === "OR" ? " | " : " ")) +
        "&source=" + from + "&page_size=" + limit + "&mature=false";
      return (await getJSON(url)).results || [];
    };
    const found = await withFallback(q, 8, run);
    return found.filter((r) => r.url).slice(0, limit).map((r) => {
      const jamendo = r.source === "jamendo";
      const where = jamendo ? "Jamendo" : "Freesound";
      const lic = (r.license === "cc0" || r.license === "pdm" ? r.license : "cc " + r.license) + (r.license_version ? " " + r.license_version : "");
      const duration = r.duration ? r.duration / 1000 : null;
      return {
        id: "ov:" + r.id,
        source: "ov", sourceName: where,
        title: String(r.title || "Untitled").replace(/\.(wav|aiff?|mp3|flac|ogg)$/i, ""),
        creator: r.creator || "",
        year: "",
        duration,
        license: Object.assign(classifyLicense(lic), { url: r.license_url || "", text: lic.toUpperCase() }),
        pageUrl: r.foreign_landing_url,
        tracks: [{ name: r.title, title: r.title, duration, size: r.filesize || null, url: jamendo ? viaProxy(r.url) : r.url, mime: "audio/mpeg" }],
        trackIndex: 0, resolved: true
      };
    });
  },
  async resolve(find) { return find; }
};

const SOURCES = [InternetArchive, WikimediaCommons, Openverse, Freesound];
