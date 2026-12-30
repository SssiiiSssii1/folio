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
import { apple1, apple2, apple3, apple4, apple5, candle_lit, candle_unlit } from './garden-art.js';
import { CUT_WORDS, cutOff, dateLine, dayKey, daysLeft, goal, setGoal, shortDay, spoken, streak, week, progressOf, weekday } from './reading.js';
import { readExport, planImport } from './goodreads.js';
import { pourIfDue } from './teapot.js';
import * as store from './store.js';

/** What the cat says when the run has broken. One place, so the words are easy to change. */
export const CAT_SAYS = {
  big: 'The tulip has wilted.',
  small: 'why did you stop reading, my darling?',
};

/** The cat itself, in pixels, in colour: a grey tabby with big dark eyes and a question beside it. */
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
    // four hours since a page was read: the pot comes out, pours, and goes
    setTimeout(() => pourIfDue(app), 2200);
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
    const finished = app.metas.filter((m) => m.finishedAt).sort((a, b) => b.finishedAt - a.finishedAt);
    const cut = app.metas.filter((m) => cutOff(m)).sort((a, b) => (a.openedAt || 0) - (b.openedAt || 0));
    const book = books[0] || null;
    const bp = book ? progressOf(book) : null;
    const done = weekNow.finished.length;
    if (!Number.isFinite(this.calY)) {
      const now = new Date();
      this.calY = now.getFullYear();
      this.calM = now.getMonth();
    }
    const monthHtml = await monthView(app, this.calY, this.calM);
    const body = this.openPanel(
      'reading',
      '',
      `<div class="rd">
         <button type="button" class="rd-x" data-act="close" aria-label="Close">${ICON.close}</button>
         <header class="rd-head"><h1>Your reading</h1></header>
         <section class="rd-sec rd-today">
           <p class="rd-k">Today</p>
           <p class="rd-big">${spoken(todayMs)}<span class="rd-of">of ${aimWords(want)}</span></p>
           <div class="rd-rule" aria-hidden="true"><i style="width:${pct}%"></i></div>
         </section>
         <section class="rd-sec rd-week">
           <p class="rd-k">This week</p>
           <p class="rd-line"><b>${weekNow.read}</b> ${weekNow.read === 1 ? 'day' : 'days'} read<span class="rd-dot">·</span><b>${spoken(weekNow.ms)}</b> in all<span class="rd-dot">·</span><b>${done}</b> finished</p>
           <div class="rd-garden" role="group" aria-label="The last seven days">${days.map((d, i) => sprig(d, i === days.length - 1)).join('')}</div>
           <section class="rd-day" hidden></section>
         </section>
         <section class="rd-sec rd-month">
           <p class="rd-k">The month</p>
           <div class="rd-month-in">${monthHtml}</div>
         </section>
         <section class="rd-sec rd-run">
           <p class="rd-k">The run</p>
           ${
             run.days === 0 && run.best > 0
               ? `<div class="rd-mark-box"><div class="rd-candles">${candles(0)}</div><p class="rd-say"><b>${esc(CAT_SAYS.big)}</b><span>${esc(CAT_SAYS.small)}</span></p></div>`
               : `<div class="rd-run-in"><p class="rd-line"><b>${run.days}</b> ${run.days === 1 ? 'day' : 'days'} running<span class="rd-dot">·</span>best ${run.best}</p><div class="rd-candles">${candles(run.days)}</div></div>`
           }
         </section>
         <section class="rd-sec rd-aim" role="group" aria-label="A day's reading">
           <h3>A day's reading</h3>
           <div class="rd-set"><span class="rd-hm"><input id="ms-h" inputmode="numeric" aria-label="Hours a day" value="${Math.floor(want / 60)}" autocomplete="off"><i>h</i><input id="ms-m" inputmode="numeric" aria-label="Minutes a day" value="${want % 60}" autocomplete="off"><i>min</i></span></div>
           <p class="rd-quiet">Minutes a day. A day counts as read after a minute of it.</p>
         </section>
         <section class="rd-sec rd-now">
           <h3>In the middle of</h3>
           ${
             books.length
               ? books
                   .slice(0, 3)
                   .map((b) => {
                     const p = progressOf(b);
                     const late = b.dueAt && b.dueAt < Date.now() - 864e5;
                     const began = b.startedAt || b.openedAt;
                     const when = began ? `Started ${esc(shortDay(began))}` : 'Not begun yet';
                     return `<div class="rd-book">
                       <img class="rd-apple" src="${APPLES[appleStage(p.percent) - 1]}" alt="" width="400" height="400" draggable="false">
                       <p class="rd-book-t">${esc(b.title)}</p>
                       <p class="rd-book-a">${p.percent} per cent${b.author ? ` · ${esc(b.author)}` : ''}</p>
                       <div class="rd-rule" aria-hidden="true"><i style="width:${p.percent}%"></i></div>
                       <p class="rd-dates${late ? ' late' : ''}"><span>${when}</span><span class="rd-dot">·</span><span class="rd-due"><span class="rd-due-w" data-words="${esc(b.id)}">${b.dueAt ? `finish by ${esc(shortDay(b.dueAt))}` : 'set a day to finish'}</span><input type="date" data-due="${esc(b.id)}" value="${b.dueAt ? dateInput(b.dueAt) : ''}" aria-label="The day you mean to finish ${esc(b.title)}"></span></p>
                     </div>`;
                   })
                   .join('')
               : `<p class="rd-book-a">No book begun and left open.</p>`
           }
         </section>
         ${
           cut.length
             ? `<section class="rd-sec rd-block">
           <h3>${esc(CUT_WORDS.head)}</h3>
           <p class="rd-block-sub">${esc(CUT_WORDS.sub)}</p>
           <div class="rd-block-art">${block()}</div>
           ${cut
             .map((b) => {
               const d = daysLeft(b) || 0;
               return `<button type="button" class="rd-block-book" data-id="${esc(b.id)}"><b>${esc(b.title)}</b><span>${esc(CUT_WORDS.line(d))}</span></button>`;
             })
             .join('')}
         </section>`
             : ''
         }
         ${
           finished.length
             ? `<section class="rd-sec rd-done">
           <h3>Read to the end</h3>
           ${finished
             .slice(0, 4)
             .map((b) => `<div class="rd-book"><p class="rd-book-t">${esc(b.title)}</p><p class="rd-book-a">${esc(dateLine(b))}</p></div>`)
             .join('')}
         </section>`
             : ''
         }
         <section class="rd-sec rd-goodreads">
           <button type="button" class="rd-btn" data-act="import">Bring in a Goodreads shelf</button>
           <p class="rd-quiet">A CSV from Goodreads, read here on the device: the shelves, the stars and the days you finished a book, put on the books you already have.</p>
           ${this.imported ? `<p class="rd-brought">Brought in ${this.imported.rows} ${this.imported.rows === 1 ? 'book' : 'books'}. ${this.imported.matched} on your shelf${this.imported.wrote ? `, ${this.imported.wrote} took the shelf, stars or date` : ''}.${this.imported.missing.length ? ` Not here yet: ${this.imported.missing.map((m) => esc(m.title)).join(' · ')}${this.imported.more ? ' …' : ''}` : ''}</p>` : ''}
         </section>
       </div>`,
    );
    body.classList.add('rd-body');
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
      body.querySelector('.rd-today .rd-of').textContent = `of ${aimWords(n)}`;
      this.syncLedge();
    };
    // the day she means to finish a book: the words are hers to tap, and the day she picks is written on the book
    body.addEventListener('change', (e) => {
      const el = e.target.closest('[data-due]');
      if (!el) return;
      const meta = app.metas.find((m) => m.id === el.dataset.due);
      if (!meta) return;
      if (el.value) meta.dueAt = new Date(`${el.value}T12:00:00`).getTime();
      else delete meta.dueAt;
      Promise.resolve(app.updateMeta(meta)).catch(() => {});
      const words = body.querySelector(`[data-words="${meta.id}"]`);
      if (words) words.textContent = meta.dueAt ? `finish by ${shortDay(meta.dueAt)}` : 'set a day to finish';
      const line = el.closest('.rd-dates');
      if (line) line.classList.toggle('late', !!meta.dueAt && meta.dueAt < Date.now() - 864e5);
    });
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
      // a candle opens its day; the arrows walk to the day before and after it
      const lit = e.target.closest('[data-day]');
      // the month turns: a month at a time, both ways
      const mstep = e.target.closest('[data-month-step]');
      if (mstep) {
        const d = new Date(this.calY, this.calM + +mstep.dataset.monthStep, 1);
        this.calY = d.getFullYear();
        this.calM = d.getMonth();
        const box = body.querySelector('.rd-month-in');
        monthView(app, this.calY, this.calM).then((html) => {
          box.innerHTML = html;
        });
        return;
      }
      const step2 = e.target.closest('[data-day-step]');
      if (lit || step2) {
        const box = body.querySelector('.rd-day');
        const from = lit ? lit.dataset.day : box.dataset.date;
        const d = new Date(`${from}T12:00:00`);
        d.setDate(d.getDate() + (step2 ? +step2.dataset.dayStep : 0));
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        box.dataset.date = date;
        box.hidden = false;
        // (the day she tapped wears the mark at once, before anything is read out of the store)
        for (const c of body.querySelectorAll('.rd-cell.sel, .ms-candle.sel')) c.classList.remove('sel');
        if (lit) lit.classList.add('sel');
        const cell = body.querySelector(`.rd-cell[data-day="${date}"]`);
        if (cell) cell.classList.add('sel');
        dayView(app, date).then((html) => {
          box.innerHTML = html;
          box.scrollIntoView({ block: 'nearest' });
        });
        return;
      }
      const open = e.target.closest('[data-id]');
      if (open) {
        this.closePanel();
        app.openBookById(open.dataset.id);
      }
    });
  }
}

/**
 * The block: a butcher's block with a cleaver in it, a rail above, and two books hung from it by their strings.
 * Drawn in the app's ink, no blood, nothing grubby: the joke is in the hooks, not in the mess.
 */
function block() {
  return `<svg class="rd-block-svg" viewBox="0 0 200 124" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="blkWood" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#d0a86f"/>
        <stop offset=".55" stop-color="#b0854f"/>
        <stop offset="1" stop-color="#8a6234"/>
      </linearGradient>
      <linearGradient id="blkSteel" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ece8de"/>
        <stop offset=".45" stop-color="#bcb6a9"/>
        <stop offset="1" stop-color="#8d877c"/>
      </linearGradient>
    </defs>
    <!-- the rail, and the two hooks on it -->
    <path d="M16 10 H184" stroke="#5b4a35" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M16 10 v5 M184 10 v5" stroke="#5b4a35" stroke-width="1.2"/>
    <g fill="none" stroke="#6b5940" stroke-width="1.6" stroke-linecap="round">
      <path d="M46 10 v11 c0 5.5 -6.5 6.5 -6.5 1"/>
      <path d="M154 10 v11 c0 5.5 -6.5 6.5 -6.5 1"/>
    </g>
    <!-- the books hung from them, upside down, the way meat hangs -->
    <path d="M46 22 v9" stroke="#8a7a63" stroke-width="1"/>
    <g transform="rotate(-7 46 40)">
      <rect x="34" y="30" width="23" height="31" rx="1.6" fill="#6b4a7a" stroke="#3f2b49" stroke-width="1"/>
      <path d="M34 34.5 h23 M34 56.5 h23" stroke="#e8dcc0" stroke-width=".9" opacity=".75"/>
      <path d="M38.5 39 v13 M42.5 39 v13 M46.5 39 v13" stroke="#e8dcc0" stroke-width=".7" opacity=".45"/>
    </g>
    <path d="M154 22 v8" stroke="#8a7a63" stroke-width="1"/>
    <g transform="rotate(6 154 39)">
      <rect x="143" y="29" width="22" height="28" rx="1.6" fill="#2f4f5e" stroke="#1d333d" stroke-width="1"/>
      <path d="M143 33.5 h22 M143 52.5 h22" stroke="#e8dcc0" stroke-width=".9" opacity=".7"/>
      <path d="M147 38 v11 M151 38 v11" stroke="#e8dcc0" stroke-width=".7" opacity=".4"/>
    </g>
    <!-- the block: a thick slab on two legs -->
    <path d="M30 82 h140 v14 H30 Z" fill="url(#blkWood)" stroke="#5b4325" stroke-width="1.2"/>
    <ellipse cx="100" cy="82" rx="70" ry="8.5" fill="#d9b07a" stroke="#5b4325" stroke-width="1.2"/>
    <path d="M44 96 l-3 22 h13 l2 -22 Z" fill="#9a7042" stroke="#5b4325" stroke-width="1.1"/>
    <path d="M156 96 l3 22 h-13 l-2 -22 Z" fill="#9a7042" stroke="#5b4325" stroke-width="1.1"/>
    <g stroke="#7d5a30" stroke-width=".7" opacity=".5" fill="none">
      <path d="M46 89 C68 93 96 92 118 88"/>
      <path d="M42 76 C58 72 78 72 92 74"/>
      <path d="M110 76 C126 73 142 74 158 77"/>
    </g>
    <!-- the cleaver, its edge standing in the wood -->
    <g transform="translate(-30 0) rotate(-15 138 66)">
      <path d="M126 46 h30 v34 h-30 Z" fill="url(#blkSteel)" stroke="#4a453c" stroke-width="1.2"/>
      <path d="M126 46 h30" stroke="#f6f3ea" stroke-width="1" opacity=".85"/>
      <path d="M126 55 h30" stroke="#6f6a5f" stroke-width=".6" opacity=".45"/>
      <path d="M129 78 v2 M136 78 v2 M143 78 v2 M150 78 v2" stroke="#4a453c" stroke-width=".8" opacity=".5"/>
      <rect x="134" y="27" width="8" height="21" rx="2.6" fill="#5a3a24" stroke="#3a2415" stroke-width="1"/>
      <circle cx="138" cy="32" r="1.6" fill="#d9c9a6"/>
    </g>
    <!-- where the blade went in -->
    <path d="M88 88 l16 1" stroke="#5b4325" stroke-width="1" opacity=".7"/>
  </svg>`;
}

/** A day as a date field wants it: 2026-12-12. */
function dateInput(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
function tulip(days, wilt = false) {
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
    <path d="${wilt ? 'M60 196 C58 154 66 120 74 96' : 'M60 196 C57 150 63 108 60 62'}" fill="none" stroke="#5d7a46" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M62 120 C74 112 80 100 80 86" fill="none" stroke="#6d8a52" stroke-width="1.8"/>
    <path d="M80 86 C75 84 71 76 72 68 C79 71 83 78 80 86 Z" fill="url(#petalG)" opacity=".9"/>
    ${Array.from({ length: n }, (_, i) => leaf(i)).join('')}
    <g${wilt ? ' transform="translate(74 96) rotate(160) translate(-60 -58)"' : ''}>
      <path d="M60 58 C44 56 36 38 42 20 C48 28 52 38 55 46 C52 32 55 16 60 8 C65 16 68 32 65 46 C68 38 72 28 78 20 C84 38 76 56 60 58 Z" fill="url(#petalG)" stroke="#4a3253" stroke-width=".8"/>
      <path d="M60 50 C53 46 49 36 50 26 C55 34 58 42 60 50 Z" fill="#b79cc0" opacity=".55"/>
      <path d="M60 50 C67 46 71 36 70 26 C65 34 62 42 60 50 Z" fill="#4a3253" opacity=".35"/>
    </g>
    <path d="M28 196 H92" stroke="#a8823c" stroke-width="1.2" opacity=".7"/>
    <path d="M34 196 C34 190 32 186 28 182 C34 184 38 188 38 196 Z" fill="#79955c" opacity=".8"/>
    <path d="M86 196 C86 190 88 186 92 182 C86 184 82 188 82 196 Z" fill="#79955c" opacity=".8"/>
  </svg>`;
}

/**
 * One day of the week as a plant: a seed in the soil when nothing was read, and a flower that stands taller the more
 * minutes she read that day. The kind of flower is the book's: each book has its own, so a week of one book is one
 * flower repeated and a week of three books is a small garden.
 */
const FLOWERS = ['tulip', 'daisy', 'poppy', 'bell', 'rose', 'corn'];

/** Which flower a book grows: its own, always the same one. */
function flowerOf(bookId) {
  if (!bookId) return 'tulip';
  let h = 0;
  for (let i = 0; i < bookId.length; i++) h = (h * 31 + bookId.charCodeAt(i)) % 100003;
  return FLOWERS[h % FLOWERS.length];
}

/** The head of a flower, drawn about its own centre, in a box of 26 by 26. */
function head(kind, tint) {
  const petal = '#8a6a9b';
  switch (kind) {
    case 'daisy':
      return `<g fill="#fbf5e6" stroke="${tint}" stroke-width=".8">${Array.from({ length: 8 }, (_, i) => `<ellipse cx="0" cy="-7" rx="2.6" ry="6" transform="rotate(${i * 45})"/>`).join('')}<circle r="3.4" fill="#c9a75c" stroke="${tint}"/></g>`;
    case 'poppy':
      return `<g fill="#a8452f" stroke="#7d2f1f" stroke-width=".8"><path d="M0-11 C7-11 11-5 11 0 C11 6 6 11 0 11 C-6 11-11 6-11 0 C-11-5-7-11 0-11 Z"/><path d="M0-4 C3-4 5-2 5 0 C5 3 3 4 0 4 C-3 4-5 3-5 0 C-5-2-3-4 0-4 Z" fill="#3a2a24" stroke="none"/></g>`;
    case 'bell':
      return `<g fill="#7d8fb0" stroke="#4f6384" stroke-width=".8"><path d="M-9 2 C-9-4-5-8 0-8 C5-8 9-4 9 2 C9 6 5 9 0 9 C-5 9-9 6-9 2 Z"/><path d="M0 9 L-2 13 M0 9 L2 13" stroke="#4f6384" stroke-width=".9" fill="none"/></g>`;
    case 'rose':
      return `<g fill="none" stroke="#a8452f" stroke-width="1.4"><circle r="9"/><path d="M0-6 C4-6 6-3 6 0 C6 4 3 6 0 6 C-4 6-6 3-6 0 C-6-3-4-6 0-6 Z"/><path d="M0-2 C2-2 3-1 3 0 C3 2 1 3 0 3 C-2 3-3 1-3 0"/></g>`;
    case 'corn':
      return `<g fill="#6b7fa8" stroke="#3f5273" stroke-width=".7">${Array.from({ length: 10 }, (_, i) => `<path d="M0 0 L-1.8 -9 L1.8 -9 Z" transform="rotate(${i * 36}) translate(0 -1)"/>`).join('')}<circle r="2.4" fill="#e8dcc0" stroke="none"/></g>`;
    default:
      return `<g><path d="M0 6 C-8 5-11-3-8-11 C-5-7-3-3-2 0 C-3-6-2-12 0-15 C2-12 3-6 2 0 C3-3 5-7 8-11 C11-3 8 5 0 6 Z" fill="${petal}" stroke="#4a3253" stroke-width=".8"/><path d="M0 1 C-3-1-4-5-3-8 C-1-5 0-2 0 1 Z" fill="#b79cc0" opacity=".6" stroke="none"/></g>`;
  }
}

/** The run, as candles: one lit for each day she has read in a row, and a cap where the holders would crowd. */
function candles(days) {
  const n = Math.max(0, Math.min(10, days | 0));
  const more = days > 10 ? `<span class="rd-candles-more">+${days - 10}</span>` : '';
  return `${Array.from({ length: n }, () => `<img src="${candle_lit}" alt="" width="117" height="240" draggable="false">`).join('')}${more}`;
}

/**
 * Which apple a book has eaten: the whole apple at the start, a bite at a quarter, half at the middle, nearly gone at
 * three quarters, and the core when she has finished it. The five are one frame, so the apple does not jump or change
 * size as it is eaten.
 */
const APPLES = [apple1, apple2, apple3, apple4, apple5];

function appleStage(percent) {
  const p = Math.max(0, Math.min(100, percent || 0));
  if (p >= 100) return 5;
  if (p >= 75) return 4;
  if (p >= 50) return 3;
  if (p >= 25) return 2;
  return 1;
}

/**
 * One day of the week as a candle: lit for a day she read, unlit for a day she did not. The two pictures are the same
 * object from the same camera, so a lit candle and an unlit one stand in the same place and nothing shifts.
 */
function sprig(day, today) {
  const mins = Math.round((day.ms || 0) / 60000);
  const read = mins >= 1;
  const when = new Date(`${day.date}T12:00:00`);
  const said = `${when.toLocaleDateString(undefined, { weekday: 'long' })}, ${read ? `${mins} ${mins === 1 ? 'minute' : 'minutes'} read` : 'nothing read'}${today ? ', today' : ''}`;
  return `<button type="button" class="ms-sprig${read ? ' grown' : ''}${today ? ' today' : ''}" data-day="${day.date}" aria-label="${said}, open the day">
    <img src="${read ? candle_lit : candle_unlit}" alt="" width="117" height="240" draggable="false">
    <span class="ms-day">${when.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
  </button>`;
}


/**
 * A month of reading, as a page of a ledger: every day of the month in a ruled grid, each with its own mark and the
 * minutes read on it, and beneath the grid the days written out in full, each with the book or the two or three books
 * she read in it that day. The month turns a month at a time, and never past today.
 */
async function monthView(app, y, m) {
  const first = new Date(y, m, 1);
  const last = new Date(y, m + 1, 0);
  const mm = String(m + 1).padStart(2, '0');
  const prefix = `${y}-${mm}-`;
  const today = dayKey();
  const thisMonth = today.slice(0, 7) === `${y}-${mm}`;
  let rows = [];
  try {
    rows = await store.daysSince(`${prefix}01`);
  } catch {
    rows = [];
  }
  const byDate = new Map(rows.filter((r) => r.date && r.date.startsWith(prefix)).map((r) => [r.date, r]));
  const name = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const letters = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 7 + i).toLocaleDateString(undefined, { weekday: 'narrow' }),
  );
  const cells = [];
  for (let i = 0; i < first.getDay(); i++) cells.push('<span class="rd-cell blank" aria-hidden="true"></span>');
  let readDays = 0;
  let totalMs = 0;
  const written = [];
  for (let d = 1; d <= last.getDate(); d++) {
    const date = `${prefix}${String(d).padStart(2, '0')}`;
    const rec = byDate.get(date);
    const ms = (rec && rec.ms) || 0;
    const mins = Math.round(ms / 60000);
    const read = ms >= 60000; // a day counts as read after a minute of it, as the run counts it
    const books = Object.entries((rec && rec.books) || {})
      .sort((a, b) => b[1] - a[1])
      .map(([id, spent]) => ({ meta: app.metas.find((x) => x.id === id), ms: spent }));
    if (read) {
      readDays++;
      totalMs += ms;
      written.push({ d, books });
    }
    const said = read ? `${mins} ${mins === 1 ? 'minute' : 'minutes'}` : 'nothing read';
    cells.push(`<button type="button" class="rd-cell${read ? ' read' : ''}${date === today ? ' today' : ''}" data-day="${date}" aria-label="${d} ${esc(name.split(' ')[0])}, ${said}">
      <span class="rd-cell-n">${d}</span>
      <span class="rd-cell-m">${read ? `<i aria-hidden="true"></i>${mins}` : ''}</span>
    </button>`);
  }
  // the grid is ruled to its last row, as a ledger page is: the days the month does not have are ruled too
  const filled = first.getDay() + last.getDate();
  for (let i = filled % 7; i && i < 7; i++) cells.push('<span class="rd-cell blank" aria-hidden="true"></span>');
  const list = written.length
    ? written
        .map((w) => {
          const what = w.books.length
            ? w.books
                .map(
                  (b) =>
                    `<b>${esc(b.meta ? b.meta.title : 'A book no longer here')}</b><i>${spoken(b.ms)}</i>`,
                )
                .join('<span class="rd-dot">·</span>')
            : '<i>read, no book named</i>';
          return `<p class="rd-month-day"><span class="rd-month-n">${w.d}</span><span class="rd-month-what">${what}</span></p>`;
        })
        .join('')
    : '';
  return `<div class="rd-month-head">
      <button type="button" class="rd-step" data-month-step="-1" aria-label="The month before">‹</button>
      <p class="rd-month-when">${esc(name)}</p>
      <button type="button" class="rd-step" data-month-step="1" aria-label="The month after"${thisMonth ? ' disabled' : ''}>›</button>
    </div>
    <div class="rd-month-grid" role="group" aria-label="${esc(name)}">
      ${letters.map((l) => `<span class="rd-letter" aria-hidden="true">${esc(l)}</span>`).join('')}
      ${cells.join('')}
    </div>
    ${
      written.length
        ? `<p class="rd-line rd-month-sum"><b>${readDays}</b> ${readDays === 1 ? 'day' : 'days'} read<span class="rd-dot">·</span><b>${spoken(totalMs)}</b> in all</p>
           <div class="rd-month-days">${list}</div>`
        : `<p class="rd-quiet">No day of this month has reading on it yet.</p>`
    }`;
}

/** One day, opened: how long she read, in which books, and the way to the day before and after. */
async function dayView(app, date) {
  const rec = await store.getDay(date).catch(() => null);
  const ms = (rec && rec.ms) || 0;
  const ids = Object.entries((rec && rec.books) || {})
    .sort((a, b) => b[1] - a[1])
    .map(([id, spent]) => ({ meta: app.metas.find((m) => m.id === id), ms: spent }));
  const when = new Date(`${date}T12:00:00`);
  const long = when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const books = ids.length
    ? ids
        .map((b) => {
          const when = b.meta ? dateLine(b.meta) : '';
          return `<div class="rd-day-one"><p class="rd-day-book">${esc(b.meta ? b.meta.title : 'A book no longer here')}<span>${spoken(b.ms)}</span></p>${when ? `<p class="rd-day-dates">${esc(when)}</p>` : ''}</div>`;
        })
        .join('')
    : `<p class="rd-quiet">Nothing recorded in a book that day.</p>`;
  return `<div class="rd-day-in">
    <div class="rd-day-head">
      <button type="button" class="rd-step" data-day-step="-1" aria-label="The day before">‹</button>
      <p class="rd-day-when">${esc(long)}</p>
      <button type="button" class="rd-step" data-day-step="1" aria-label="The day after">›</button>
    </div>
    <p class="rd-big">${spoken(ms)}</p>
    ${books}
  </div>`;
}
