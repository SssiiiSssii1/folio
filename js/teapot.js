// The kettle: when she opens the app and it is four hours since a page was read, a small drawing of a teapot pours
// into a cup, once, and goes. It asks nothing of her, blocks nothing, and needs no connection: it is drawn here.

import { lastRead } from './reading.js';

const GAP = 4 * 60 * 60 * 1000; // four hours: how long is long enough to put the kettle on
const SHOWN_KEY = 'folio.kettle.shown'; // (so one long evening does not pour the same tea over and over)

/**
 * Should the kettle be on? Only when there is a page in the past to miss, and it was more than four hours ago, and
 * the pot has not already been out since that page was read.
 */
export function kettleDue(now = Date.now()) {
  const at = lastRead();
  if (!at) return false;
  if (now - at < GAP) return false;
  try {
    return (parseInt(localStorage.getItem(SHOWN_KEY), 10) || 0) < at;
  } catch {
    return true;
  }
}

const DRAWING = `<svg class="kettle-svg" viewBox="0 0 150 108" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="potGlaze" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f6efe0"/>
      <stop offset=".55" stop-color="#e6d8bd"/>
      <stop offset="1" stop-color="#c9b491"/>
    </linearGradient>
    <linearGradient id="teaFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#b0703a"/>
      <stop offset="1" stop-color="#8a4f22"/>
    </linearGradient>
  </defs>
  <!-- the table line -->
  <path d="M12 96 H138" stroke="#7a6242" stroke-width="1.2" opacity=".55" stroke-linecap="round"/>

  <!-- the pot: body, lid, handle, spout, tilted as it pours -->
  <g class="kettle-pot">
    <path d="M40 34 C40 24 52 18 64 18 C76 18 88 24 88 34 L86 66 C85 74 76 78 64 78 C52 78 43 74 42 66 Z" fill="url(#potGlaze)" stroke="#6b5940" stroke-width="1.4"/>
    <path d="M40 40 C30 34 24 26 22 18" fill="none" stroke="#6b5940" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M88 40 C98 34 104 26 106 18" fill="none" stroke="#6b5940" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M106 20 L118 26 C122 28 122 34 118 36 L107 38" fill="url(#potGlaze)" stroke="#6b5940" stroke-width="1.3"/>
    <ellipse cx="64" cy="18" rx="13" ry="3.4" fill="#efe3cb" stroke="#6b5940" stroke-width="1.2"/>
    <circle cx="64" cy="12.5" r="3" fill="#8a6a2a" stroke="#5b4325" stroke-width="1"/>
    <path d="M46 44 C46 58 50 68 56 73" fill="none" stroke="#fffdf6" stroke-width="2.6" opacity=".5" stroke-linecap="round"/>
    <!-- a band of lapis round the belly, the app's own blue -->
    <path d="M42 56 C52 60 76 60 87 56" fill="none" stroke="#1f3a68" stroke-width="1.6" opacity=".75"/>
  </g>

  <!-- the tea, from the spout to the cup -->
  <path class="kettle-stream" d="M120 34 C124 46 122 58 118 66" fill="none" stroke="#a2622c" stroke-width="2.6" stroke-linecap="round"/>

  <!-- the cup, and the tea rising in it -->
  <path d="M104 66 L132 66 L128 90 C127 94 109 94 108 90 Z" fill="#fbf7ec" stroke="#6b5940" stroke-width="1.3"/>
  <path class="kettle-tea" d="M107 82 L129 82 L128 90 C127 94 109 94 108 90 Z" fill="url(#teaFill)"/>
  <path d="M132 70 C138 71 138 79 131 80" fill="none" stroke="#6b5940" stroke-width="1.6"/>
  <ellipse cx="118" cy="66" rx="14" ry="3.2" fill="#fffdf6" stroke="#6b5940" stroke-width="1.2"/>

  <!-- the steam, two curls that come and go -->
  <g class="kettle-steam" fill="none" stroke="#8d877c" stroke-width="1.4" stroke-linecap="round">
    <path d="M112 58 C108 52 114 48 110 42"/>
    <path d="M124 56 C120 50 126 46 122 40"/>
  </g>
</svg>`;

/** Put the kettle on, if it is due: drawn small at the foot of the room, then gone. */
export function pourIfDue(app, now = Date.now()) {
  if (!kettleDue(now)) return false;
  try {
    localStorage.setItem(SHOWN_KEY, String(now));
  } catch {}
  const el = document.createElement('div');
  el.className = 'kettle';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'A pot of tea being poured');
  el.innerHTML = DRAWING;
  document.body.append(el);
  // (drawn, poured, and away: nothing to dismiss, nothing to answer)
  setTimeout(() => el.classList.add('going'), 5200);
  setTimeout(() => el.remove(), 6400);
  return true;
}
