/**
 * Offline queue in IndexedDB (idb-keyval). Holds notification changes that could not reach the server (mark read,
 * archive, delete, an event to record) and replays them when the connection returns. Supabase stays the source of
 * truth: the queue only remembers what the person did while offline. Scoped per signed-in user and cleared on sign-out,
 * so one account never replays another's changes. Replays are idempotent: operations have an id, and "emit" operations
 * carry the dedupe key the server uses.
 */
const PREFIX = 'sv-notify-queue:';
const MAX_OPS = 200;

// A browser whose IndexedDB never answers (some private modes) must not hang the app: every storage call gives up after a few seconds.
const withTimeout = (p, ms = 4000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('storage timeout')), ms))]);

async function defaultKv() {
  const m = await import('idb-keyval');
  return {
    get: (k) => withTimeout(m.get(k)), set: (k, v) => withTimeout(m.set(k, v)), del: (k) => withTimeout(m.del(k)),
    // idb-keyval's update() reads and writes inside ONE IndexedDB transaction, so tabs cannot overwrite each other's changes.
    update: (k, fn) => withTimeout(m.update(k, fn)),
  };
}

export function createOfflineQueue({ kv = null, onQueued = null } = {}) {
  let store = kv;
  const kvp = async () => { store = store || await defaultKv(); return store; };
  const key = (userId) => `${PREFIX}${userId}`;
  const read = async (userId) => { try { const s = await kvp(); const v = await s.get(key(userId)); return Array.isArray(v) ? v : []; } catch { return []; } };

  // Every change to the stored list goes through here as ONE read-modify-write, never get() then set() with a gap between them:
  // two changes queued together, or one queued while a replay is running, can no longer overwrite each other. A store with an
  // atomic update() (IndexedDB) is safe across tabs too; any other store is serialised within this tab.
  let chain = Promise.resolve();
  async function atomic(userId, fn) {
    const s = await kvp(); const k = key(userId);
    const apply = (v) => fn(Array.isArray(v) ? v : []);
    if (typeof s.update === 'function') { await s.update(k, apply); return; }
    const run = chain.then(async () => { await s.set(k, apply(await s.get(k))); });
    chain = run.catch(() => {});
    await run;
  }

  return {
    /** op: { id, kind: 'read'|'unread'|'archive'|'restore'|'delete'|'emit', ids?, payload? } */
    async enqueue(userId, op) {
      if (!userId || !op?.id) return false;
      let added = false;
      try {
        await atomic(userId, (ops) => {
          if (ops.some((o) => o.id === op.id)) return ops;
          added = true;
          return [...ops, { ...op, at: Date.now() }].slice(-MAX_OPS);
        });
      } catch { return false; }
      if (added) { try { onQueued?.(); } catch { /* ignore */ } }
      return true;
    },
    async size(userId) { return userId ? (await read(userId)).length : 0; },
    /**
     * Run each queued op through `run(op)` in order. An op that throws stops the drain and stays queued (with everything after it).
     * Only the ops that actually finished are removed (by id), so anything queued while the replay was running is kept.
     * Replays are idempotent (read/archive/delete repeat harmlessly, emitted events carry a dedupe key), so two tabs
     * replaying the same op is safe. Returns { done, left }.
     */
    async drain(userId, run) {
      if (!userId) return { done: 0, left: 0 };
      const snapshot = await read(userId);
      const finished = new Set();
      for (const op of snapshot) {
        try { await run(op); finished.add(op.id); } catch { break; }
      }
      let left = snapshot.length - finished.size;
      if (finished.size) {
        try { await atomic(userId, (ops) => { const rest = ops.filter((o) => !finished.has(o.id)); left = rest.length; return rest; }); } catch { /* they stay queued and replay harmlessly */ }
      }
      return { done: finished.size, left };
    },
    async clear(userId) { try { const s = await kvp(); await s.del(key(userId)); } catch { /* ignore */ } },
  };
}
