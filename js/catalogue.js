// The catalogue: free libraries, searched and read from without a server of Folio's own.
//
//   lists of its own (js/catalogue-worker.js: nothing leaves the device)   Hindawi, Project Gutenberg, Standard Ebooks,
//                                                                          Perseus and First1KGreek, The Greek Library,
//                                                                          Eulogikon, Idealism Edition
//   asked while you type                                                   the Internet Archive's scans, Wikisource
//
// A page may only read from sites that allow it (CORS). gutenberg.org doesn't: its books come from the Internet Archive's
// copies, or from GitHub's (GITenberg); the Archive's own files by its address for that, archive.org/cors.

import { zip } from './zip.js';
import { wikiBook, wikiSearch } from './wikisource.js';

export const LIBRARIES = [
  { key: 'hindawi', name: 'Hindawi (هنداوي)' },
  { key: 'archive', name: 'Internet Archive', live: true },
  { key: 'gutenberg', name: 'Project Gutenberg' },
  { key: 'standard', name: 'Standard Ebooks' },
  { key: 'wikisource', name: 'Wikisource', live: true },
  { key: 'idealism', name: 'Idealism Edition' },
  { key: 'perseus', name: 'Perseus' },
  { key: 'greeklibrary', name: 'The Greek Library' },
  { key: 'eulogikon', name: 'Eulogikon' },
];

// ------------------------------------------------------------------ searching
let worker = null;
let turn = 0;
const waiting = new Map();
/** In the lists that came with the app: { total, lost, langs: [[code, n]], rows } */
export function search(q) {
  if (!worker) {
    worker = new Worker(new URL('./catalogue-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const done = waiting.get(data.id);
      waiting.delete(data.id);
      if (done) done(data);
    };
  }
  const id = ++turn;
  return new Promise((done) => {
    waiting.set(id, done);
    // (between two that fit as well: what you read)
    worker.postMessage({ id, mine: (navigator.languages || []).map((l) => l.slice(0, 2)), ...q });
  });
}
/** The lists take room: gone when the catalogue is shut for good. */
export function forget() {
  if (worker) worker.terminate();
  worker = null;
  waiting.clear();
}

const CODES = { en: 'eng English', de: 'ger deu German', fr: 'fre fra French', it: 'ita Italian', es: 'spa Spanish', la: 'lat Latin', grc: 'grc "Ancient Greek"', el: 'gre ell Greek', nl: 'dut nld Dutch', pt: 'por Portuguese', he: 'heb Hebrew', ar: 'ara Arabic', fa: 'per fas Persian', ru: 'rus Russian', zh: 'chi zho Chinese', ja: 'jpn Japanese', pl: 'pol Polish', sv: 'swe Swedish', da: 'dan Danish', no: 'nor Norwegian', fi: 'fin Finnish', hu: 'hun Hungarian', cs: 'cze ces Czech', tr: 'tur Turkish', yi: 'yid Yiddish', ur: 'urd Urdu', sa: 'san Sanskrit' };
const codeOf = (x) => {
  const l = String(Array.isArray(x) ? x[0] || '' : x || '').toLowerCase();
  return (Object.entries(CODES).find(([c, all]) => c === l || all.toLowerCase().replace(/"/g, '').split(' ').includes(l)) || [''])[0];
};
const first = (x) => (Array.isArray(x) ? x[0] : x) || '';

/** Scans of old books in the Internet Archive, those that may be read without borrowing them. */
export async function searchArchive({ words, lang, from = 0, many = 25, signal }) {
  const all = words.normalize('NFC').split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  if (!all.length) return { total: 0, rows: [] };
  const q = `${all.map((w) => `(title:(${w}) OR creator:(${w}))`).join(' AND ')} AND mediatype:texts AND format:(PDF) AND NOT collection:(inlibrary OR printdisabled OR gutenberg OR lendinglibrary) AND NOT access-restricted-item:true${lang && CODES[lang] ? ` AND language:(${CODES[lang].split(/ (?=(?:[^"]*"[^"]*")*[^"]*$)/).join(' OR ')})` : ''}`;
  const u = new URL('https://archive.org/advancedsearch.php');
  u.search = new URLSearchParams([['q', q], ...['identifier', 'title', 'creator', 'year', 'language', 'volume', 'imagecount'].map((f) => ['fl[]', f]), ['rows', many], ['page', Math.floor(from / many) + 1], ['output', 'json']]);
  const { response } = await json(u, signal);
  return {
    total: response.numFound,
    rows: response.docs.map((d) => ({ lib: 'archive', title: first(d.title), author: first(d.creator).replace(/,\s*(?:\d{4}\??\s*-.*|(?:active|ca\.?|approximately|b\.|d\.)\s.*)$/, '').replace(/^([^,]+), ([^,]+)$/, '$2 $1'), lang: codeOf(d.language), key: d.identifier, more: '', year: first(d.year), volume: first(d.volume), pages: first(d.imagecount) })),
  };
}
export const searchWiki = wikiSearch;

// ------------------------------------------------------------------ fetching
async function json(url, signal) {
  const r = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status });
  return r.json();
}
/**
 * A file, piece by piece: → Blob (or null when a sink took the pieces as they came).
 *   step(share, bytes, total)   how much of it is here
 *   sink                        { at, write(chunk), reset() } — the pieces go there instead of into memory, and a
 *                               transfer that stopped part way asks for the rest of it (Range) and goes on
 * The Archive's own CORS route cannot do the second: it sends the whole file every time, whatever is asked of it.
 */
async function take(url, { step = () => {}, size = 0, signal, type = '', sink = null } = {}) {
  const from = sink ? sink.at || 0 : 0;
  let r = await fetch(url, { ...(from ? { headers: { Range: `bytes=${from}-` } } : {}), signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status });
  // (it began again from its start, though the rest was asked for: what was kept is no use now)
  if (from && r.status !== 206) {
    await sink.reset();
  }
  const kept = r.status === 206 ? from : 0;
  const span = (() => {
    const m = /\/(\d+)\s*$/.exec(r.headers.get('content-range') || '');
    if (m) return +m[1];
    if (size) return size;
    if (r.headers.get('content-encoding')) return 0;
    const n = +r.headers.get('content-length');
    return Number.isFinite(n) && n > 0 ? n + kept : 0;
  })();
  if (!r.body || !r.body.getReader) {
    const all = new Uint8Array(await r.arrayBuffer());
    if (sink) {
      await sink.write(all);
      return null;
    }
    return new Blob([all], { type });
  }
  const reader = r.body.getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (sink) await sink.write(value);
    else parts.push(value);
    n += value.length;
    step(span ? Math.min(0.99, (kept + n) / span) : 1 - 1 / (1 + n / 4e5), kept + n, span);
  }
  return sink ? null : new Blob(parts, { type });
}
/** The file itself, from the pieces in memory or from those a sink kept. */
const fileOf = (o, blobs, name, type = '') => (o.wrap ? o.wrap(name, type) : new File(blobs, name, type ? { type } : undefined));
const pause = (ms) => new Promise((x) => setTimeout(x, ms));
/** The first of these files that is there: on GitHub, or (it is busy now and then) from its mirror. at: 'owner/repo@branch' */
async function github(at, files, opts) {
  const [repo, branch] = at.split('@');
  let last;
  for (const f of files) {
    for (const [u, wait] of [[`https://raw.githubusercontent.com/${repo}/${branch}/${f}`, 0], [`https://cdn.jsdelivr.net/gh/${repo}@${branch}/${f}`, 0], [`https://raw.githubusercontent.com/${repo}/${branch}/${f}`, 1500]]) {
      if (wait) await pause(wait);
      try {
        return await take(u, { ...opts, sink: null }); // (each try begins at its own start)
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        last = e;
        if (e.status === 404) break; // (it isn't there: the next name)
      }
    }
  }
  throw last;
}
const enc = encodeURIComponent;
const path = (p) => p.split('/').map(enc).join('/');
const nameFor = (row, ext) => `${(row.title || row.key).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'book'}${ext}`;
const filesOf = async (id, signal) => ((await json(`https://archive.org/metadata/${enc(id)}/files`, signal)).result || []).filter((f) => f.name && f.private !== 'true');
const cors = (id, name) => `https://archive.org/cors/${enc(id)}/${path(name)}`;

/**
 * What an Archive item offers, the two ways of reading it: its own pages as a PDF, or the text the Archive has
 * already read off them, as an EPUB. A scan's PDF can be a hundred megabytes and its CORS route is slow; the EPUB
 * of the same book is often a tenth of that, and it is the one Folio can set in any type (a PDF's own printing
 * cannot be changed). The smaller PDF wins when an item has several: the Archive's own text PDF over a scan of the
 * same pages, and the black-and-white one over the colour one.
 */
export function archiveChoices(files = []) {
  const pdfs = files.filter((f) => f.name && f.private !== 'true' && /\.pdf$/i.test(f.name) && !/_encrypted/i.test(f.name));
  const of = (formats) => formats.map((x) => pdfs.find((f) => f.format === x)).find(Boolean);
  const text = of(['Text PDF', 'Additional Text PDF']);
  const image = of(['Image Container PDF', 'Grayscale PDF']) || [...pdfs].sort((a, b) => b.size - a.size)[0];
  const bw = pdfs.find((f) => /_bw\.pdf$/i.test(f.name));
  const pdf = text || (bw && image && +bw.size < +image.size ? bw : image || bw);
  const epub = files.find((f) => f.name && f.private !== 'true' && /\.epub$/i.test(f.name) && +f.size > 1000 && +f.size < 60e6);
  const out = {};
  if (pdf) out.pdf = { name: pdf.name, size: +pdf.size || 0, format: pdf.format || 'PDF' };
  if (epub) out.epub = { name: epub.name, size: +epub.size || 0 };
  return out;
}

/** What an item has, asked for when a row is looked at (kept: the catalogue is looked through again and again). */
const offered = new Map();
export async function formatsOf(row, signal) {
  if (row.lib !== 'archive') return null;
  if (offered.has(row.key)) return offered.get(row.key);
  try {
    // (that endpoint answers { result: [files] }; the whole metadata answers { files: [files] })
    const got = await json(`https://archive.org/metadata/${enc(row.key)}/files`, signal);
    const out = archiveChoices(got.result || got.files || []);
    if (out.pdf || out.epub) offered.set(row.key, out);
    return out;
  } catch {
    return null;
  }
}

const FETCH = {
  async gutenberg(row, o) {
    const [n, ...rest] = row.key.split(' ');
    const repo = rest.find((x) => x[0] === '/');
    const item = rest.find((x) => x[0] !== '/');
    const there = async () => new File([await github(`GITenberg/${enc(`${repo.slice(1)}_${n}`)}@master`, [`${n}-0.txt`, `${n}-8.txt`, `${n}.txt`], { ...o, type: 'text/plain' })], nameFor(row, '.txt'));
    if (!item) return there();
    const id = item[0] === '=' ? item.slice(1) : `${item}${n.padStart(5, '0')}gut`;
    const all = await filesOf(id, o.signal);
    const named = (l) => l.map((x) => all.find((f) => f.name === x)).find(Boolean);
    let best = named([`pg${n}-images.epub`, `pg${n}.epub`, `${n}-0.txt`, `pg${n}.txt.utf8`, `${n}-8.txt`, `${n}.txt`]);
    if (!best && repo) {
      try {
        return await there();
      } catch (e) {
        if (e.name === 'AbortError') throw e;
      }
    }
    best ||= all.filter((f) => /\.txt$/i.test(f.name) && !/^7/.test(f.name)).sort((a, b) => b.size - a.size)[0];
    if (!best) throw Object.assign(new Error('404'), { status: 404 });
    const b = await take(cors(id, best.name), { ...o, size: +best.size });
    return fileOf(o, b ? [b] : [], nameFor(row, /\.epub$/.test(best.name) ? '.epub' : '.txt'));
  },
  async archive(row, o) {
    const { files = [], metadata = {} } = await json(`https://archive.org/metadata/${enc(row.key)}`, o.signal);
    // (which way it is read: the Archive says it, or its language does)
    row.rtl = metadata['page-progression'] ? metadata['page-progression'] === 'rl' : /^(?:he|ar|fa|ur|yi)$/.test(row.lang);
    const choices = archiveChoices(files);
    const want = choices[row.format] ? row.format : choices.epub ? 'epub' : 'pdf';
    const pick = choices[want];
    if (!pick) throw Object.assign(new Error('404'), { status: 404 });
    row.format = want;
    const b = await take(cors(row.key, pick.name), { ...o, size: pick.size, type: want === 'epub' ? 'application/epub+zip' : 'application/pdf' });
    return fileOf(o, b ? [b] : [], nameFor(row, want === 'epub' ? '.epub' : '.pdf'), want === 'epub' ? 'application/epub+zip' : 'application/pdf');
  },
  /** Hindawi's own free PDFs (downloads.hindawi.org answers with access-control-allow-origin: *, so a page may fetch them). */
  async hindawi(row, o) {
    row.rtl = true;
    const b = await take(`https://downloads.hindawi.org/books/${enc(row.key)}.pdf`, { ...o, type: 'application/pdf' });
    return fileOf(o, b ? [b] : [], nameFor(row, '.pdf'), 'application/pdf');
  },
  async perseus(row, o) {
    const repo = { g: 'PerseusDL/canonical-greekLit', l: 'PerseusDL/canonical-latinLit', f: 'OpenGreekAndLatin/First1KGreek' }[row.key[0]];
    return new File([await github(`${repo}@master`, [`data/${path(row.key.slice(1))}.xml`], { ...o, type: 'text/xml' })], nameFor(row, '.xml'));
  },
  async greeklibrary(row, o) {
    const b = await take(`https://gitlab.lisn.upsaclay.fr/api/v4/projects/1918/packages/generic/corpus/1/works/${path(row.key)}.json.gz`, o);
    return fileOf(o, b ? [b] : [], nameFor(row, '.json.gz'));
  },
  async eulogikon(row, o) {
    return new File([await github('eulogikon/ancient-greek-texts@main', [`grc/${enc(row.key)}.grc.txt`], { ...o, type: 'text/plain' })], nameFor(row, '.txt'));
  },
  /** Hegel, Goethe and others, a volume at a time: “hegel dtabf/GW09”. */
  async idealism(row, o) {
    const [who, file] = row.key.split(' ');
    return new File([await take(`https://${who}.idealismedition.com/assets/${path(file)}.xml`, { ...o, type: 'text/xml' })], nameFor(row, '.xml'));
  },
  /** Its books lie on GitHub as what an EPUB is made of: packed here. */
  async standard(row, { step, signal }) {
    const [name, branch = 'master'] = row.key.split('@');
    let list;
    try {
      list = (await json(`https://api.github.com/repos/standardebooks/${enc(name)}/git/trees/${enc(branch)}?recursive=1`, signal)).tree.filter((f) => f.type === 'blob').map((f) => f.path);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      // (GitHub answers so many questions an hour; its mirror tells the same)
      list = (await json(`https://data.jsdelivr.com/v1/packages/gh/standardebooks/${enc(name)}@${enc(branch)}?structure=flat`, signal)).files.map((f) => f.name.slice(1));
    }
    list = list.filter((p) => p.startsWith('src/') && !/\/(?:\.|onix\.xml)/.test(p) && p !== 'src/mimetype');
    const out = [{ name: 'mimetype', blob: new Blob(['application/epub+zip']) }];
    let k = 0;
    const lane = async () => {
      while (k < list.length) {
        const p = list[k++];
        out.push({ name: p.slice(4), blob: await github(`standardebooks/${enc(name)}@${enc(branch)}`, [path(p)], { signal }) });
        step(out.length / (list.length + 2));
      }
    };
    await Promise.all(Array.from({ length: 6 }, lane));
    return new File([await zip(out)], nameFor(row, '.epub'));
  },
  async wikisource(row, o) {
    return new File([await wikiBook(row, o)], nameFor(row, '.epub'));
  },
};

/** What a row stands for → a File, as if you had chosen it yourself. */
export const fetchRow = (row, { step = () => {}, signal } = {}) => FETCH[row.lib](row, { step, signal });
/** How a book on the shelf says where it came from. */
export const sourceOf = (row) => `${row.lib}:${row.key}`;
