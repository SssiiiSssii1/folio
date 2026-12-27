// Her typed note, written in the margin in a hand. The words are set in a handwriting face — Latin letters in one, Arabic
// in another, each glyph taking whichever of the two has it — and laid down the outer margin the way a reader writes in a
// book: turned a quarter, running down the page, so a whole phrase fits beside the print instead of two letters.
//
// The unsteadiness of a real hand is added here too, and it is the same every time the note is drawn: the seed is the
// note's own id, so the page looks the same when it is opened again, when it is printed, and when it is exported. That is
// the one thing a hand-drawn line must never do — shift under her eyes.

const FAMILY = '"Folio Hand","Folio Hand Arabic","Segoe Script","Snell Roundhand",cursive';

/** The em of the writing, as a fraction of the page's width. */
export const HAND_SIZES = { s: 0.024, m: 0.031, l: 0.041 };

/** Where the writing sits across the page: the outer edge of the margin, and how far in from it the writing may reach. */
export const HAND_EDGE = 0.972;
export const HAND_BAND = 0.15;
/** Where the first line starts, down the page. */
export const HAND_TOP = 0.035;

const LINE = 1.95; // line spacing, in ems: room for a hand's tall letters and the tails under them
const CANON = 1000; // layout is worked out at this page width, so it is the same at every size it is drawn
const RTL = /[\u0591-\u07FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR = /[A-Za-z\u00C0-\u024F\u0370-\u04FF]/;

/** A number from the note's own id: the same note, the same hand, every time. */
export function handSeed(id) {
  let h = 2166136261;
  const s = String(id || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** xorshift: small, fast, and the same sequence everywhere. */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** Which way the note reads: by its first letter that is not a number or a space. */
export function isRtl(text) {
  for (const ch of String(text)) {
    if (RTL.test(ch)) return true;
    if (LTR.test(ch)) return false;
  }
  return false;
}

let measuring = null;
function measurer() {
  if (!measuring) {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    measuring = c.getContext('2d');
  }
  return measuring;
}

const fontOf = (em) => `500 ${em}px ${FAMILY}`;

/** Lines of `text` that fit `maxW` at the measurer's current font. Words are kept whole; a paragraph break is kept. */
function wrap(text, maxW, ctx) {
  const out = [];
  for (const para of String(text).split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = '';
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(t).width > maxW) {
        out.push(line);
        line = w;
      } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}

const plans = new Map(); // the same note on the same page shape is worked out once

/**
 * How a note lies in the margin, worked out at a page CANON wide and 1/aspect tall: the lines, the em, the line height,
 * how many lines fit in a column, and how tall the whole thing is. Everything here is a fraction of the page, so the same
 * plan draws the same writing at any size.
 */
export function plan(note, aspect) {
  const size = HAND_SIZES[note && note.handSize] || HAND_SIZES.m;
  const a = aspect > 0 ? aspect : 0.72;
  const key = `${(note && note.text) || ''}|${size}|${a.toFixed(4)}`;
  const had = plans.get(key);
  if (had) return had;

  const Hc = CANON / a;
  const padTop = HAND_TOP * Hc;
  const runLen = Math.max(CANON * 0.4, Hc - 2 * padTop);
  const text = String((note && note.text) || '');
  const ctx = measurer();
  let em = size * CANON;
  let lines = [];
  let lineH = em * LINE;
  let perCol = 1;
  let maxCols = 1;
  // a note too long for the margin is written a little smaller before any of it is left out
  for (let k = 0; k < 6; k++) {
    lineH = em * LINE;
    perCol = Math.max(1, Math.floor(runLen / lineH));
    maxCols = Math.max(1, Math.floor((HAND_BAND * CANON) / lineH));
    ctx.font = fontOf(em);
    lines = wrap(text, runLen, ctx);
    if (Math.ceil(lines.length / perCol) <= maxCols) break;
    if (em <= size * CANON * 0.62) break;
    em *= 0.9;
  }
  const capacity = perCol * Math.max(1, Math.min(maxCols, Math.ceil(lines.length / perCol)));
  const shown = Math.min(lines.length, capacity);
  const p = {
    em,
    lineH,
    perCol,
    lines: lines.slice(0, shown),
    clipped: lines.length > shown,
    height: (Math.min(perCol, Math.max(1, shown)) * lineH + em * 0.9) / Hc, // as a fraction of the page's height
    padTop: padTop / Hc,
  };
  if (plans.size > 120) plans.clear();
  plans.set(key, p);
  return p;
}

/** How tall a note stands in the margin, as a fraction of the page's height: what the next note on the page steps past. */
export function handHeight(note, aspect) {
  return plan(note, aspect).height;
}

// ------------------------------------------------------------------ drawing
let scratch = null;
let sctx = null;

function scratchFor(w, h) {
  if (!scratch) {
    scratch = document.createElement('canvas');
    scratch.width = scratch.height = 64;
    sctx = scratch.getContext('2d');
  }
  if (scratch.width < w) scratch.width = Math.ceil(w / 64) * 64;
  if (scratch.height < h) scratch.height = Math.ceil(h / 64) * 64;
  return sctx;
}

/**
 * One line, drawn with the unsteadiness of a hand: the line is set once, then laid down in narrow upright strips, each a
 * hair higher or lower than the last. Cutting the line up and not the letters keeps the joining of Arabic and the order of
 * a mixed line exactly as the browser shapes them — which per-letter drawing would break.
 */
function drawLine(ctx, text, em, wobble) {
  const m = ctx.measureText(text);
  const asc = Math.max(em * 0.9, m.actualBoundingBoxAscent || em * 0.9);
  const desc = Math.max(em * 0.3, m.actualBoundingBoxDescent || em * 0.3);
  const tw = Math.ceil(m.width) + 2;
  const th = Math.ceil(asc + desc) + 4;
  if (tw < 2) return;
  const g = scratchFor(tw, th);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, tw, th);
  g.font = ctx.font;
  g.fillStyle = ctx.fillStyle;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  try {
    g.direction = ctx.direction;
  } catch {}
  g.fillText(text, 1, asc + 2);
  const strip = Math.max(3, Math.round(em * 0.2));
  const amp = em * 0.035;
  const phase = wobble * Math.PI * 2;
  for (let x = 0; x < tw; x += strip) {
    const w = Math.min(strip, tw - x);
    const t = x / tw;
    const dy = Math.sin(t * Math.PI * 4.6 + phase) * amp + Math.sin(t * Math.PI * 1.7 + phase * 1.9) * amp * 0.55;
    ctx.drawImage(scratch, x, 0, w, th, x - 1, -asc - 2 + dy, w, th);
  }
}

/**
 * A margin note as ink on the page picture. `s`: { text, c: [r,g,b], a, w (the em, a fraction of the page's width),
 * v (where it starts, a fraction of the page's height), u (the outer edge), seed, note }.
 */
export function drawHand(ctx, s, W, H) {
  const text = String((s && s.text) || '');
  if (!text.trim() || !W || !H) return;
  const p = plan({ text, handSize: sizeOf(s.w) }, W / H);
  const k = W / CANON;
  const em = p.em * k;
  const lineH = p.lineH * k;
  const r = rng((s.seed >>> 0) || handSeed(s.note || text));
  const rtl = isRtl(text);
  const outer = (s.u == null ? HAND_EDGE : s.u) * W;
  const top = (s.v == null ? HAND_TOP : s.v) * H;
  ctx.save();
  ctx.fillStyle = `rgb(${(s.c || [30, 28, 52]).join(',')})`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  try {
    ctx.direction = rtl ? 'rtl' : 'ltr';
  } catch {}
  ctx.font = fontOf(em);
  for (let i = 0; i < p.lines.length; i++) {
    const line = p.lines[i];
    if (!line) continue;
    const col = Math.floor(i / p.perCol);
    const row = i % p.perCol;
    // four numbers a line, taken in the same order every time: how this line sits, and how steady the hand was
    const j1 = r() - 0.5;
    const j2 = r() - 0.5;
    const j3 = r();
    const j4 = r();
    const bx = outer - em * 1.05 - col * lineH;
    const by = top + em * 0.55 + row * lineH;
    ctx.save();
    ctx.translate(bx + j2 * em * 0.12, by);
    ctx.rotate(Math.PI / 2 + j1 * 0.02);
    ctx.globalAlpha = (s.a == null ? 0.93 : s.a) * (0.9 + j3 * 0.1);
    drawLine(ctx, line, em, j4);
    ctx.restore();
  }
  ctx.restore();
}

/** Which of the three sizes a stroke's width is. */
function sizeOf(w) {
  let best = 'm';
  let near = Infinity;
  for (const k in HAND_SIZES) {
    const d = Math.abs(HAND_SIZES[k] - (w || HAND_SIZES.m));
    if (d < near) {
      near = d;
      best = k;
    }
  }
  return best;
}

/** The mark a note draws as: the same shape as any other on the page, so it is kept, undone and exported like one. */
export function handStroke(note) {
  const v = note.handV == null ? HAND_TOP : note.handV;
  return {
    tool: 'hand',
    text: note.text,
    c: note.handC || [30, 28, 52],
    a: 0.93,
    w: HAND_SIZES[note.handSize] || HAND_SIZES.m,
    u: HAND_EDGE,
    v,
    seed: handSeed(note.id || note.text),
    note: note.id || '',
    pts: [HAND_EDGE, v],
  };
}

/** Every margin note of a book, by page. */
export function handStrokes(notes) {
  const out = new Map();
  for (const n of notes || []) {
    if (!n || !n.hand || !String(n.text || '').trim()) continue;
    if (!out.has(n.page)) out.set(n.page, []);
    out.get(n.page).push(handStroke(n));
  }
  return out;
}

/** Where a new note on this page should start, so it stands clear of the ones already written there. */
export function handPlacement(notes, note, aspect) {
  const gap = 0.012;
  const mine = (notes || [])
    .filter((o) => o && o.hand && o.page === note.page && o.id !== note.id)
    .map((o) => ({ at: o.handV == null ? HAND_TOP : o.handV, h: handHeight(o, aspect) }))
    .sort((a, b) => a.at - b.at);
  let v = HAND_TOP;
  for (const o of mine) if (v < o.at + o.h + gap) v = o.at + o.h + gap;
  const h = handHeight(note, aspect);
  if (v + h > 0.985) v = HAND_TOP; // (no room left: back to the top, over the page rather than off it)
  return v;
}

/**
 * The two faces, made and loaded before anything is drawn: until they are, a line would be set in whatever the browser
 * falls back on, and would move the moment the real face arrived. They come from handfonts.js, which carries them as
 * text, so they travel with the app and need no network.
 */
let readying = null;
export function ready() {
  if (!readying) {
    readying = (async () => {
      try {
        const { HAND_FACES, faceBytes } = await import('./handfonts.js');
        if (document.fonts && window.FontFace) {
          for (const f of HAND_FACES) {
            const face = new FontFace(f.family, faceBytes(f).buffer, { weight: '400 700' });
            document.fonts.add(face);
            await face.load().catch(() => null);
          }
        }
      } catch {}
      await (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve());
    })();
  }
  return readying;
}
