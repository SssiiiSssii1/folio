// What is being read, and how much of it: the slip of paper that hangs above the shelf, and the ledger page it opens.
//
// The slip is part of the room, not a panel laid over it: a small sheet with the day's reading ruled on it and the
// books she is in the middle of standing on a hairline of a shelf, each with a ribbon where she has got to. It is
// drawn in the app's own paper and ink, in the serif, and it says nothing at all when there is nothing to say.
//
// The ledger page (a panel, like the others) holds the figures of the day, the seven marks of the week, the run of
// days she has read, and the goal she set herself, which is set by tapping a figure on a rule of them.

import { ICON } from './icons.js';
import { $, esc } from './ui-common.js';
import { coverPic } from './ui-pictures.js';
import { status as statusOf } from './arrange.js';
import { goal, setGoal, spoken, streak, week, progressOf, weekday } from './reading.js';
import { readExport, planImport } from './goodreads.js';
import * as store from './store.js';

const LEDGE_BOOKS = 6; // how many books stand on the slip before it says no more

export class ReadingUI {
  initReading() {
    const app = this.app;
    this.clock = app.reading; // (UI.reading is already the mode of the body: this is the clock behind the figures)
    const ledge = document.createElement('section');
    ledge.id = 'ledge';
    ledge.hidden = true;
    ledge.setAttribute('aria-label', 'Your reading');
    ledge.innerHTML = `<button type="button" class="slip" id="ledge-figures"></button><div class="standing" id="ledge-books"></div>`;
    document.body.append(ledge);
    $('ledge-figures').addEventListener('click', () => this.openReading());
    $('ledge-books').addEventListener('click', (e) => {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      if (this.panelMode === 'reading') this.closePanel();
      app.openBookById(b.dataset.id);
    });
    this.ledgeT = 0;
    // (how far the face-out book has been read, printed on its own front board)
    const mark = document.createElement('div');
    mark.id = 'cover-mark';
    mark.hidden = true;
    mark.innerHTML = `<span class="rib"><i></i></span><span class="pc"></span>`;
    document.body.append(mark);
    this.mark = mark;
    // (the reader and the shelf are made after the interface: the slip waits for them)
    setTimeout(() => this.syncLedge(), 800);
  }

  /** Something was read, or a book moved: the slip says so. */
  readingChanged() {
    clearTimeout(this.ledgeT);
    this.ledgeT = setTimeout(() => this.syncLedge(), 400);
  }

  /** The books she is in the middle of, the one she was last in first. */
  get readingNow() {
    return this.app.metas.filter((m) => statusOf(m) === 'reading').sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0));
  }

  async syncLedge() {
    const app = this.app;
    const ledge = $('ledge');
    if (!ledge || !app.reader || !app.shelf) return;
    const books = this.readingNow;
    if (app.reader.isOpen || (!books.length && !this.clock.todayMs)) {
      ledge.hidden = true;
      return;
    }
    const [run, weekNow] = await Promise.all([streak(), week(app.metas)]);
    const todayMs = this.clock.todayMs;
    const mins = Math.floor(todayMs / 60000);
    const want = goal();
    const pct = want ? Math.min(100, Math.round((100 * mins) / want)) : 0;
    const marks = weekNow.days.map((d) => `<i class="${d.read ? 'on' : ''}${d.today ? ' now' : ''}" title="${esc(d.date)}"></i>`).join('');
    $('ledge-figures').innerHTML = `
      <span class="run"><b>${run.days || 0}</b><em>${run.days === 1 ? 'day' : 'days'}</em></span>
      <span class="tally" aria-hidden="true">${marks}</span>
      <span class="today"><b>${mins}</b><em>of ${aimWords(want)}</em></span>
      <span class="rule" aria-hidden="true"><i style="width:${pct}%"></i></span>`;
    $('ledge-figures').setAttribute('aria-label', `${run.days} ${run.days === 1 ? 'day' : 'days'} running, ${mins} of ${aimWords(want)} today. Your reading.`);
    const strip = $('ledge-books');
    const shown = books.slice(0, LEDGE_BOOKS);
    strip.dataset.key = shown.map((m) => `${m.id}:${m.spread}:${m.openedAt}`).join('|');
    ledge.hidden = !shown.length && !todayMs;
    if (strip.dataset.drawn === strip.dataset.key) return;
    strip.dataset.drawn = strip.dataset.key;
    strip.innerHTML = shown
      .map((m) => {
        const p = progressOf(m).percent;
        return `<button type="button" data-id="${esc(m.id)}" aria-label="${esc(m.title)}, ${p} per cent read"><span class="pic"></span><i class="rib" style="--p:${p}%"></i><span class="pc">${p}</span></button>`;
      })
      .join('');
    // the covers themselves, drawn as the shelf draws them
    const pics = strip.querySelectorAll('.pic');
    for (let i = 0; i < shown.length; i++) {
      const c = await coverPic(app, shown[i], shown[i].look, 46).catch(() => null);
      if (c && pics[i] && pics[i].isConnected) pics[i].replaceChildren(c);
    }
  }

  // ------------------------------------------------------------------ how far the book in front has been read
  /**
   * A rule of gold leaf near the foot of the face-out book's own cover, filled to where she has got to, with the
   * figure beside it: drawn on the board itself, where the shelf is, not on a panel laid over the room. Nothing
   * shows on a book she has not begun.
   */
  placeCoverMark() {
    const app = this.app;
    const el = this.mark;
    if (!el) return;
    const e = app.shelf && app.shelf.entries ? app.shelf.entries[app.shelf.selected] : null;
    if (!e || app.reader.isOpen || !app.shelf.coverBox) return void (el.hidden = true);
    const p = progressOf(e.meta);
    if (!p.begun) return void (el.hidden = true);
    const box = app.shelf.coverBox(e);
    if (!box) return void (el.hidden = true);
    const w = box.r - box.l;
    const h = box.b - box.t;
    const inset = Math.max(7, w * 0.075);
    const key = `${Math.round(box.l)},${Math.round(box.t)},${Math.round(w)},${p.percent},${p.done}`;
    if (el.dataset.key === key && !el.hidden) return;
    el.dataset.key = key;
    el.style.transform = `translate(${Math.round(box.l + inset)}px, ${Math.round(box.t + h * 0.885)}px)`;
    el.style.width = `${Math.round(w - 2 * inset)}px`;
    el.style.flexDirection = e.meta.rtl ? 'row-reverse' : 'row'; // (a book read from its other end fills from the right)
    el.querySelector('.rib i').style.width = `${p.percent}%`;
    const said = el.querySelector('.pc');
    said.textContent = p.done ? 'read' : `${p.percent}%`;
    said.setAttribute('aria-label', p.done ? 'Read to the end' : `${p.percent} per cent read`);
    el.hidden = false;
  }

  // ------------------------------------------------------------------ a Goodreads shelf, brought in
  /**
   * Her Goodreads export, read here on the device: no server, no account, nothing leaves the phone. What it says is
   * put on the books she already has — the shelf, the stars, the day she finished it — and the rest is only counted,
   * because a CSV carries no pages and a book cannot be read without them.
   */
  importGoodreads() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv,text/plain';
    input.hidden = true;
    document.body.append(input);
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.remove();
      if (file) this.bringGoodreads(file);
    });
    input.click();
  }

  /** The file itself: read, matched against the shelf, written on the books it finds. */
  async bringGoodreads(file) {
    let rows = [];
    try {
      rows = readExport(await file.text());
    } catch (e) {
      this.toast('That file could not be read', 4000);
      return;
    }
    if (!rows.length) {
      this.toast('No books found in that file', 4000);
      return;
    }
    const { plan, missing } = planImport(rows, this.app.metas);
    let wrote = 0;
    for (const p of plan) {
      if (!p.patch) continue;
      Object.assign(p.meta, p.patch);
      await this.app.updateMeta(p.meta);
      wrote++;
    }
    if (wrote) {
      this.app.metas = await store.listBooks();
      const cur = this.app.currentMeta();
      this.app.arrange(cur && cur.id);
      this.app.invalidate();
    }
    this.readingChanged();
    this.imported = { rows: rows.length, matched: plan.length, wrote, missing: missing.slice(0, 40), more: Math.max(0, missing.length - 40) };
    this.openReading();
    return this.imported;
  }

  // ------------------------------------------------------------------ the page itself
  /**
   * The reading page, made as a page of a manuscript: a sheet of aged paper with a lapis and gold frame, a mihrab
   * arch holding the title, and the seven days of the week as candles on a shelf — lit for a day she read, cold for
   * one she did not. The ornament stays at the edges: the figures are set plainly, in the same ink as the rest of
   * the app, so the page can be read at a glance in bad light.
   */
  async openReading() {
    const app = this.app;
    const [run, weekNow] = await Promise.all([streak(), week(app.metas)]);
    const todayMs = this.clock.todayMs;
    const want = goal();
    const days = weekNow.days;
    const pct = want ? Math.min(100, Math.round((100 * todayMs) / (want * 60000))) : 0;
    const books = this.readingNow;
    const book = books[0] || null;
    const bp = book ? progressOf(book) : null;
    const done = weekNow.finished.length;
    const body = this.openPanel(
      'reading',
      '',
      `<div class="ms">
         <div class="ms-sheet">
           <button type="button" class="ms-x" data-act="close" aria-label="Close">${ICON.close}</button>
           <div class="ms-frame">
             <header class="ms-arch">
               ${ARCH}
               <h1>Your reading</h1>
             </header>
             <section class="ms-run">
               <p class="ms-streak"><b>${run.days}</b><span>day streak<em>best ${run.best}</em></span></p>
             </section>
             <section class="ms-week">
               <div class="ms-candles" role="group" aria-label="The last seven days">${days.map((d, i) => candle(d, i === days.length - 1)).join('')}</div>
               <p class="ms-tally"><b>${weekNow.read}</b> ${weekNow.read === 1 ? 'day' : 'days'} read<span class="ms-dot">·</span><b>${spoken(weekNow.ms)}</b> in all<span class="ms-dot">·</span><b>${done}</b> finished</p>
             </section>
             <section class="ms-today">
               <p class="ms-k">Today</p>
               <p class="ms-big">${spoken(todayMs)}<span class="ms-of">of ${aimWords(want)}</span></p>
               <div class="ms-rule" aria-hidden="true"><i style="width:${pct}%"></i></div>
             </section>
             <section class="ms-aim" role="group" aria-label="A day's reading">
               <p class="ms-k">A day's reading</p>
               <div class="ms-set">
                 <span class="ms-hm"><input id="ms-h" inputmode="numeric" aria-label="Hours a day" value="${Math.floor(want / 60)}" autocomplete="off"><i>h</i><input id="ms-m" inputmode="numeric" aria-label="Minutes a day" value="${want % 60}" autocomplete="off"><i>min</i></span>
               </div>
               <div class="ms-picks" role="group" aria-label="Quick picks">${[10, 15, 20, 30, 45, 60].map((n) => `<button type="button" data-goal="${n}" aria-pressed="${n === want}">${n === 60 ? '1 h' : `${n} m`}</button>`).join('')}</div>
             </section>
             ${
               book
                 ? `<section class="ms-book">
                      <p class="ms-k">In the middle of</p>
                      <p class="ms-book-t">${esc(book.title)}</p>
                      ${book.author ? `<p class="ms-book-a">${esc(book.author)}</p>` : ''}
                      <div class="ms-rule" aria-hidden="true"><i style="width:${bp.percent}%"></i></div>
                      <p class="ms-book-p">${bp.percent} per cent read</p>
                    </section>`
                 : `<section class="ms-book"><p class="ms-k">In the middle of</p><p class="ms-book-a">No book begun and left open.</p></section>`
             }
             <section class="ms-goodreads">
               <button type="button" class="ms-btn" data-act="import">Bring in a Goodreads shelf</button>
               <p class="ms-note">A CSV from Goodreads, read here on the device: the shelves, the stars and the days you finished a book, put on the books you already have.</p>
               ${this.imported ? `<p class="ms-brought">Brought in ${this.imported.rows} ${this.imported.rows === 1 ? 'book' : 'books'}. ${this.imported.matched} on your shelf${this.imported.wrote ? `, ${this.imported.wrote} took the shelf, stars or date` : ''}.${this.imported.missing.length ? ` Not here yet: ${this.imported.missing.map((m) => esc(m.title)).join(' · ')}${this.imported.more ? ' …' : ''}` : ''}</p>` : ''}
             </section>
           </div>
         </div>
       </div>`,
    );
    body.classList.add('ms-body');
    // the aim: any number of hours and minutes, with the six usual ones a tap away
    const aim = () => {
      const h = Math.max(0, Math.min(12, parseInt($('ms-h').value, 10) || 0));
      const m = Math.max(0, Math.min(59, parseInt($('ms-m').value, 10) || 0));
      return h * 60 + m;
    };
    const put = (mins, { keep = false } = {}) => {
      const n = setGoal(Math.max(0, mins));
      if (!keep) {
        $('ms-h').value = Math.floor(n / 60);
        $('ms-m').value = n % 60;
      }
      for (const b of body.querySelectorAll('[data-goal]')) b.setAttribute('aria-pressed', String(+b.dataset.goal === n));
      body.querySelector('.ms-today .ms-of').textContent = `of ${aimWords(n)}`;
      this.syncLedge();
    };
    for (const f of ['ms-h', 'ms-m']) {
      const el = $(f);
      el.addEventListener('change', () => put(aim()));
      el.addEventListener('input', () => put(aim(), { keep: true }));
      el.addEventListener('keydown', (e) => e.stopPropagation());
    }
    body.addEventListener('click', (e) => {
      const step = e.target.closest('[data-step]');
      if (step) return put(goal() + +step.dataset.step);
      const pick = e.target.closest('[data-goal]');
      if (pick) return put(+pick.dataset.goal);
      if (e.target.closest('[data-act="close"]')) return this.closePanel();
      if (e.target.closest('[data-act="import"]')) return this.importGoodreads();
      const open = e.target.closest('[data-id]');
      if (open) {
        this.closePanel();
        app.openBookById(open.dataset.id);
      }
    });
  }
}

/** A day's aim in words: 20 min, 1 h 30 min. */
function aimWords(minutes) {
  const m = Math.max(0, Math.round(minutes || 0));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** The mihrab: a pointed arch on a plinth, an eight-point star at its crown, the title standing inside it. */
const ARCH = `<svg class="ms-arch-svg" viewBox="0 0 200 114" aria-hidden="true" focusable="false">
  <path d="M28 114 V68 C28 44 50 35 66 27 C82 19 93 12 100 3 C107 12 118 19 134 27 C150 35 172 44 172 68 V114" fill="none" stroke="var(--lapis)" stroke-width="2.4"/>
  <path d="M36 114 V70 C36 48 56 40 71 32 C86 24 95 18 100 10 C105 18 114 24 129 32 C144 40 164 48 164 70 V114" fill="none" stroke="var(--gold)" stroke-width="1.1"/>
  <path d="M20 113.4 H180" stroke="var(--gold)" stroke-width="1.4"/>
  <g transform="translate(100 40)" fill="var(--gold)">
    <path d="M0-11.5 3.4-3.4 11.5 0 3.4 3.4 0 11.5-3.4 3.4-11.5 0-3.4-3.4Z"/>
    <path d="M0-11.5 3.4-3.4 11.5 0 3.4 3.4 0 11.5-3.4 3.4-11.5 0-3.4-3.4Z" transform="rotate(45)"/>
    <circle r="2.4" fill="var(--parch)"/>
  </g>
</svg>`;

/** One day of the week as a candle on a brass stand: lit when she read on it, cold when she did not. */
function candle(day, today) {
  const lit = day.read;
  const when = new Date(`${day.date}T12:00:00`);
  const name = when.toLocaleDateString(undefined, { weekday: 'long' });
  const said = `${name}, ${lit ? 'read' : 'not read'}${today ? ', today' : ''}`;
  const k = day.date;
  return `<div class="ms-candle${lit ? ' lit' : ''}${today ? ' today' : ''}" role="img" aria-label="${said}">
    <svg viewBox="0 0 40 68" focusable="false" aria-hidden="true">
      <defs>
        <linearGradient id="wax${k}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e6d4ae"/><stop offset=".42" stop-color="#f8efdb"/><stop offset="1" stop-color="#d6c19a"/></linearGradient>
        <linearGradient id="brass${k}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6f5320"/><stop offset=".4" stop-color="#c8a45c"/><stop offset="1" stop-color="#6a4e1e"/></linearGradient>
        <radialGradient id="glow${k}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".8"/><stop offset=".55" stop-color="#ffb347" stop-opacity=".22"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
        <linearGradient id="flame${k}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#d9501c"/><stop offset=".4" stop-color="#ffab33"/><stop offset="1" stop-color="#ffeaa8"/></linearGradient>
      </defs>
      ${lit ? `<circle class="ms-glow" cx="20" cy="15" r="14" fill="url(#glow${k})"/>` : ''}
      <path d="M14.4 28 H25.6 L26.6 56 H13.4 Z" fill="url(#wax${k})"/>
      <path d="M14.4 28 H17.4 L16.6 56 H13.4 Z" fill="#fff" opacity="${lit ? 0.32 : 0.16}"/>
      <rect x="19.1" y="23.4" width="1.8" height="5" fill="#3b2f1c"/>
      <path d="M9.5 55 H30.5 L27.4 63.6 H12.6 Z" fill="url(#brass${k})"/>
      <ellipse cx="20" cy="55" rx="10.5" ry="2.6" fill="url(#brass${k})"/>
      <ellipse cx="20" cy="55" rx="6.4" ry="1.4" fill="#3a2a10" opacity=".5"/>
      <ellipse cx="20" cy="63.4" rx="7.6" ry="1.6" fill="#6a4e1e" opacity=".55"/>
      ${lit ? `<path class="ms-flame" d="M20 4 C24 10 26.4 13.6 26.4 17.4 a6.4 6.4 0 0 1-12.8 0 C13.6 13.6 16 10 20 4 Z" fill="url(#flame${k})"/><path d="M20 12.4 C21.9 15.6 22.8 17.2 22.8 19 a2.8 2.8 0 0 1-5.6 0 c0-1.8 .9-3.4 2.8-6.6 Z" fill="#fff7dc" opacity=".9"/>` : ''}
    </svg>
    <span class="ms-day">${when.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
  </div>`;
}
