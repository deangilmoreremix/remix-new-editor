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
  return { get: (k) => withTimeout(m.get(k)), set: (k, v) => withTimeout(m.set(k, v)), del: (k) => withTimeout(m.del(k)) };
}

export function createOfflineQueue({ kv = null, onQueued = null } = {}) {
  let store = kv;
  const kvp = async () => { store = store || await defaultKv(); return store; };
  const key = (userId) => `${PREFIX}${userId}`;
  const read = async (userId) => { try { const s = await kvp(); const v = await s.get(key(userId)); return Array.isArray(v) ? v : []; } catch { return []; } };
  const write = async (userId, ops) => { try { const s = await kvp(); await s.set(key(userId), ops.slice(-MAX_OPS)); return true; } catch { return false; } };
  return {
    /** op: { id, kind: 'read'|'unread'|'archive'|'restore'|'delete'|'emit', ids?, payload? } */
    async enqueue(userId, op) {
      if (!userId || !op?.id) return false;
      const ops = await read(userId);
      if (ops.some((o) => o.id === op.id)) return true;
      ops.push({ ...op, at: Date.now() });
      const ok = await write(userId, ops);
      if (ok) { try { onQueued?.(); } catch { /* ignore */ } }
      return ok;
    },
    async size(userId) { return userId ? (await read(userId)).length : 0; },
    /**
     * Run each queued op through `run(op)` in order. An op that throws stops the drain and stays queued (with everything after it).
     * Returns { done, left }.
     */
    async drain(userId, run) {
      if (!userId) return { done: 0, left: 0 };
      const ops = await read(userId);
      let done = 0;
      for (const op of ops) {
        try { await run(op); done += 1; } catch { break; }
      }
      const rest = ops.slice(done);
      await write(userId, rest);
      return { done, left: rest.length };
    },
    async clear(userId) { try { const s = await kvp(); await s.del(key(userId)); } catch { /* ignore */ } },
  };
}
