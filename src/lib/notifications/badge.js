/**
 * Unread badge: the installed-app icon badge (Badging API) where supported, and always a "(n) " document-title prefix
 * so there is a fallback everywhere. Never throws.
 */
const PREFIX = /^\(\d+\+?\)\s/;

export function setBadge(count, env = globalThis) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  try {
    const nav = env?.navigator;
    if (n > 0 && typeof nav?.setAppBadge === 'function') nav.setAppBadge(n).catch?.(() => {});
    else if (n === 0 && typeof nav?.clearAppBadge === 'function') nav.clearAppBadge().catch?.(() => {});
  } catch { /* unsupported or not installed */ }
  try {
    const doc = env?.document;
    if (doc) { const base = String(doc.title || '').replace(PREFIX, ''); doc.title = n > 0 ? `(${n > 99 ? '99+' : n}) ${base}` : base; }
  } catch { /* no document */ }
  return n;
}
