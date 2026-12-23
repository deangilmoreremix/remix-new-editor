/**
 * Recovery of an unfinished website read after a reload (VP-002), kept in IndexedDB.
 *
 *  - One record per signed-in user (the key is the Clerk user id); another user's record is never read.
 *  - It holds the job REFERENCE (website, mode, job id) and the owner's unsaved edits of the reviewed profile. No cookies, tokens or
 *    secrets: the server job (owner-scoped status route) stays the authority, so a recovered job id of a finished, cancelled or
 *    unknown job simply answers with its real state or 404 and the record is dropped.
 *  - `clearRecovery` runs when the user signs out (see useBusinessDiscovery) and when a read finishes or is cancelled.
 *  - Every call resolves and never throws: a browser without IndexedDB (private mode, tests) just recovers nothing.
 */

/** @typedef {{ownerId:string, website:string, mode:string, jobId:string, startedAt:string, draft?:any, updatedAt:string}} RecoveryRecord */

const DB = 'vp-discovery-recovery';
const STORE = 'sessions';

function open() {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'ownerId' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}

function tx(mode, run) {
  return open().then((db) => new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    try {
      const t = db.transaction(STORE, mode);
      const r = run(t.objectStore(STORE));
      t.oncomplete = () => { db.close(); resolve(r ? r.result : null); };
      t.onerror = t.onabort = () => { db.close(); resolve(null); };
    } catch { try { db.close(); } catch { /* ignore */ } resolve(null); }
  }));
}

const clean = (r) => {
  if (!r || typeof r.ownerId !== 'string' || !r.ownerId || typeof r.website !== 'string' || !r.website) return null;
  return {
    ownerId: r.ownerId, website: r.website.slice(0, 2048), mode: typeof r.mode === 'string' ? r.mode.slice(0, 30) : 'quick', jobId: typeof r.jobId === 'string' ? r.jobId.slice(0, 80) : '',
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : new Date().toISOString(), ...(r.draft && typeof r.draft === 'object' ? { draft: r.draft } : {}), updatedAt: new Date().toISOString(),
  };
};

/** Insert or update this user's record (the draft and the job id can arrive at different times, so fields merge). */
let queue = Promise.resolve();
const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => undefined); return run; };

export function saveRecovery(ownerId, patch) {
  if (!ownerId) return Promise.resolve();
  return serial(async () => {
    const had = await loadRecovery(ownerId);
    const next = clean({ ...(had || {}), ...patch, ownerId });
    if (next) await tx('readwrite', (s) => s.put(next));
  });
}

export async function loadRecovery(ownerId) {
  if (!ownerId) return null;
  const r = await tx('readonly', (s) => s.get(ownerId));
  return r && r.ownerId === ownerId ? r : null;
}

export function clearRecovery(ownerId) {
  if (!ownerId) return Promise.resolve();
  return serial(async () => { await tx('readwrite', (s) => s.delete(ownerId)); });
}

/** Forget a stored draft only (the job reference stays), e.g. after the profile was saved to a page. */
export function clearDraft(ownerId) {
  if (!ownerId) return Promise.resolve();
  return serial(async () => {
    const had = await loadRecovery(ownerId);
    if (!had) return;
    const { draft: _drop, ...rest } = had;
    await tx('readwrite', (s) => s.put({ ...rest, updatedAt: new Date().toISOString() }));
  });
}

/** A read ended: drop the job reference, and the whole record unless the owner still has unsaved edits in it. */
export function settleRecovery(ownerId) {
  if (!ownerId) return Promise.resolve();
  return serial(async () => {
    const had = await loadRecovery(ownerId);
    if (!had) return;
    if (had.draft) await tx('readwrite', (s) => s.put({ ...had, jobId: '', updatedAt: new Date().toISOString() }));
    else await tx('readwrite', (s) => s.delete(ownerId));
  });
}
