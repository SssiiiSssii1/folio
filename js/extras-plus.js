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
  bar.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9998;display:flex;flex-direction:column-reverse;align-items:flex-start;gap:6px';
  const btn = (label, fn) => {
    const b = document.createElement('button');
    b.dataset.i18n = label;
    b.textContent = label;
    b.style.cssText = 'padding:7px 10px;border-radius:999px;border:1px solid rgba(43,33,24,.35);background:rgba(247,243,234,.92);cursor:pointer;font:13px Georgia,serif';
    b.onclick = fn;
    bar.append(b);
  };
  btn('exportNotes', async () => { const n = await exportNotesMarkdown(); panel('Notes exported', `<p>${n} note(s) saved as folio-notes.md</p>`); });
  btn('search', () => {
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
  btn('focus', () => {
    document.body.classList.toggle('folio-focus');
    let style = document.getElementById('folio-focus-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'folio-focus-style';
      style.textContent = 'body.folio-focus header,body.folio-focus nav,body.folio-focus #extras-plus-bar{opacity:.12;transition:opacity .3s}body.folio-focus #extras-plus-bar:hover{opacity:1}body.folio-focus::after{content:"Focus — press F or tap Focus again to exit";position:fixed;top:12px;left:50%;transform:translateX(-50%);background:rgba(43,33,24,.85);color:#f7f3ea;padding:6px 14px;border-radius:999px;font:13px Georgia,serif;z-index:10001}';
      document.head.append(style);
    }
  });
  const items = document.createElement('div');
  items.id = 'extras-items';
  items.style.cssText = 'display:none;flex-direction:column;align-items:flex-start;gap:6px';
  [...bar.children].forEach((c) => items.append(c));
  const toggle = document.createElement('button');
  toggle.textContent = '☰ Tools';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.style.cssText = 'padding:8px 14px;border-radius:999px;border:1px solid rgba(43,33,24,.35);background:rgba(247,243,234,.95);cursor:pointer;font:13px Georgia,serif;box-shadow:0 4px 16px rgba(0,0,0,.18)';
  toggle.onclick = () => {
    const open = items.style.display !== 'none';
    items.style.display = open ? 'none' : 'flex';
    toggle.setAttribute('aria-expanded', String(!open));
    toggle.textContent = open ? '☰ Tools' : '× Tools';
  };
  bar.append(items, toggle);
  document.body.append(bar);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountExtrasPlus);
  else mountExtrasPlus();
}

const STR = {
  en: { exportNotes: 'Export notes', search: 'Search all books', focus: 'Focus', cards: 'Flashcards', stats: 'Stats', night: 'Night paper', speak: 'Read aloud', backup: 'Backup now', lang: 'العربية', close: 'Close', noCards: 'No words due. Mark words while reading.', show: 'Show answer', again: 'Again', good: 'Good', easy: 'Easy', books: 'books', notes: 'notes', words: 'saved words', exported: 'Notes exported', noMatches: 'No matches in books already read once.' },
  ar: { exportNotes: 'تصدير الملاحظات', search: 'بحث في كل الكتب', focus: 'تركيز', cards: 'بطاقات مراجعة', stats: 'إحصائيات', night: 'ورق ليلي', speak: 'قراءة صوتية', backup: 'نسخة احتياطية', lang: 'English', close: 'إغلاق', noCards: 'لا كلمات مستحقة. علّم على كلمات أثناء القراءة.', show: 'إظهار الإجابة', again: 'مرة أخرى', good: 'جيد', easy: 'سهل', books: 'كتاب', notes: 'ملاحظة', words: 'كلمة محفوظة', exported: 'تم تصدير الملاحظات', noMatches: 'لا نتائج في الكتب التي قُرئت مرة.' },
};
let lang = localStorage.getItem('folio-lang') || (navigator.language?.startsWith('ar') ? 'ar' : 'en');
const t = (k) => STR[lang][k] || k;
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  localStorage.setItem('folio-lang', lang);
}

async function openCards() {
  const words = await store.allWords().catch(() => []);
  const due = dueWords(words);
  if (!due.length) return panel(t('cards'), `<p>${t('noCards')}</p>`);
  let i = 0;
  const show = () => {
    const w = due[i];
    if (!w) return panel(t('cards'), '<p>✓</p>');
    const el = panel(t('cards'), `<p style="font-size:28px;text-align:center">${esc(w.word || w.text || '')}</p><div id="card-a" style="text-align:center"></div><div style="display:flex;gap:6px;justify-content:center;margin-top:12px"><button id="card-show">${t('show')}</button></div>`);
    el.querySelector('#card-show').onclick = () => {
      el.querySelector('#card-a').innerHTML = `<p>${esc(w.meaning || w.translation || w.result || '')}</p><div style="display:flex;gap:6px;justify-content:center"><button data-g="1">${t('again')}</button><button data-g="3">${t('good')}</button><button data-g="5">${t('easy')}</button></div>`;
      el.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { reviewWord(w.id, +b.dataset.g); i += 1; show(); }; });
    };
  };
  show();
}

async function openStats() {
  const [books, notes, words] = await Promise.all([store.listBooks().catch(() => []), store.allNotes().catch(() => []), store.allWords().catch(() => [])]);
  panel(t('stats'), `<p>${books.length} ${t('books')} · ${notes.length} ${t('notes')} · ${words.length} ${t('words')}</p>` + books.map((b) => `<p><strong>${esc(b.title)}</strong> — ${b.pages || '?'} pp</p>`).join(''));
}

function speakSelection() {
  const text = String(getSelection()?.toString() || '').trim();
  if (!text) return panel(t('speak'), `<p>${lang === 'ar' ? 'حدد نصًا أولًا.' : 'Select some text first.'}</p>`);
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-EG' : 'en-US';
  speechSynthesis.speak(u);
}

async function backupNow() {
  const [books, notes, words] = await Promise.all([store.listBooks().catch(() => []), store.allNotes().catch(() => []), store.allWords().catch(() => [])]);
  download('folio-backup.json', JSON.stringify({ at: new Date().toISOString(), books, notes, words }, null, 2), 'application/json');
  localStorage.setItem('folio-last-backup', String(Date.now()));
}

function mountMore() {
  const bar = document.getElementById('extras-plus-bar');
  if (!bar || document.getElementById('extras-more')) return;
  const wrap = document.createElement('span');
  wrap.id = 'extras-more';
  wrap.style.cssText = 'display:flex;flex-direction:column;align-items:flex-start;gap:6px';
  const btn = (key, fn) => {
    const b = document.createElement('button');
    b.dataset.i18n = key;
    b.textContent = t(key);
    b.style.cssText = 'padding:7px 10px;border-radius:999px;border:1px solid rgba(43,33,24,.35);background:rgba(247,243,234,.92);cursor:pointer;font:13px Georgia,serif';
    b.onclick = fn;
    wrap.append(b);
    return b;
  };
  btn('cards', openCards);
  btn('stats', openStats);
  btn('speak', speakSelection);
  btn('backup', backupNow);
  btn('night', () => {
    document.body.classList.toggle('folio-night-paper');
    if (!document.getElementById('folio-night-style')) {
      const s = document.createElement('style');
      s.id = 'folio-night-style';
      s.textContent = 'body.folio-night-paper{filter:invert(.92) hue-rotate(180deg)}body.folio-night-paper img,body.folio-night-paper canvas{filter:invert(1) hue-rotate(180deg)}';
      document.head.append(s);
    }
  });
  const langBtn = btn('lang', () => {
    lang = lang === 'ar' ? 'en' : 'ar';
    applyLang();
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    langBtn.textContent = t('lang');
  });
  (document.getElementById('extras-items') || bar).append(wrap);
  applyLang();
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  const last = +localStorage.getItem('folio-last-backup') || 0;
  if (Date.now() - last > 7 * 86400000) setTimeout(() => panel(t('backup'), `<p>${lang === 'ar' ? 'مر أسبوع منذ آخر نسخة احتياطية.' : 'A week since your last backup.'}</p>`), 3000);
  addEventListener('keydown', (e) => {
    if (e.target.matches('input,textarea,[contenteditable]')) return;
    if (e.key === 'f') document.body.classList.toggle('folio-focus');
    if (e.key === 'n') document.body.classList.toggle('folio-night-paper');
    if (e.key === 'Escape') document.getElementById('extras-plus')?.remove();
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(mountMore, 50));
else setTimeout(mountMore, 50);

const UI_STR = {
  'All books': 'كل الكتب', 'Search your books': 'ابحث في كتبك', 'Arrange the shelf': 'ترتيب الرف',
  'About this book': 'عن هذا الكتاب', 'Light and room': 'الإضاءة والغرفة', 'Add books': 'إضافة كتب',
  'Settings': 'الإعدادات', 'Tools': 'الأدوات', 'Books from this device': 'كتب من هذا الجهاز',
  'A book from the web': 'كتاب من الويب', 'Free books to fetch': 'كتب مجانية', 'Add a whole folder': 'إضافة مجلد كامل',
  'Nothing here yet — fetch a free book, or drop one in.': 'لا شيء هنا بعد — اجلب كتابًا مجانيًا أو أسقط واحدًا.',
  'Back to the shelf': 'عودة إلى الرف', 'Contents and notes': 'المحتويات والملاحظات',
  'Search in this book': 'ابحث في هذا الكتاب', 'Type': 'الخط', 'Light': 'الإضاءة',
  'Bookmark this page': 'وضع علامة', 'More': 'المزيد', 'Next page': 'الصفحة التالية', 'Previous page': 'الصفحة السابقة',
  'Your notes': 'ملاحظاتك', 'Go on reading': 'تابع القراءة', 'Export library': 'تصدير المكتبة', 'Import library': 'استيراد المكتبة',
};
const UI_REV = Object.fromEntries(Object.entries(UI_STR).map(([en, ar]) => [ar, en]));
function localizeUi() {
  const map = lang === 'ar' ? UI_STR : UI_REV;
  document.querySelectorAll('button, a, h1, h2, h3, label, span, p').forEach((el) => {
    if (el.children.length) return;
    const text = el.textContent.trim();
    if (map[text]) el.textContent = map[text];
    const label = el.getAttribute?.('aria-label');
    if (label && map[label]) el.setAttribute('aria-label', map[label]);
    const title = el.getAttribute?.('title');
    if (title && map[title]) el.setAttribute('title', map[title]);
  });
}
const uiObserver = new MutationObserver(() => { if (lang === 'ar') localizeUi(); });
function startLocalize() {
  localizeUi();
  uiObserver.observe(document.body, { childList: true, subtree: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(startLocalize, 100));
else setTimeout(startLocalize, 100);
document.addEventListener('click', () => setTimeout(localizeUi, 300));
