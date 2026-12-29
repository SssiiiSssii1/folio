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
      <span class="today"><b>${mins}</b><em>of ${want} min</em></span>
      <span class="rule" aria-hidden="true"><i style="width:${pct}%"></i></span>`;
    $('ledge-figures').setAttribute('aria-label', `${run.days} ${run.days === 1 ? 'day' : 'days'} running, ${mins} of ${want} minutes today. Your reading.`);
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

  // ------------------------------------------------------------------ the ledger page
  async openReading() {
    const app = this.app;
    const [run, weekNow] = await Promise.all([streak(), week(app.metas)]);
    const todayMs = this.clock.todayMs;
    const mins = Math.floor(todayMs / 60000);
    const want = goal();
    const days = weekNow.days;
    const pct = want ? Math.min(100, Math.round((100 * mins) / want)) : 0;
    const books = this.readingNow;
    const body = this.openPanel(
      'reading',
      'Your reading',
      `<section class="ledger">
         <div class="led-day">
           <span class="k">Today</span>
           <span class="v"><b>${spoken(todayMs)}</b><em>${want ? `of ${want} min` : 'no goal set'}</em></span>
           <span class="rule wide" aria-hidden="true"><i style="width:${pct}%"></i></span>
         </div>
         <div class="led-week">
           <span class="k">This week</span>
           <span class="v"><b>${weekNow.read}</b><em>${weekNow.read === 1 ? 'day read' : 'days read'}</em><span class="sep">·</span><b>${weekNow.ms >= 60000 ? spoken(weekNow.ms) : '0 min'}</b><em>in all</em><span class="sep">·</span><b>${weekNow.finished.length}</b><em>finished</em></span>
           <span class="marks big" role="img" aria-label="${weekNow.read} of the last seven days read">${days.map((d) => `<i class="${d.read ? 'on' : ''}${d.today ? ' now' : ''}" title="${esc(d.date)}"></i>`).join('')}</span>
           <span class="names">${days.map((d) => `<i>${esc(weekday(d.date))}</i>`).join('')}</span>
         </div>
         <div class="led-run">
           <span class="k">The run</span>
           <span class="v"><b>${run.days}</b><em>${run.days === 1 ? 'day running' : 'days running'}</em><span class="sep">·</span><em>best ${run.best}</em></span>
         </div>
       </section>
       <section class="goal"><h3>A day's reading</h3><div class="rule-pick" role="radiogroup" aria-label="Minutes a day">${[10, 15, 20, 30, 45, 60].map((n) => `<button type="button" role="radio" data-goal="${n}" aria-checked="${n === want}">${n}</button>`).join('')}</div><p class="quiet">Minutes a day. A day counts as read after a minute of it.</p></section>
       <section class="now"><h3>In the middle of</h3>${
         books.length
           ? `<ul class="rows books now-list">${books
               .map((m) => {
                 const p = progressOf(m);
                 return `<li><button type="button" data-id="${esc(m.id)}"><span class="w"><b>${esc(m.title)}</b><small>${p.percent} per cent${m.author ? ` · ${esc(m.author)}` : ''}</small><span class="pg" role="img" aria-label="${p.percent} per cent read"><i style="--p:${p.percent}%"></i></span></span></button></li>`;
               })
               .join('')}</ul>`
           : `<p class="quiet">No book begun and left open. Open one, and it stands here until it is finished.</p>`
       }</section>
       <section class="ledger-foot">${
         this.imported
           ? `<p class="quiet brought">Brought in ${this.imported.rows} ${this.imported.rows === 1 ? 'book' : 'books'} from Goodreads. ${this.imported.matched} ${this.imported.matched === 1 ? 'is' : 'are'} on your shelf${this.imported.wrote ? `, and ${this.imported.wrote} took the shelf, stars or date the file gave` : ''}.${
               this.imported.missing.length
                 ? ` ${this.imported.missing.length + this.imported.more} not here yet: <span class="names-left">${this.imported.missing.map((m) => esc(m.title)).join(' · ')}${this.imported.more ? ' …' : ''}</span>`
                 : ''
             }</p><button type="button" class="more" data-act="import">${ICON.plus}<span>Bring in another file</span>${ICON.right}</button>`
           : `<button type="button" class="more" data-act="import">${ICON.plus}<span>Bring in a Goodreads shelf</span>${ICON.right}</button><p class="quiet">A CSV from Goodreads, read here on the device: the shelves, the stars and the days you finished a book, put on the books you already have.</p>`
       }</section>`,
    );
    body.querySelectorAll('[data-goal]').forEach((b) =>
      b.addEventListener('click', () => {
        setGoal(+b.dataset.goal);
        body.querySelectorAll('[data-goal]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        this.syncLedge();
      }),
    );
    body.addEventListener('click', (e) => {
      const open = e.target.closest('[data-id]');
      if (open) {
        this.closePanel();
        app.openBookById(open.dataset.id);
        return;
      }
      if (e.target.closest('[data-act="import"]')) this.importGoodreads();
    });
  }
}
