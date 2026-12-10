// Full-screen studio mode. The router calls applyStudioFocus(page) on every navigation:
//   <html data-studio-focus="on">   the page is a working studio (see isFocusRoute)
//   <html data-studio-chrome="shown"> the user turned full screen off (remembered)
// CSS in styles/global.css hides the banner, top bar and side menu when focus is on and chrome is not shown.
import { isFocusRoute } from './studioRoutes.js';

const STORAGE_KEY = 'sv:studioFocus'; // 'off' = the user wants the app chrome back in studios

const root = () => (typeof document === 'undefined' ? null : document.documentElement);

// Kept in memory too, so the choice holds for this visit when storage is blocked (private mode, sandboxed frames).
let memoryPref = null;

export function readFullScreenPreference() {
  if (memoryPref !== null) return memoryPref;
  try { return localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { return true; }
}

export function setFullScreenPreference(on) {
  memoryPref = !!on;
  try { localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off'); } catch { /* storage blocked: the in-memory value above applies to this visit */ }
  syncChrome(on);
}

function syncChrome(on) {
  const el = root();
  if (!el) return;
  if (on) delete el.dataset.studioChrome; else el.dataset.studioChrome = 'shown';
  window.dispatchEvent(new CustomEvent('sv:chrome-changed', { detail: { fullScreen: on } }));
}

/** Marks the page as a studio (or not) and applies the saved full-screen choice. */
export function applyStudioFocus(page) {
  const el = root();
  if (!el) return;
  const focus = !!page && isFocusRoute(page);
  if (focus) el.dataset.studioFocus = 'on'; else delete el.dataset.studioFocus;
  const wantShown = !readFullScreenPreference();
  if (('studioChrome' in el.dataset) !== wantShown) syncChrome(!wantShown);
}

/**
 * Shows the app chrome for a while without changing the saved choice (guided tours point at the top bar and
 * side menu). Returns a function that puts full screen back if it is still wanted.
 */
export function showChromeTemporarily() {
  const el = root();
  if (!el || el.dataset.studioFocus !== 'on' || 'studioChrome' in el.dataset) return () => {};
  syncChrome(false);
  return () => {
    if (el.dataset.studioFocus === 'on' && readFullScreenPreference()) syncChrome(true);
  };
}

/** True when the chrome is hidden right now (the saved choice, unless a tour is showing it). */
export const isFullScreenNow = () => !!root() && !('studioChrome' in root().dataset);

/** Test helper: forget the in-memory choice. */
export const resetFullScreenMemory = () => { memoryPref = null; };
