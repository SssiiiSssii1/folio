// A Goodreads shelf, brought in from the file Goodreads gives you: a CSV, read here, on the device, with nothing
// sent anywhere. What it carries is put where Folio keeps the same thing — the shelf a book is on, the stars she gave
// it, the day she finished it — and only for the books she already has: a CSV cannot bring a book's pages with it.
//
// The file's columns (Goodreads' own export): Title, Author, ISBN, My Rating, Date Read, Date Added, Exclusive Shelf,
// Bookshelves, Number of Pages, My Review. The ones Folio uses are the title and author (to find the book on the
// shelf), My Rating (1-5, 0 for none), Date Read, and Exclusive Shelf (read / currently-reading / to-read).

/** A CSV into rows of fields: quotes, doubled quotes, commas and newlines inside quotes, a BOM, CRLF. */
export function parseCsv(text) {
  const out = [];
  let row = [];
  let field = '';
  let quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((f) => f.length)) out.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.length)) out.push(row);
  return out;
}

/** The rows of a Goodreads export as what Folio can use: [{ title, author, rating, shelf, readAt, addedAt }]. */
export function readExport(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const at = (...names) => {
    for (const n of names) {
      const i = head.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  };
  const c = {
    title: at('title'),
    author: at('author'),
    rating: at('my rating'),
    shelf: at('exclusive shelf'),
    read: at('date read'),
    added: at('date added'),
    pages: at('number of pages'),
  };
  if (c.title < 0) return [];
  // (a day read is a day, not an instant: kept at noon of that day so that no time zone can move it to another)
  const date = (v) => {
    const said = String(v || '').trim();
    const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(said);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
    const t = Date.parse(said);
    return Number.isFinite(t) ? t : 0;
  };
  const out = [];
  for (const r of rows.slice(1)) {
    const title = (r[c.title] || '').trim();
    if (!title) continue;
    const shelf = c.shelf >= 0 ? (r[c.shelf] || '').trim().toLowerCase() : '';
    out.push({
      title,
      author: (c.author >= 0 && r[c.author]) || '',
      rating: c.rating >= 0 ? Math.max(0, Math.min(5, parseInt(r[c.rating], 10) || 0)) : 0,
      shelf: shelf === 'currently-reading' ? 'reading' : shelf === 'to-read' ? 'want' : shelf === 'read' ? 'read' : '',
      readAt: c.read >= 0 ? date(r[c.read]) : 0,
      addedAt: c.added >= 0 ? date(r[c.added]) : 0,
      pages: c.pages >= 0 ? parseInt(r[c.pages], 10) || 0 : 0,
    });
  }
  return out;
}

const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(?:the|a|an|der|die|das|le|la|les|el|los|las|il|lo)\s+/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const surname = (a) => {
  const first = String(a || '').split(/\s*(?:;|&|,|\band\b)\s*/)[0].trim();
  const words = first.replace(/\s+/g, ' ').split(' ').filter(Boolean);
  return words.length ? fold(words[words.length - 1]) : '';
};

/**
 * Which books on the shelf a row stands for. The title first, with the author's surname as the tie-break; a title
 * that is the same and an author who is the same is the same book, whatever the punctuation or the accents.
 * → { meta, how } or null.
 */
export function findBook(row, metas) {
  const t = fold(row.title);
  if (!t) return null;
  const want = surname(row.author);
  const byTitle = metas.filter((m) => fold(m.title) === t);
  if (byTitle.length === 1) return { meta: byTitle[0], how: 'title' };
  if (byTitle.length > 1) {
    const same = byTitle.find((m) => surname(m.author) === want);
    return { meta: same || byTitle[0], how: same ? 'title and author' : 'title' };
  }
  // a title with a subtitle, or the other way round
  const near = metas.filter((m) => {
    const mt = fold(m.title);
    return mt && (mt.startsWith(t + ' ') || t.startsWith(mt + ' ')) && (!want || surname(m.author) === want);
  });
  if (near.length === 1) return { meta: near[0], how: 'title, in part' };
  return null;
}

/**
 * What to write on each book: the shelf it is on, the stars, the day it was finished. Nothing of hers that is
 * already there is thrown away: a rating Folio did not have is taken, one it has is kept, and a book she has marked
 * read by hand is not put back on the shelf the file says.
 */
export function planImport(rows, metas) {
  const plan = [];
  const missing = [];
  const seen = new Set();
  for (const row of rows) {
    const hit = findBook(row, metas);
    if (!hit || seen.has(hit.meta.id)) {
      if (!hit) missing.push(row);
      continue;
    }
    seen.add(hit.meta.id);
    const meta = hit.meta;
    const patch = {};
    if (row.shelf && !meta.status) patch.status = row.shelf;
    if (row.rating && !meta.rating) patch.rating = row.rating;
    if (row.readAt && !meta.finishedAt && row.shelf === 'read') patch.finishedAt = row.readAt;
    if (row.addedAt && !meta.addedAt) patch.addedAt = row.addedAt;
    if (Object.keys(patch).length) plan.push({ meta, patch, how: hit.how, row });
    else plan.push({ meta, patch: null, how: hit.how, row });
  }
  return { plan, missing };
}
