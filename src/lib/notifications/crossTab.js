/**
 * Same-origin tab sync over BroadcastChannel: read/unread/archive state, unread counts, preference changes, and
 * "only one tab shows this event" (claim). Falls back to a no-op channel where BroadcastChannel does not exist
 * (then every tab acts on its own, as before). Different devices sync through the server, not here.
 */
export const CHANNEL = 'sv-notifications';

export function createCrossTab({ env = globalThis, name = CHANNEL, claimWaitMs = 40 } = {}) {
  const tabId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const listeners = new Set(); const claims = new Map(); // event id -> lowest tab id that claimed it
  let ch = null;
  try { if (typeof env?.BroadcastChannel === 'function') ch = new env.BroadcastChannel(name); } catch { ch = null; }
  const handle = (e) => {
    const m = e?.data;
    if (!m || typeof m !== 'object' || m.from === tabId) return;
    if (m.t === 'claim') { const cur = claims.get(m.id); if (cur === undefined || m.from < cur) claims.set(m.id, m.from); return; }
    listeners.forEach((fn) => { try { fn(m); } catch { /* one bad listener never blocks the rest */ } });
  };
  if (ch) ch.onmessage = handle;
  const post = (msg) => { try { ch?.postMessage({ ...msg, from: tabId }); } catch { /* closed */ } };
  /**
   * Resolves true for exactly one tab per event id (the one with the lowest id among tabs that ask within `claimWaitMs`).
   * Without BroadcastChannel it always resolves true.
   */
  async function claim(id) {
    if (!ch) return true;
    const key = String(id);
    const cur = claims.get(key);
    if (cur === undefined || tabId < cur) claims.set(key, tabId);
    post({ t: 'claim', id: key });
    await new Promise((r) => setTimeout(r, claimWaitMs));
    const won = claims.get(key) === tabId;
    if (claims.size > 500) claims.delete(claims.keys().next().value);
    return won;
  }
  return {
    tabId, claim, post,
    /** Tell the other tabs something changed: { t: 'read'|'unread'|'archive'|'delete'|'count'|'prefs'|'dismiss', ... } */
    onMessage(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    close() { try { ch?.close(); } catch { /* ignore */ } listeners.clear(); },
    get supported() { return !!ch; },
  };
}
