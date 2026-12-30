import * as store from './store.js';
import { getText } from './textstore.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const download = (name, text, type = 'text/markdown') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

export async function exportNotesMarkdown() {
  const books = await store.listBooks().catch(() => []);
  const byId = new Map(books.map((b) => [b.id, b]));
  const notes = await store.allNotes().catch(() => []);
  notes.sort((a, b) => (a.bookId < b.bookId ? -1 : 1) || (a.page - b.page));
  let out = '# Folio notes\n';
  let current = null;
  for (const n of notes) {
    if (n.bookId !== current) {
      current = n.bookId;
      const b = byId.get(current);
      out += `\n## ${b?.title || 'Book'}${b?.author ? ` — ${b.author}` : ''}\n`;
    }
    out += `\n### Page ${(n.page ?? 0) + 1}\n`;
    if (n.quote) out += `\n> ${String(n.quote).trim()}\n`;
    if (n.text) out += `\n${String(n.text).trim()}\n`;
  }
  if (!notes.length) out += '\nNo notes yet.\n';
  download('folio-notes.md', out);
  return notes.length;
}

export async function searchAllBooks(query, limit = 60) {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return [];
  const books = await store.listBooks().catch(() => []);
  const hits = [];
  for (const b of books) {
    const pages = await getText(b.id).catch(() => null);
    if (!pages) continue;
    pages.forEach((page, i) => {
      const text = Array.isArray(page) ? page.map((w) => w?.t || w?.text || '').join(' ') : String(page?.text || page || '');
      const at = text.toLowerCase().indexOf(q);
      if (at >= 0 && hits.length < limit) {
        hits.push({ bookId: b.id, title: b.title, author: b.author, page: i, snippet: text.slice(Math.max(0, at - 70), at + q.length + 90).trim() });
      }
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

const SRS_KEY = 'folio-srs';
const loadSrs = () => { try { return JSON.parse(localStorage.getItem(SRS_KEY) || '{}'); } catch { return {}; } };
export function reviewWord(id, grade) {
  const all = loadSrs();
  const cur = all[id] || { interval: 0, ease: 2.5, due: 0 };
  if (grade < 3) cur.interval = 1;
  else cur.interval = cur.interval ? Math.round(cur.interval * cur.ease) : grade === 3 ? 1 : 3;
  cur.ease = Math.max(1.3, cur.ease + (grade - 3) * 0.1);
  cur.due = Date.now() + cur.interval * 86400000;
  all[id] = cur;
  localStorage.setItem(SRS_KEY, JSON.stringify(all));
  return cur;
}
export const dueWords = (words) => {
  const all = loadSrs();
  const now = Date.now();
  return words.filter((w) => !all[w.id] || all[w.id].due <= now);
};

function panel(title, bodyHtml) {
  document.getElementById('extras-plus')?.remove();
  const el = document.createElement('div');
  el.id = 'extras-plus';
  el.style.cssText = 'position:fixed;inset:auto 12px 12px auto;width:min(420px,calc(100vw - 24px));max-height:75vh;overflow:auto;background:#f7f3ea;color:#2b2118;border:1px solid rgba(43,33,24,.25);border-radius:8px;padding:16px;z-index:10000;box-shadow:0 12px 40px rgba(0,0,0,.25);font-family:Georgia,serif';
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><strong>${esc(title)}</strong><button id="extras-close" aria-label="Close">×</button></div><div id="extras-body">${bodyHtml}</div>`;
  document.body.append(el);
  el.querySelector('#extras-close').onclick = () => el.remove();
  return el;
}

export function mountExtrasPlus() {
  if (document.getElementById('extras-plus-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'extras-plus-bar';
  bar.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9998;display:flex;gap:6px;flex-wrap:wrap';
  const btn = (label, fn) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:7px 10px;border-radius:999px;border:1px solid rgba(43,33,24,.35);background:rgba(247,243,234,.92);cursor:pointer;font:13px Georgia,serif';
    b.onclick = fn;
    bar.append(b);
  };
  btn('Export notes', async () => { const n = await exportNotesMarkdown(); panel('Notes exported', `<p>${n} note(s) saved as folio-notes.md</p>`); });
  btn('Search all books', () => {
    const el = panel('Search all books', '<input id="extras-q" placeholder="Word or phrase…" style="width:100%;padding:8px;box-sizing:border-box"><div id="extras-results" style="margin-top:10px"></div>');
    const input = el.querySelector('#extras-q');
    input.focus();
    let timer;
    input.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const hits = await searchAllBooks(input.value);
        el.querySelector('#extras-results').innerHTML = hits.length
          ? hits.map((h) => `<p><strong>${esc(h.title)}</strong> · page ${h.page + 1}<br><span>${esc(h.snippet)}</span></p>`).join('')
          : '<p>No matches in books already read once.</p>';
      }, 250);
    };
  });
  btn('Focus', () => {
    document.body.classList.toggle('folio-focus');
    let style = document.getElementById('folio-focus-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'folio-focus-style';
      style.textContent = 'body.folio-focus header,body.folio-focus nav{opacity:0;pointer-events:none;transition:opacity .3s}';
      document.head.append(style);
    }
  });
  document.body.append(bar);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountExtrasPlus);
  else mountExtrasPlus();
}
