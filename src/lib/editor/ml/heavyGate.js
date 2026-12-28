/** Dependency-free so mlClient.js can use it. */
const defaultMode = () => { try { return globalThis.localStorage?.getItem('remix.models.runMode') || 'performance'; } catch { return 'performance'; } };

/* ------------------------------------------------------------------ one heavy model at a time */

export const LOG_MAX = 200;

/**
 * The gate every heavy engine goes through. At most one heavy engine runs jobs at once; the others wait. When a different engine
 * starts, idle heavy engines are released (their worker is stopped, so the memory is freed; the files stay cached). In low-memory
 * mode the engine is released as soon as its own job ends too.
 */
export function createHeavyGate({ getMode = defaultMode, waitMs = 180_000 } = {}) {
  const active = new Map(); // client -> running jobs
  // The few long-lived engine objects that ever asked for a seat (one per engine, never one per job), so this set stays small by design.
  const clients = new Set();
  const waiters = [];
  const log = []; // newest LOG_MAX events: a long-lived tab must not grow this without bound
  const note = (e) => { log.push(e); if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX); };
  const peek = () => active.size;
  const tryWake = () => { for (let i = 0; i < waiters.length;) { const w = waiters[i]; if (!active.size || (active.size === 1 && active.has(w.client))) { waiters.splice(i, 1); w.go(); } else i += 1; } };
  return {
    register(client) { clients.add(client); return client; },
    log,
    get activeCount() { return peek(); },
    /** Every engine that has ever asked for a seat, and whether its model is in memory now. */
    states() { return [...clients].map((c) => ({ name: c.name, loaded: !!c.isLoaded?.() })); },
    get waiting() { return waiters.length; },
    async acquire(client) {
      clients.add(client);
      // A job that waits longer than this goes ahead anyway: a nested call between two engines must never deadlock.
      await new Promise((go) => { if (!active.size || (active.size === 1 && active.has(client))) go(); else { const w = { client, go }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); note({ at: Date.now(), event: 'gate-timeout', engine: client.name }); go(); } }, waitMs); } });
      for (const c of clients) if (c !== client && !active.has(c) && c.isLoaded?.()) { c.release(); note({ at: Date.now(), event: 'released-idle', engine: c.name }); }
      active.set(client, (active.get(client) || 0) + 1);
      note({ at: Date.now(), event: 'start', engine: client.name, running: active.size });
      return () => {
        const n = (active.get(client) || 1) - 1;
        if (n) active.set(client, n); else active.delete(client);
        if (!n && getMode() === 'low-memory' && client.isLoaded?.()) { client.release(); note({ at: Date.now(), event: 'released-after-job', engine: client.name }); }
        tryWake();
      };
    },
  };
}


/** The one gate the voice engines share (worker engines in mlClient.js and the main-thread Kokoro manager in localSpeech.js). */
// One gate per page, even if a build tool loads this file twice.
export const heavyGate = (globalThis.__heavyGate ??= createHeavyGate());
