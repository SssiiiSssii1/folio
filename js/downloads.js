// Downloads: the queue behind the catalogue.
//
// A book tapped in the catalogue is asked for here, not in the panel that showed it: it comes down while she reads
// another book or with the catalogue shut, the list of what is coming (and of what has come) is still there after
// the app is opened again, and she is told when each one lands. The bytes are written into the store as they
// arrive, so a transfer that stopped part way — the phone put the app aside, the train went into a tunnel — goes on
// from where it stopped, on every source that answers with byte ranges. The Internet Archive's own CORS route does
// not: it sends the whole file every time, so an interrupted Archive book begins again.
//
// What no browser does: keep a transfer running after the app is closed. A service worker is stopped a few seconds
// after the last page goes, and the Background Fetch API is Chromium's alone (not Safari, so not an iPhone). So the
// queue runs with the app open, is paused when the phone puts the app aside, and picks up when it comes back — or at
// the next launch, from the bytes it kept.

import * as store from './store.js';

const LANES = 1; // one at a time: the book she asked for first lands soonest
const TRIES = 3; // a transfer that stops is begun again, from where it stopped
const STALL_MS = 30000; // no byte for this long and it is begun again
const KEEP_DONE = 6; // how many finished ones stay in the list

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class Downloads {
  constructor(app) {
    this.app = app;
    this.jobs = new Map(); // key → job
    this.subs = new Set();
    this.running = 0;
    this.ready = this.load();
  }

  // ------------------------------------------------------------------ what is in the queue
  async load() {
    let rows = [];
    try {
      rows = await store.listDownloads();
    } catch {
      return;
    }
    for (const rec of rows) {
      // (a transfer that was under way when the app went away goes on from its bytes; an import that was
      // interrupted is done again from the file, which is here already)
      if (rec.state === 'fetching' || rec.state === 'importing') rec.state = 'queued';
      this.jobs.set(rec.key, { ...rec, abort: null, tries: 0, speed: 0, last: 0 });
    }
    this.prune();
    this.emit();
    this.pump();
  }

  /** The newest finished ones, and everything unfinished. */
  prune() {
    const done = [...this.jobs.values()].filter((j) => j.state === 'done').sort((a, b) => (b.ended || 0) - (a.ended || 0));
    for (const j of done.slice(KEEP_DONE)) this.jobs.delete(j.key);
  }

  get(key) {
    return this.jobs.get(key) || null;
  }

  /** Everything, what is coming first, then what has come. */
  list() {
    const rank = { fetching: 0, importing: 1, queued: 2, failed: 3, done: 4 };
    return [...this.jobs.values()].sort((a, b) => (rank[a.state] ?? 5) - (rank[b.state] ?? 5) || (b.at || 0) - (a.at || 0));
  }

  get busy() {
    return this.list().filter((j) => j.state !== 'done' && j.state !== 'failed').length;
  }

  subscribe(fn) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  emit() {
    for (const fn of this.subs) {
      try {
        fn(this);
      } catch (e) {
        console.error(e);
      }
    }
  }

  save(job) {
    const { abort, speed, last, ...rec } = job;
    return store.putDownload(rec).catch(() => {});
  }

  // ------------------------------------------------------------------ asking for one
  /** A book from the catalogue, wanted now. format: 'pdf' | 'epub' (the one she chose for this book). */
  start(row, { format = null } = {}) {
    const key = `${row.lib}:${row.key}`;
    const had = this.jobs.get(key);
    if (had && (had.state === 'fetching' || had.state === 'queued' || had.state === 'importing')) return had;
    const job = {
      key,
      lib: row.lib,
      row: { lib: row.lib, key: row.key, title: row.title || '', author: row.author || '', lang: row.lang || '', more: row.more || '', year: row.year || '', pages: row.pages || 0 },
      title: row.title || row.key,
      format: format || (had && had.format) || null,
      state: 'queued',
      got: 0,
      total: 0,
      at: Date.now(),
      ended: 0,
      error: '',
      bookId: '',
      abort: null,
      tries: 0,
      speed: 0,
      last: 0,
    };
    this.jobs.set(key, job);
    this.save(job);
    this.emit();
    this.pump();
    return job;
  }

  /** Stop one, and forget it (its bytes go too). */
  stop(key) {
    const job = this.jobs.get(key);
    if (!job) return;
    if (job.abort) job.abort.abort();
    this.jobs.delete(key);
    store.deleteDownload(key).catch(() => {});
    this.emit();
    this.pump();
  }

  /** Try again what failed. */
  retry(key) {
    const job = this.jobs.get(key);
    if (!job) return;
    job.state = 'queued';
    job.error = '';
    job.tries = 0;
    this.save(job);
    this.emit();
    this.pump();
  }

  pump() {
    if (this.running >= LANES) return;
    const next = this.list().find((j) => j.state === 'queued');
    if (!next) return;
    this.running++;
    this.run(next)
      .catch((e) => console.error('download', e))
      .finally(() => {
        this.running--;
        this.pump();
      });
  }

  // ------------------------------------------------------------------ the transfer itself
  async run(job) {
    if (job.state === 'fetching' || job.state === 'importing') return;
    const ctl = (job.abort = new AbortController());
    job.state = 'fetching';
    job.last = Date.now();
    job.tries = (job.tries || 0) + 1;
    const kept = await store.partsOf(job.key).catch(() => ({ bytes: 0, blobs: [] }));
    if (kept.bytes) job.got = Math.max(job.got, kept.bytes);
    this.save(job);
    this.emit();
    let stall = 0;
    const touch = () => {
      job.last = Date.now();
      clearTimeout(stall);
      stall = setTimeout(() => ctl.abort(new Error('stalled')), STALL_MS);
    };
    touch();
    const sink = this.sink(job, kept.bytes, touch);
    try {
      const meta = await this.app.fetchBook(job.row, {
        signal: ctl.signal,
        sink,
        wrap: sink.wrap,
        step: (p, n, total) => {
          if (n != null) job.got = Math.max(job.got, n);
          if (total) job.total = total;
          const dt = (Date.now() - job.at) / 1000;
          job.speed = job.got && dt > 0.4 ? job.got / dt : 0;
          if (p >= 0.8 && job.state === 'fetching') {
            job.state = 'importing';
            this.save(job);
          }
          touch();
          this.emit();
        },
      });
      clearTimeout(stall);
      if (!meta) throw new Error('nothing came of it');
      job.state = 'done';
      job.ended = Date.now();
      job.bookId = meta.id;
      job.title = meta.title || job.title;
      if (!job.total) job.total = job.got;
      await store.deleteDownload(job.key).catch(() => {});
      this.save(job);
      this.emit();
      this.landed(job, meta);
    } catch (e) {
      clearTimeout(stall);
      const stopped = ctl.signal.aborted && !(ctl.signal.reason && /stalled/.test(String(ctl.signal.reason)));
      if (stopped) return; // (she stopped it)
      const bytes = await store.partsOf(job.key).catch(() => ({ bytes: 0 }));
      job.got = Math.max(job.got, bytes.bytes || 0);
      if ((job.tries || 0) < TRIES) {
        job.state = 'queued';
        job.error = '';
        this.save(job);
        this.emit();
        await wait(1200 * job.tries);
        return;
      }
      job.state = 'failed';
      job.error = e && e.status === 404 ? 'not there' : e && /stalled/.test(String(e)) ? 'the connection stopped' : (e && e.message) || 'failed';
      this.save(job);
      this.emit();
      const said = String(job.title || '');
      this.app.ui && this.app.ui.toast(`${said.length > 40 ? said.slice(0, 38).trimEnd() + '…' : said}: ${job.error}`, 5000);
    } finally {
      job.abort = null;
      this.save(job);
      this.emit();
    }
  }

  /** Where the bytes go as they arrive: into the store, a piece at a time, so that what is here survives. */
  sink(job, at, touch) {
    let off = at;
    const self = {
      at,
      async write(chunk) {
        await store.putPart(job.key, off, new Blob([chunk]));
        off += chunk.length;
        touch();
      },
      async reset() {
        await store.dropParts(job.key);
        off = 0;
        self.at = 0;
        job.got = 0;
      },
      /** The file, from the pieces that were kept. */
      async wrap(name, type) {
        const { blobs } = await store.partsOf(job.key);
        return new File(blobs, name, type ? { type } : undefined);
      },
    };
    return self;
  }

  /** It is on the shelf. */
  landed(job, meta) {
    const ui = this.app.ui;
    if (!ui) return;
    const title = String(meta.title || job.title || '');
    ui.toast(`${title.length > 54 ? title.slice(0, 52).trimEnd() + '…' : title} is on the shelf`, 4200);
  }

  // ------------------------------------------------------------------ after a reload
  /** The app has just begun: what was under way is begun again (from its bytes, where the host allows it). */
  resume() {
    this.ready.then(() => this.pump());
  }
}

/** The pick she made for a book's format is hers to keep: remembered by what the book is. */
const PICKS = 'folio.formats';
export function pickOf(source) {
  try {
    return JSON.parse(localStorage.getItem(PICKS) || '{}')[source] || null;
  } catch {
    return null;
  }
}
export function setPick(source, format) {
  try {
    const all = JSON.parse(localStorage.getItem(PICKS) || '{}');
    all[source] = format;
    localStorage.setItem(PICKS, JSON.stringify(all));
  } catch {}
}
