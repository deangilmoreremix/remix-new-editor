/**
 * The random id a browser keeps for ONE visit of one page (sessionStorage, so a reload is the same visit and a new tab or a later
 * day is a new one). No cookie, no fingerprint, never tied to a person: it is what "unique visitors" counts.
 */
const make = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.slice(0, 24).padEnd(8, '0');

export function visitSession(pageId, storage = globalThis.sessionStorage) {
  const key = `vp-s-${String(pageId).slice(0, 40)}`;
  try {
    const cur = storage?.getItem(key);
    if (cur && /^[A-Za-z0-9_-]{6,40}$/.test(cur)) return cur;
    const fresh = make();
    storage?.setItem(key, fresh);
    return fresh;
  } catch {
    return make();
  }
}
