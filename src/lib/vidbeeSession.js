// Opens a SmartVidDownloader session at the gate. The gate runs on Beam and scales to zero when idle, so the first request
// after a quiet period can fail with 502/503/504 or a dropped connection while the container starts. Keep retrying for
// up to maxMs, telling the page once that it is starting, instead of showing an error on the person's first visit.
const WAKING = new Set([502, 503, 504]);

export async function openVidbeeSession({
  base,
  token,
  onWaiting = () => {},
  maxMs = 90000,
  stepMs = 3000,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = () => Date.now(),
} = {}) {
  const deadline = now() + maxMs;
  const tooLong = () => new Error('SmartVidDownloader is taking too long to start. Try again in a couple of minutes.');
  // A request that never answers (a stalled gate or connection) must not outlive the deadline, or the page stays on
  // "Starting…" with no Retry. Each attempt gets what is left of the budget (at most 30 s, so a hung connection is retried),
  // and gives up even if the fetch ignores its abort signal.
  const bounded = (ms, run) => new Promise((resolve, reject) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => { ctrl.abort(); reject(new Error('timeout')); }, Math.max(1, ms));
    Promise.resolve().then(() => run(ctrl.signal)).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
  let told = false;
  for (;;) {
    let res = null;
    try {
      res = await bounded(Math.min(deadline - now(), 30000), (signal) => fetchImpl(`${base}/api/vidbee/session`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
        signal,
      }));
    } catch {
      if (now() >= deadline) throw tooLong();
    }
    if (res && res.ok) return res;
    if (res && !WAKING.has(res.status)) {
      const body = await bounded(Math.min(Math.max(deadline - now(), 1000), 10000), () => res.json()).catch(() => ({}));
      const err = new Error(body.error || `SmartVidDownloader unavailable (${res.status})`);
      // 403 + upgrade: signed in but has not bought SmartVideo full access (the page offers the upgrade, not an error).
      if (res.status === 403 && body.upgrade === true) err.upgrade = true;
      throw err;
    }
    if (now() >= deadline) throw tooLong();
    if (!told) { told = true; onWaiting(); }
    await sleep(stepMs);
  }
}
