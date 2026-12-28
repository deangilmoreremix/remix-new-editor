// The SmartChat editor keeps its own session cookie on its own origin, so signing out of SmartVid has to end that one too, whether or
// not SmartChat is on screen. The editor's address is remembered in this browser when a session is opened; the next time Clerk reports
// nobody (or somebody else), on this page load or a later one, the editor is told to log that session out.

import { ensureClerkLoaded } from './clerkInit.js';

const KEY = 'sv_smartcut_session'; // {origin, user}
const watched = new WeakSet();
let pending = null;

function read() {
  try { return JSON.parse(globalThis.localStorage.getItem(KEY)); } catch { return null; }
}

/** `user` is Clerk's: an object, null when signed out, or undefined while Clerk is between the two. */
export function smartcutUserChanged(user) {
  const session = read();
  if (user === undefined || !session?.origin || session.user === user?.id) return pending ?? Promise.resolve();
  // keepalive: signing out reloads the page, which must not cancel this.
  pending ??= fetch(`${session.origin}/_gate/logout`, { method: 'POST', credentials: 'include', mode: 'no-cors', keepalive: true })
    .then(() => { if (read()?.user === session.user) globalThis.localStorage.removeItem(KEY); })
    .catch(() => { /* kept, so it is tried again */ })
    .finally(() => { pending = null; });
  return pending;
}

/** Follows Clerk, if this browser has an editor session to end. Safe to call again. */
export async function watchSmartcutSignOut() {
  if (!read()) return;
  try {
    const clerk = await ensureClerkLoaded();
    if (typeof clerk?.addListener !== 'function' || watched.has(clerk)) return;
    watched.add(clerk);
    clerk.addListener(({ user }) => { smartcutUserChanged(user); });
    if (clerk.loaded) smartcutUserChanged(clerk.user);
  } catch (err) {
    console.warn('[SmartChat] could not follow sign-out:', err?.message);
  }
}

export function rememberSmartcutSession(origin, user) {
  try { globalThis.localStorage.setItem(KEY, JSON.stringify({ origin, user })); } catch { /* private mode: nothing to remember it in */ }
  watchSmartcutSignOut();
}
