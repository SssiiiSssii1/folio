// The page-turn sound: a real recording, kept in the app itself so it plays with no connection at all.
//
// Off until she turns it on (Settings, "Page-turn sound"), and it plays the moment a leaf is committed to going over,
// not when it lands, so the sound and the paper move together. The file is "Page Turn" by davidbain, CC0.

import { TURN_SOUND } from './page-turn.js';

const KEY = 'folio.sound.turn';
let el = null;
let last = 0;

/** Is the page-turn sound on? Off unless she has turned it on. */
export function turnSound() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setTurnSound(on) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {}
  if (on) warm();
}

/** The recording, loaded once and kept, so the first turn of a session is not the one that has to wait for it. */
export function warm() {
  if (!turnSound()) return;
  try {
    if (!el) {
      el = new Audio(TURN_SOUND);
      el.preload = 'auto';
      el.volume = 0.5;
    }
  } catch {}
}

/**
 * A leaf goes over. It used to play a recording of paper; she asked for that to go, because the sound arrived after the
 * page had already turned and read as a late noise rather than as the paper. Nothing plays now, and the calls are left
 * where the turn is committed so the place it belongs to is still marked in the code.
 */
export function playTurn() {
  return;
  if (!turnSound()) return;
  const now = Date.now();
  if (now - last < 90) return;
  last = now;
  try {
    if (!el) {
      el = new Audio(TURN_SOUND);
      el.preload = 'auto';
      el.volume = 0.5;
    }
    el.currentTime = 0;
    const p = el.play();
    if (p && p.catch) p.catch(() => {});
  } catch {}
}
