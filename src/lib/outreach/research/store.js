// apps/video-outreach/src/lib/outreach/research/store.js
//
// The shared store of PUBLIC research results, one entry per business, kept in the browser and reused across campaigns (VO-C16, VO-B11).
// It holds only what was found on the business's own public pages; the link between a result and a person stays in the campaign's own draft.
// Bounded and tolerant of blocked or full storage: a failed write simply means the next run fetches again.
//
// Limits (measured, see the test "fits the largest campaign tier"): a quick profile is about 3 KB as stored, a complete-profile fixture about 4.5 KB,
// a deliberately over-stuffed one about 64 KB. MAX_ENTRIES is the largest campaign tier (500 contacts, MAX_CONTACTS in draft.js; one entry per
// business, so never more than that). MAX_BYTES keeps the whole store at about half of the ~5 MB a browser gives one origin, because the campaign
// draft and other studios share it: 500 typical profiles (about 1.5 MB) fit; very large profiles fit fewer and the oldest are dropped.
// What is dropped first: entries the CURRENT campaign does not point at (the `protect` option / method), oldest first; only then the campaign's own.
import { browserStorage } from '../safeStorage.js';

export const STORE_KEY = 'outreach-research-cache-v1';
export const MAX_ENTRIES = 500;
export const MAX_BYTES = 2_500_000; // real UTF-8 bytes of the saved JSON, not UTF-16 characters

/** UTF-8 size of a string (browser and tests). */
const byteLength = (s) => { try { return new TextEncoder().encode(s).length; } catch { return unescape(encodeURIComponent(s)).length; } };

/**
 * @param {Storage|null} storage
 * @param {{ protect?: (() => Iterable<string>) | Iterable<string> | null }} [opts] keys that are dropped last (the current campaign's business ids).
 *   A function is read on every save, so it follows the campaign as it changes. With nothing given the oldest entries are dropped first.
 */
export function createResearchStore(storage = browserStorage(), { protect = null } = {}) {
  let mem = null;
  let pinned = protect;
  const load = () => {
    if (mem) return mem;
    try { const v = JSON.parse(storage?.getItem(STORE_KEY) || 'null'); mem = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { mem = {}; }
    return mem;
  };
  const pinnedKeys = () => { try { return new Set(typeof pinned === 'function' ? pinned() : pinned || []); } catch { return new Set(); } };
  // `fresh` is the entry just written: it is always kept (an in-flight business must not be dropped the moment it is saved), then the campaign's own, then the rest newest first.
  // An entry that does not fit is skipped and the next one is tried, so one large entry never evicts many small ones that would fit.
  const save = (fresh = null) => {
    try {
      const keep = pinnedKeys();
      const rank = (k) => (k === fresh ? 2 : keep.has(k) ? 1 : 0);
      const ranked = Object.entries(mem || {}).map(([k, v]) => ({ k, v, pin: rank(k), at: String(v?.fetchedAt), n: byteLength(`${JSON.stringify(k)}:${JSON.stringify(v) ?? 'null'},`) }))
        .sort((a, b) => b.pin - a.pin || b.at.localeCompare(a.at));
      const kept = []; let bytes = 2; // the two braces; each entry adds its own text plus a comma, except the last (one comma is taken back below)
      for (const e of ranked) { if (kept.length >= MAX_ENTRIES) break; if (kept.length && bytes + e.n - 1 > MAX_BYTES) continue; kept.push(e); bytes += e.n; }
      mem = Object.fromEntries(kept.map((e) => [e.k, e.v]));
      storage?.setItem(STORE_KEY, JSON.stringify(mem));
      return true;
    } catch { return false; }
  };
  return {
    get: (key) => load()[key] || null,
    set: (key, value) => { load()[key] = value; save(key); },
    delete: (key) => { delete load()[key]; save(); },
    keys: () => Object.keys(load()),
    protect: (keys) => { pinned = keys; },
    clear: () => { mem = {}; try { storage?.removeItem(STORE_KEY); } catch { /* storage blocked: nothing to clear */ } },
  };
}
