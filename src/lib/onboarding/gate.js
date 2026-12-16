// src/lib/onboarding/gate.js
//
// When the app sends someone to the onboarding on its own: any signed-in person who has not FINISHED it, on whatever
// page they open first, once per browser session. "Skip" (leaving for the Academy) only hides it for the current
// session; it comes back next session until it is finished. The decision is a pure function so it can be tested for
// every combination; main.js supplies the facts.
export const SHOWN_KEY = 'smartvideo-onboarding-shown';   // set when they leave the onboarding (finish, Academy, skip)
export const RETURN_KEY = 'smartvideo-onboarding-return'; // the page they were trying to open

const NEVER = (page) => !page || page === 'onboarding' || page.startsWith('onboarding/') || page.startsWith('admin/');

/**
 * shouldOpenOnboarding({ page, isDev, hasClerk, shownThisSession, inIframe, forced }) -> boolean
 * Only says whether it is worth checking this person (the check itself needs their saved answers).
 */
export function shouldOpenOnboarding({ page, isDev = false, hasClerk = false, shownThisSession = false, inIframe = false, forced = false } = {}) {
  const p = String(page || '').split('?')[0];
  if (NEVER(p) || shownThisSession || inIframe) return false;
  if (isDev && !forced) return false; // the ?dev bypass has no account; `onbgate=1` turns the gate on for tests
  return hasClerk || forced;
}

/** Remembers the page they were heading to, so finishing without picking a studio can take them there. */
export function rememberReturnRoute(page, storage = globalThis.sessionStorage) {
  const p = String(page || '').split('?')[0];
  if (NEVER(p) || p === 'apps' || p === 'image') return;
  try { storage?.setItem(RETURN_KEY, p); } catch { /* storage blocked */ }
}

/** The remembered page (and forgets it). */
export function takeReturnRoute(storage = globalThis.sessionStorage) {
  try { const v = storage?.getItem(RETURN_KEY) || ''; storage?.removeItem(RETURN_KEY); return v; } catch { return ''; }
}
