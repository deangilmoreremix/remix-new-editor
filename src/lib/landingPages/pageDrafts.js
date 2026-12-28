// Video Pages: a local draft per page (recover edits after a refresh or crash) and a short version history
// (restore an earlier save). Both live in this browser's IndexedDB; nothing is uploaded.
//
// The store is injected so tests need no browser: it only needs get(key), set(key, value) and del(key).
import { get as idbGet, set as idbSet, del as idbDel, createStore } from 'idb-keyval';

export const MAX_REVISIONS = 20;
// A page's config can carry large inline data; a snapshot over this is skipped rather than filling the device.
export const MAX_SNAPSHOT_BYTES = 1_500_000;

const draftKey = (id) => `draft:${id}`;
const revKey = (id) => `rev:${id}`;

let defaultStore = null;
const idbKv = () => {
  if (!defaultStore) {
    const store = createStore('smartvideo-page-drafts', 'drafts');
    defaultStore = { get: (k) => idbGet(k, store), set: (k, v) => idbSet(k, v, store), del: (k) => idbDel(k, store) };
  }
  return defaultStore;
};

const snapshotOf = ({ title, config }) => JSON.stringify({ title: String(title ?? ''), config });

export function createPageDrafts(kv, now = () => Date.now()) {
  const store = () => kv || idbKv();
  // Every call swallows storage errors (private window, quota, blocked site data): editing never depends on it.
  const safe = async (fn, fallback) => { try { return await fn(); } catch { return fallback; } };

  return {
    saveDraft: (id, { title, config }) => safe(async () => {
      if (!id) return false;
      const snap = snapshotOf({ title, config });
      if (snap.length > MAX_SNAPSHOT_BYTES) return false;
      await store().set(draftKey(id), { savedAt: now(), title: String(title ?? ''), config });
      return true;
    }, false),
    loadDraft: (id) => safe(async () => (id ? (await store().get(draftKey(id))) || null : null), null),
    clearDraft: (id) => safe(async () => { if (id) await store().del(draftKey(id)); return true; }, false),

    // Record a saved state. Identical to the newest one: skipped. Oldest beyond MAX_REVISIONS: dropped.
    pushRevision: (id, { title, config }, label = 'Saved') => safe(async () => {
      if (!id) return false;
      const snap = snapshotOf({ title, config });
      if (snap.length > MAX_SNAPSHOT_BYTES) return false;
      const list = (await store().get(revKey(id))) || [];
      const newest = list[0];
      if (newest && snapshotOf(newest) === snap) return false;
      const next = [{ at: now(), label, title: String(title ?? ''), config }, ...list].slice(0, MAX_REVISIONS);
      await store().set(revKey(id), next);
      return true;
    }, false),
    listRevisions: (id) => safe(async () => (id ? (await store().get(revKey(id))) || [] : []), []),
    clearRevisions: (id) => safe(async () => { if (id) await store().del(revKey(id)); return true; }, false),
  };
}

// Is the local draft worth offering? Only when it is newer than the saved page and actually different.
export function draftIsNewer(draft, page) {
  if (!draft || !draft.config) return false;
  const saved = Date.parse(page?.updated_at || '') || 0;
  if (!(draft.savedAt > saved)) return false;
  return snapshotOf({ title: draft.title, config: draft.config }) !== snapshotOf({ title: page?.title, config: page?.config });
}

export const pageDrafts = createPageDrafts();
