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

/** What the cat says when the run has broken. One place, so the words are easy to change. */
export const CAT_SAYS = {
  big: 'The cat has questions.',
  small: 'why did you stop reading, my darling?',
};

/** The cat itself, in pixels, in colour: a grey tabby with big dark eyes and a question beside it. */
const CAT = [
  '..d..............d..',
  '..dd............dd..',
  '..ddd..........ddd..',
  '..ddddd......ddddd..',
  '..dddddddddddddddd..',
  '..ddmmmmmmmmmmmmdd..',
  '..dmmllllllllllmmd..',
  '..dmllllllllllllmd..',
  '..dmllllllllllllmd..',
  '..dmlkkkllllkkklmd..',
  '..dmlkwkllllkwklmd..',
  '..dmlkkkllllkkklmd..',
  '..dmllllllllllllmd..',
  '..dmllllkppkllllmd..',
  '..dmllllllllllllmd..',
  '..dmlkllklllkllklmd.',
  '..dmlllllllllllllmd.',
  '...ddmmmmmmmmmmmdd..',
];

/* The other half of the pair: the same cat, one paw up. Head rows are shared so
   the two faces are the same face; only the paw is new. */
const CAT_UP = [
  '..d..............d',
  '..dd............dd..dd',
  '..ddd..........ddd.dlld',
  '..ddddd......ddddd.dlld',
  '..dddddddddddddddd.dlld',
  '..ddmmmmmmmmmmmmdd.dllddddd',
  '..dmmllllllllllmmd.dllllmmd',
  '..dmllllllllllllmd.dlplpmmd',
  '..dmllllllllllllmd.dllppmmd',
  '..dmlkkkllllkkklmd.dllllmmd',
  '..dmlkwkllllkwklmd.dllllmmd',
  '..dmlkkkllllkkklmd.dddddddd',
  '..dmllllllllllllmd...dld',
  '..dmllllkppkllllmd...dld',
  '..dmllllllllllllmd...dld',
  '..dmlkllklllkllklmd..dld',
  '..dmlllllllllllllmd..dld',
  '...ddmmmmmmmmmmmdd.dddddd',
  '',
];















function cat(pawed = false) {
  const colours = { d: '#6d6a67', m: '#8f8b87', l: '#b8b3ad', k: '#241f1c', w: '#fdfbf4', p: '#b5777d' };
  const cells = [];
  const map = pawed ? CAT_UP : CAT;
  map.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c === '.') return;
      cells.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${colours[c]}"/>`);
    });
  });
  return `<svg class="ms-cat${pawed ? ' up' : ''}" viewBox="0 0 ${pawed ? 28 : 24} 18" shape-rendering="crispEdges" role="img" aria-label="${pawed ? 'A cat, pleased, one paw up' : 'A cat, asking'}">
    ${cells.join('')}
    ${pawed ? '' : '<text x="20" y="13.6" font-size="6.4" fill="#9c2a1e" font-family="Georgia, serif">?</text>'}
  </svg>`;
}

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
             <header class="ms-title">
               <h1>Your reading</h1>
             </header>
             <section class="ms-run">
               <div class="ms-run-in">
                 ${
                   run.days === 0 && run.best > 0
                     ? `<div class="ms-cat-box">${cat()}<p class="ms-cat-say"><b>${esc(CAT_SAYS.big)}</b><span>${esc(CAT_SAYS.small)}</span></p></div>`
                     : `<div class="ms-tulip">${tulip(run.days)}</div>
                        <p class="ms-streak"><b>${run.days}</b><span>day streak<em>best ${run.best}</em></span></p>
                        <div class="ms-cat-up">${cat(true)}</div>`
                 }
               </div>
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
const ARCH = `<svg class="ms-arch-svg" viewBox="0 0 200 152" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ms-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7d5f24"/>
      <stop offset=".18" stop-color="#c9a75c"/>
      <stop offset=".42" stop-color="#f0dda6"/>
      <stop offset=".58" stop-color="#e8cf8e"/>
      <stop offset=".82" stop-color="#b8934a"/>
      <stop offset="1" stop-color="#6f5320"/>
    </linearGradient>
    <linearGradient id="ms-gold-2" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#b8934a"/>
      <stop offset=".5" stop-color="#f3e2b4"/>
      <stop offset="1" stop-color="#8a6a2a"/>
    </linearGradient>
  </defs>
  <!-- the headpiece itself: a pointed arch filled with gold, edged in lapis -->
  <path d="M26 150 V74 C26 46 52 34 70 25 C86 17 95 9 100 2 C105 9 114 17 130 25 C148 34 174 46 174 74 V150 Z" fill="url(#ms-gold)" stroke="#6d5120" stroke-width="1"/>
  <path d="M34 150 V77 C34 52 57 41 74 32 C88 25 96 18 100 12 C104 18 112 25 126 32 C143 41 166 52 166 77 V150" fill="none" stroke="#1f3a68" stroke-width="2.2"/>
  <path d="M39 150 V78 C39 56 60 46 77 37 C90 30 97 24 100 19 C103 24 110 30 123 37 C140 46 161 56 161 78 V150" fill="none" stroke="#f7ecd0" stroke-width="1" opacity=".65"/>
  <!-- small palmettes at the shoulders, in the same gold, darker -->
  <g fill="#6d5120" opacity=".55">
    <path d="M100 34 C104 38 108 40 112 40 C108 44 104 44 100 42 C96 44 92 44 88 40 C92 40 96 38 100 34 Z"/>
    <circle cx="72" cy="60" r="2.2"/><circle cx="128" cy="60" r="2.2"/>
    <circle cx="72" cy="96" r="1.6"/><circle cx="128" cy="96" r="1.6"/>
  </g>
  <!-- the eight-point star at the crown, in lapis with a gold heart -->
  <g transform="translate(100 58)">
    <path d="M0-13 3.8-3.8 13 0 3.8 3.8 0 13-3.8 3.8-13 0-3.8-3.8Z" fill="#1f3a68"/>
    <path d="M0-13 3.8-3.8 13 0 3.8 3.8 0 13-3.8 3.8-13 0-3.8-3.8Z" transform="rotate(45)" fill="#1f3a68" opacity=".85"/>
    <circle r="3" fill="url(#ms-gold-2)"/>
  </g>
  <!-- the plinth the arch stands on -->
  <rect x="14" y="148" width="172" height="4" fill="url(#ms-gold-2)" stroke="#6d5120" stroke-width=".6"/>
</svg>`;

/** The run of days as a tulip: a leaf for each day read in a row, and the flower the stem carries. */
function tulip(days) {
  const n = Math.max(0, Math.min(9, days | 0));
  const leaf = (i) => {
    const side = i % 2 ? 1 : -1;
    const y = 150 - i * 15;
    const out = 60 + side * 26;
    const mid = 60 + side * 14;
    return `<path d="M60 ${y} C${mid} ${y - 4} ${out - side * 4} ${y - 12} ${out} ${y - 26} C${mid + side * 4} ${y - 16} ${mid - side * 2} ${y - 8} 60 ${y} Z" fill="url(#leafG)" stroke="#4f6a3a" stroke-width=".6"/>`;
  };
  return `<svg class="ms-tulip-svg" viewBox="0 0 120 200" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="petalG" x1="0" y1="1" x2=".4" y2="0">
        <stop offset="0" stop-color="#5c3f66"/>
        <stop offset=".45" stop-color="#7d5b87"/>
        <stop offset="1" stop-color="#a184ab"/>
      </linearGradient>
      <linearGradient id="leafG" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stop-color="#5d7a46"/>
        <stop offset=".6" stop-color="#79955c"/>
        <stop offset="1" stop-color="#9ab377"/>
      </linearGradient>
    </defs>
    <path d="M60 196 C57 150 63 108 60 62" fill="none" stroke="#5d7a46" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M62 120 C74 112 80 100 80 86" fill="none" stroke="#6d8a52" stroke-width="1.8"/>
    <path d="M80 86 C75 84 71 76 72 68 C79 71 83 78 80 86 Z" fill="url(#petalG)" opacity=".9"/>
    ${Array.from({ length: n }, (_, i) => leaf(i)).join('')}
    <path d="M60 58 C44 56 36 38 42 20 C48 28 52 38 55 46 C52 32 55 16 60 8 C65 16 68 32 65 46 C68 38 72 28 78 20 C84 38 76 56 60 58 Z" fill="url(#petalG)" stroke="#4a3253" stroke-width=".8"/>
    <path d="M60 50 C53 46 49 36 50 26 C55 34 58 42 60 50 Z" fill="#b79cc0" opacity=".55"/>
    <path d="M60 50 C67 46 71 36 70 26 C65 34 62 42 60 50 Z" fill="#4a3253" opacity=".35"/>
    <path d="M28 196 H92" stroke="#a8823c" stroke-width="1.2" opacity=".7"/>
    <path d="M34 196 C34 190 32 186 28 182 C34 184 38 188 38 196 Z" fill="#79955c" opacity=".8"/>
    <path d="M86 196 C86 190 88 186 92 182 C86 184 82 188 82 196 Z" fill="#79955c" opacity=".8"/>
  </svg>`;
}

/** One day of the week as a candle on a brass stand: lit when she read on it, cold when she did not. */
function candle(day, today) {
  const lit = day.read;
  const when = new Date(`${day.date}T12:00:00`);
  const name = when.toLocaleDateString(undefined, { weekday: 'long' });
  const said = `${name}, ${lit ? 'read' : 'not read'}${today ? ', today' : ''}`;
  const k = day.date;
  return `<div class="ms-candle${lit ? ' lit' : ''}${today ? ' today' : ''}" role="img" aria-label="${said}">
    <svg viewBox="0 0 44 76" focusable="false" aria-hidden="true">
      <defs>
        <linearGradient id="wax${k}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#d8c39b"/>
          <stop offset=".22" stop-color="#f8efdb"/>
          <stop offset=".62" stop-color="#efe0c0"/>
          <stop offset="1" stop-color="#c9b389"/>
        </linearGradient>
        <linearGradient id="brass${k}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#5e451a"/>
          <stop offset=".3" stop-color="#d0ad64"/>
          <stop offset=".55" stop-color="#a9853f"/>
          <stop offset="1" stop-color="#5a421a"/>
        </linearGradient>
        <radialGradient id="glow${k}" cx=".5" cy=".5" r=".5">
          <stop offset="0" stop-color="#ffd489" stop-opacity=".85"/>
          <stop offset=".5" stop-color="#ffb347" stop-opacity=".26"/>
          <stop offset="1" stop-color="#ffb347" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="flame${k}" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="#cf4a17"/>
          <stop offset=".42" stop-color="#ffa62e"/>
          <stop offset="1" stop-color="#fff0bd"/>
        </linearGradient>
      </defs>
      <!-- the shadow it throws on the page -->
      <ellipse cx="24" cy="70.5" rx="13" ry="2.6" fill="#7a5c22" opacity=".22"/>
      ${lit ? `<circle class="ms-glow" cx="22" cy="18" r="15" fill="url(#glow${k})"/>` : ''}
      <!-- wax: a body, a rounded melted top, a few drips down the side -->
      <path d="M15 30 h14 l1.6 33 h-17.2 Z" fill="url(#wax${k})"/>
      <path d="M15 30 q7 -3.4 14 0 q-3.4 2.4 -7 2.4 q-3.6 0 -7 -2.4 Z" fill="#fbf4e4" opacity=".9"/>
      <path d="M16.6 33 q-1.4 6 -.6 12 q1 .6 2 -.2 q-.8 -6 .2 -11.8 Z" fill="#fbf4e4" opacity=".75"/>
      <path d="M26.4 34 q1.2 5 .6 9.4 q-1 .5 -1.8 -.2 q.6 -4.6 -.4 -9.2 Z" fill="#e7d6b2" opacity=".8"/>
      <rect x="21.1" y="24.6" width="1.8" height="6" fill="#3b2f1c"/>
      <!-- the brass stand: a cup, a rim, a foot, each with its own light -->
      <path d="M11.5 60 h21 l-3.4 8.6 h-14.2 Z" fill="url(#brass${k})"/>
      <ellipse cx="22" cy="60" rx="10.6" ry="2.8" fill="url(#brass${k})"/>
      <ellipse cx="22" cy="60" rx="6.6" ry="1.5" fill="#2f220c" opacity=".55"/>
      <ellipse cx="22" cy="68.4" rx="7.8" ry="1.7" fill="#5a421a" opacity=".6"/>
      ${lit ? `<path class="ms-flame" d="M22 5 C26.2 11.6 28.8 15.6 28.8 19.8 a6.8 6.8 0 0 1-13.6 0 C15.2 15.6 17.8 11.6 22 5 Z" fill="url(#flame${k})"/><path d="M22 13.4 C23.9 16.8 24.9 18.5 24.9 20.4 a2.9 2.9 0 0 1-5.8 0 c0-1.9 1-3.6 2.9-7 Z" fill="#fff9e2" opacity=".92"/>` : ''}
    </svg>
    <span class="ms-day">${when.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
  </div>`;
}
