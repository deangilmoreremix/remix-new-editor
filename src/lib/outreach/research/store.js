// apps/video-outreach/src/lib/outreach/research/store.js
//
// The shared store of PUBLIC research results, one entry per business, kept in the browser and reused across campaigns (VO-C16, VO-B11).
// It holds only what was found on the business's own public pages; the link between a result and a person stays in the campaign's own draft.
// Bounded (oldest entries are dropped) and tolerant of blocked or full storage: a failed write simply means the next run fetches again.
import { browserStorage } from '../safeStorage.js';

export const STORE_KEY = 'outreach-research-cache-v1';
export const MAX_ENTRIES = 60;
const MAX_BYTES = 3_000_000;

export function createResearchStore(storage = browserStorage()) {
  let mem = null;
  const load = () => {
    if (mem) return mem;
    try { const v = JSON.parse(storage?.getItem(STORE_KEY) || 'null'); mem = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { mem = {}; }
    return mem;
  };
  const save = () => {
    try {
      let entries = Object.entries(mem || {}).sort((a, b) => String(b[1]?.fetchedAt).localeCompare(String(a[1]?.fetchedAt))).slice(0, MAX_ENTRIES);
      let json = JSON.stringify(Object.fromEntries(entries));
      while (json.length > MAX_BYTES && entries.length > 1) { entries = entries.slice(0, -1); json = JSON.stringify(Object.fromEntries(entries)); }
      mem = Object.fromEntries(entries);
      storage?.setItem(STORE_KEY, json);
      return true;
    } catch { return false; }
  };
  return {
    get: (key) => load()[key] || null,
    set: (key, value) => { load()[key] = value; save(); },
    delete: (key) => { delete load()[key]; save(); },
    keys: () => Object.keys(load()),
    clear: () => { mem = {}; try { storage?.removeItem(STORE_KEY); } catch { /* storage blocked: nothing to clear */ } },
  };
}
