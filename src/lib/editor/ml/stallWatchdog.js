/**
 * "No sign of life for this long" timeout for the model workers. A download or synthesis that keeps reporting progress is never cut off;
 * one that goes quiet for `ms` is rejected with a message the person can act on (and `onStall` can abort the underlying fetch).
 * Dependency-free: it runs in workers and in tests.
 *
 *   await withStallTimeout((touch) => doWork(touch), { ms, message, onStall })
 */
export function withStallTimeout(run, { ms, message, onStall, setT = setTimeout, clearT = clearTimeout } = {}) {
  return new Promise((resolve, reject) => {
    let timer = null; let settled = false;
    const done = (fn, v) => { if (settled) return; settled = true; clearT(timer); fn(v); };
    const touch = () => {
      if (settled) return;
      clearT(timer);
      timer = setT(() => { try { onStall?.(); } catch { /* aborting is best effort */ } done(reject, new Error(message)); }, ms);
    };
    touch();
    Promise.resolve().then(() => run(touch)).then((v) => done(resolve, v), (e) => done(reject, e));
  });
}
