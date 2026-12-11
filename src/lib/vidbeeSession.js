// Opens a SmartVidDownloader session at the gate. The gate runs on Beam and scales to zero when idle, so the first request
// after a quiet period can fail with 502/503/504 or a dropped connection while the container starts. Keep retrying for
// up to maxMs, telling the page once that it is starting, instead of showing an error on the person's first visit.
const WAKING = new Set([502, 503, 504]);
// `signal` (optional): once aborted (the page was left), no further attempt or wait is made and the call rejects, so a late
// retry cannot set the gate cookie after someone else's session has.

export async function openVidbeeSession({
  base,
  token,
  onWaiting = () => {},
  maxMs = 90000,
  stepMs = 3000,
  fetchImpl = fetch,
  signal,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = () => Date.now(),
} = {}) {
  const deadline = now() + maxMs;
  const tooLong = () => new Error('SmartVidDownloader is taking too long to start. Try again in a couple of minutes.');
  const stopIfAborted = () => {
    if (signal?.aborted) throw Object.assign(new Error('SmartVidDownloader session request was cancelled.'), { name: 'AbortError' });
  };
  // A request that never answers (a stalled gate or connection) must not outlive the deadline, or the page stays on
  // "Starting…" with no Retry. Each attempt gets what is left of the budget (at most 30 s, so a hung connection is retried),
  // and gives up even if the fetch ignores its abort signal.
  const bounded = (ms, run) => new Promise((resolve, reject) => {
    const ctrl = new AbortController();
    const onAbort = () => { ctrl.abort(); reject(new Error('aborted')); };
    const done = () => { clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); };
    const timer = setTimeout(() => { ctrl.abort(); reject(new Error('timeout')); }, Math.max(1, ms));
    signal?.addEventListener?.('abort', onAbort);
    Promise.resolve().then(() => run(ctrl.signal)).then(
      (v) => { done(); resolve(v); },
      (e) => { done(); reject(e); },
    );
  });
  let told = false;
  for (;;) {
    stopIfAborted();
    let res = null;
    try {
      // attemptSignal aborts on this attempt's time limit and whenever the caller's signal aborts.
      res = await bounded(Math.min(deadline - now(), 30000), (attemptSignal) => fetchImpl(`${base}/api/vidbee/session`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
        signal: attemptSignal,
      }));
    } catch {
      stopIfAborted();
      if (now() >= deadline) throw tooLong();
    }
    stopIfAborted();
    if (res && res.ok) return res;
    // Switched off on purpose (the gate's VIDBEE_DISABLED or Netlify's DOWNLOADER_DISABLED): a 503 that is not a cold start.
    const disabled = res?.status === 503 && res.headers?.get?.('x-smartvid-disabled') === '1';
    if (res && (disabled || !WAKING.has(res.status))) {
      const body = await bounded(Math.min(Math.max(deadline - now(), 1000), 10000), () => res.json()).catch(() => ({}));
      const err = new Error(body.error || (disabled ? 'SmartVidDownloader is switched off for now. Try again later.' : `SmartVidDownloader unavailable (${res.status})`));
      if (disabled) err.disabled = true;
      throw err;
    }
    if (now() >= deadline) throw tooLong();
    if (!told) { told = true; onWaiting(); }
    stopIfAborted();
    await sleep(stepMs);
  }
}
