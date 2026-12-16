/**
 * Notification permission: Permissions API first, Notification.permission as the fallback.
 * Permission is only ever REQUESTED from a user gesture, and never again after the browser reports "denied"
 * (the browser would ignore it anyway, and repeated prompts annoy people).
 */

/** 'unsupported' | 'default' | 'granted' | 'denied' */
export function getPermission(env = globalThis) {
  if (!env || !('Notification' in env)) return 'unsupported';
  return env.Notification.permission || 'default';
}

/** True on iPhone/iPad Safari when not opened from the Home Screen (web push needs the installed web app there). */
export function needsHomeScreenInstall(env = globalThis) {
  const nav = env?.navigator;
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  const ios = /iPhone|iPad|iPod/i.test(ua) || (nav.platform === 'MacIntel' && Number(nav.maxTouchPoints) > 1);
  if (!ios) return false;
  const standalone = nav.standalone === true || !!env.matchMedia?.('(display-mode: standalone)')?.matches;
  return !standalone;
}

/** Calls `cb(state)` when the user changes the permission in the browser's own settings. Returns an unsubscribe function. */
export function watchPermission(cb, env = globalThis) {
  let status = null; let dead = false;
  const handler = () => { if (!dead) cb(getPermission(env)); };
  try {
    const q = env?.navigator?.permissions?.query?.({ name: 'notifications' });
    q?.then?.((s) => { if (dead) return; status = s; s.addEventListener?.('change', handler); }).catch?.(() => {});
  } catch { /* Permissions API not available: callers re-read on focus */ }
  return () => { dead = true; try { status?.removeEventListener?.('change', handler); } catch { /* ignore */ } };
}

/**
 * Ask for permission. Call this ONLY from a click/tap handler. Resolves to the new state; never prompts when the state
 * is already 'granted', 'denied' or 'unsupported'.
 */
export async function requestPermission(env = globalThis) {
  const now = getPermission(env);
  if (now !== 'default') return now;
  try {
    const result = await env.Notification.requestPermission();
    return result === 'granted' || result === 'denied' ? result : 'default';
  } catch { return getPermission(env); }
}

/** Plain-language help for the current state and browser. `null` when nothing needs fixing. */
export function permissionHelp(env = globalThis) {
  const state = getPermission(env);
  if (state === 'granted') return null;
  if (needsHomeScreenInstall(env)) return 'On iPhone and iPad, add this site to your Home Screen first (Share, then Add to Home Screen), open it from there, then turn notifications on.';
  if (state === 'unsupported') return 'This browser does not support desktop notifications. Alerts still appear inside the app.';
  if (state === 'default') return 'Turn on desktop notifications to be told about new activity when this tab is in the background.';
  const ua = String(env?.navigator?.userAgent || '');
  if (/Firefox/i.test(ua)) return 'Notifications are blocked. Click the permissions icon left of the address bar, clear "Blocked" for notifications, then reload.';
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) return 'Notifications are blocked. Open Safari Settings, then Websites, then Notifications, and set this site to Allow.';
  return 'Notifications are blocked. Click the lock icon left of the address bar, set Notifications to Allow, then reload.';
}
