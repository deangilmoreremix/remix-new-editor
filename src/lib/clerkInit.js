// Singleton Clerk instance — shared between the pre-router auth gate
// (router.js ensureStudioAccess) and every <ClerkProvider> in the app.
//
// By initialising and loading Clerk ONCE at app-start, window.Clerk is
// guaranteed to be set and loaded before the router checks authentication,
// eliminating the timing gap where waitForClerk() falls back to the Clerk
// *class* (which has no `.user`).
//
// If ClerkProvider has already set window.Clerk (e.g. user navigated from
// /signin to a studio page), ensureClerkLoaded will WAIT for that instance
// to finish loading rather than creating a duplicate.
import { Clerk } from '@clerk/clerk-js';
import { loadClerkUIScript } from '@clerk/shared/loadClerkJsScript';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

// clerk-js v6 ships without its prebuilt components (UserButton, SignIn, pricing table...).
// <ClerkProvider> fetches them from Clerk's CDN only when it loads Clerk itself; this module
// loads Clerk first, so it must pass them in or every mounted component throws
// "Clerk was not loaded with Ui components" (signed-in users lost their account menu).
// Same script and version ClerkProvider would use. Clerk only awaits it when a component is
// mounted, so a failed download leaves sign-in working, as before.
export function loadClerkUI(publishableKey = PUBLISHABLE_KEY, loadScript = loadClerkUIScript) {
  return loadScript({ publishableKey }).then(() => {
    const ctor = globalThis.__internal_ClerkUICtor;
    if (!ctor) throw new Error('Clerk UI did not load');
    return ctor;
  });
}

let clerkInstance = null;
let clerkLoadPromise = null;
let clerkLoadFailed = false;

export function getClerkInstance() {
  if (clerkInstance) return clerkInstance;
  if (clerkLoadFailed) return null;
  if (!PUBLISHABLE_KEY) {
    console.warn('[Clerk] VITE_CLERK_PUBLISHABLE_KEY is not set');
    return null;
  }
  clerkInstance = new Clerk(PUBLISHABLE_KEY);
  return clerkInstance;
}

export function isClerkReady() {
  return !!(clerkInstance && clerkInstance.loaded);
}

// Callbacks run whenever Clerk reports a signed-in user (sign-in in any form, or a session already active).
const signedInCallbacks = new Set();
const watchedClerks = new WeakSet();
function watchSignIns(clerk) {
  if (!signedInCallbacks.size || !clerk || typeof clerk.addListener !== 'function' || watchedClerks.has(clerk)) return;
  watchedClerks.add(clerk);
  clerk.addListener(({ user }) => {
    if (!user?.id) return;
    signedInCallbacks.forEach((fn) => { try { fn(user.id); } catch (err) { console.warn('[Clerk] sign-in callback failed:', err); } });
  });
}

/**
 * Runs `fn(userId)` each time Clerk reports a signed-in user (Clerk also reports an already active session when the
 * listener is added). Listens to the Clerk loaded through ensureClerkLoaded, or to one already loaded now.
 */
export function onClerkSignedIn(fn) {
  signedInCallbacks.add(fn);
  if (typeof window !== 'undefined' && window.Clerk?.loaded) watchSignIns(window.Clerk);
  return () => signedInCallbacks.delete(fn);
}

// Ensure the shared Clerk instance is created, loaded, and set on window.Clerk.
// Safe to call multiple times — returns the same promise.
//
// If window.Clerk is already set (by ClerkProvider's CDN loading) but not yet
// loaded, this waits for it rather than creating a duplicate instance.
export async function ensureClerkLoaded() {
  const clerk = await loadClerk();
  watchSignIns(clerk);
  return clerk;
}

async function loadClerk() {
  if (typeof window === 'undefined') return null;

  // Case 1: window.Clerk is already set (possibly by ClerkProvider's CDN load)
  const existing = window.Clerk;
  if (existing && existing.loaded) {
    clerkInstance = existing;
    return existing;
  }

  // Case 2: window.Clerk exists but isn't loaded yet — wait for it to finish.
  // This happens when ClerkProvider has started a CDN load in its effect but
  // hasn't completed yet.
  if (existing && !existing.loaded) {
    await new Promise((resolve) => {
      let resolved = false;
      const timer = setInterval(() => {
        if (existing.loaded) {
          clearInterval(timer);
          if (!resolved) { resolved = true; resolve(); }
        }
      }, 200);
      setTimeout(() => {
        if (!resolved) {
          resolved = true;
          clearInterval(timer);
          resolve();
        }
      }, 10000);
    });
    if (existing.loaded) {
      clerkInstance = existing;
      return existing;
    }
  }

  // Case 3: No existing instance on window.Clerk — create and load our own.
  const clerk = getClerkInstance();
  if (!clerk) return null;

  if (clerk.loaded) {
    window.Clerk = clerk;
    return clerk;
  }

  // Already loading — return the in-flight promise
  if (clerkLoadPromise) return clerkLoadPromise;

  // Set window.Clerk synchronously so any concurrent waiter (router.js)
  // sees the instance immediately, even before `load()` resolves.
  window.Clerk = clerk;

  clerkLoadPromise = clerk.load({ ui: { ClerkUI: loadClerkUI() } }).then(() => clerk).catch((err) => {
    console.error('[Clerk] Failed to load:', err);
    // Clean up the broken instance so <ClerkProvider> and other waiters
    // don't try to reuse an unloaded Clerk and trigger another CDN load.
    if (typeof window !== 'undefined' && window.Clerk === clerk) {
      window.Clerk = undefined;
    }
    clerkInstance = null;
    clerkLoadFailed = true;
    clerkLoadPromise = null;
    throw err;
  });

  return clerkLoadPromise;
}

/**
 * Call `onUser(clerk)` once, as soon as a signed-in SmartVid (Clerk) user is available: right away if there
 * already is one, otherwise when Clerk reports a sign-in. If Clerk cannot be loaded, retry a few times.
 * Returns a cancel function that removes the listener and any pending retry (call it when the page closes).
 */
export function whenClerkUser(onUser, { tries = 10, retryMs = 3000 } = {}) {
  const state = { done: false, stop: null, timer: null };
  const cancel = () => {
    state.done = true;
    if (typeof state.stop === 'function') state.stop();
    state.stop = null;
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
  };
  const fire = (clerk) => { if (state.done) return; cancel(); onUser(clerk); };
  const attempt = async (left) => {
    if (state.done) return;
    let clerk = null;
    try { clerk = (await ensureClerkLoaded()) || window.Clerk || null; } catch { clerk = null; }
    if (state.done) return;
    if (clerk?.user?.id) { fire(clerk); return; }
    if (clerk?.addListener) {
      state.stop = clerk.addListener(({ user }) => { if (user?.id) fire(clerk); });
      // Clerk may call the listener synchronously, before `state.stop` was set.
      if (state.done && typeof state.stop === 'function') { state.stop(); state.stop = null; }
      return;
    }
    if (left > 1) state.timer = setTimeout(() => attempt(left - 1), retryMs);
  };
  attempt(tries);
  return cancel;
}

export { Clerk };
