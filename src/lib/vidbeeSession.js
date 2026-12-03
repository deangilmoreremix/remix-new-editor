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
  let told = false;
  for (;;) {
    let res = null;
    try {
      res = await fetchImpl(`${base}/api/vidbee/session`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      if (now() >= deadline) throw new Error('SmartVidDownloader is taking too long to start. Try again in a couple of minutes.');
    }
    if (res && res.ok) return res;
    if (res && !WAKING.has(res.status)) {
      const body = await res.json().catch(() => ({}));
      const err = new Error(body.error || `SmartVidDownloader unavailable (${res.status})`);
      // 403 + upgrade: signed in but has not bought SmartVideo full access (the page offers the upgrade, not an error).
      if (res.status === 403 && body.upgrade === true) err.upgrade = true;
      throw err;
    }
    if (now() >= deadline) throw new Error('SmartVidDownloader is taking too long to start. Try again in a couple of minutes.');
    if (!told) { told = true; onWaiting(); }
    await sleep(stepMs);
  }
}
