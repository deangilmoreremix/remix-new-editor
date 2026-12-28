// The gateway's side of the browser worker: asks it to render a page and hands back screenshots as buffers. Never throws for "the worker is not
// there" in a way that fails an audit; the audit treats a thrown error as "skip the browser layer and say so".
import http from 'node:http';

/** Returns async (url, { lighthousePages }) => result, or null when no worker address is configured. */
/** The longest a render may wait for its turn, and the longest the request may then take. */
export const BROWSER_MAX_WAIT_MS = 215_000;
export const BROWSER_TIMEOUT_MS = 240_000;
/** How long an audit that uses the browser may run: the longest wait plus the longest render, and a minute to finish the report after either. */
export const BROWSER_AUDIT_LIMIT_MS = BROWSER_MAX_WAIT_MS + BROWSER_TIMEOUT_MS + 60_000;

export function createBrowserClient({ url = process.env.BROWSER_WORKER_URL, timeoutMs = BROWSER_TIMEOUT_MS, maxWaitMs = BROWSER_MAX_WAIT_MS } = {}) {
  if (!url) return null;
  const base = new URL(url);
  if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(base.hostname)) throw new Error('The browser worker must be on this machine.');

  const call = (method, path, body) => new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = http.request({ host: base.hostname.replace(/^\[|\]$/g, ''), port: base.port || 80, method, path, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ }
        if (res.statusCode === 200 && parsed) resolve(parsed);
        else reject(new Error(parsed && parsed.message ? parsed.message : `The browser worker answered ${res.statusCode}.`));
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('The browser worker took too long.')));
    req.on('error', (e) => reject(new Error(e.code === 'ECONNREFUSED' ? 'The browser worker is not running.' : e.message)));
    if (data) req.write(data);
    req.end();
  });

  // The worker renders one page at a time, and two audits can run together. So a render waits here for its turn, and only then is the request sent: the
  // timeout above covers the render itself, never the wait. The wait is capped (a worker job is limited to about 200 s, so one audit ahead always clears
  // inside it); past the cap the audit carries on without the browser layer and says so, instead of abandoning a request the worker would still run.
  let turn = Promise.resolve();
  const inTurn = (work) => {
    const mine = turn.then(() => work());
    turn = mine.catch(() => {});
    return mine;
  };
  const render = async (target, { lighthousePages = [] } = {}) => {
    const out = await new Promise((resolve, reject) => {
      let waiting = true;
      const timer = setTimeout(() => { if (waiting) { waiting = false; reject(new Error('The browser was busy with another audit for too long.')); } }, maxWaitMs);
      timer.unref?.();
      inTurn(async () => {
        clearTimeout(timer);
        if (!waiting) return null; // gave up while queued: nothing is sent
        waiting = false;
        return call('POST', '/v1/render', { url: target, lighthousePages });
      }).then(resolve, reject);
    });
    if (!out) throw new Error('The browser was busy with another audit for too long.');
    const revive = (side) => (side ? { ...side, shots: side.shots.map(({ b64, ...s }) => ({ ...s, buffer: Buffer.from(b64, 'base64') })) } : undefined);
    return { ...out, desktop: revive(out.desktop), mobile: revive(out.mobile) };
  };
  // A light speed-and-phone-layout probe of one page (used to compare competitors). It takes its turn in the same queue as the renders, and a short wait: a
  // probe that cannot get the browser soon is skipped, since the comparison does not need it.
  render.probe = async (target, { maxWait = 45_000, onStart, signal } = {}) => {
    const out = await new Promise((resolve, reject) => {
      let waiting = true;
      const giveUp = (msg) => { if (waiting) { waiting = false; clearTimeout(timer); signal && signal.removeEventListener('abort', onAbort); reject(new Error(msg)); } };
      const timer = setTimeout(() => giveUp('The browser was busy with another audit for too long.'), maxWait);
      timer.unref?.();
      const onAbort = () => giveUp('The audit was cancelled.');
      if (signal) { if (signal.aborted) return giveUp('The audit was cancelled.'); signal.addEventListener('abort', onAbort, { once: true }); }
      inTurn(async () => {
        clearTimeout(timer);
        signal && signal.removeEventListener('abort', onAbort);
        if (!waiting) return null; // gave up while queued (cancelled or waited too long): nothing is sent
        waiting = false;
        if (onStart) onStart();
        return call('POST', '/v1/probe', { url: target });
      }).then(resolve, reject);
    });
    if (!out) throw new Error('The browser was busy with another audit for too long.');
    return out;
  };
  render.probe.queues = true; // it waits its turn behind renders; callers time it from onStart, not from the call
  // A finished report page printed to PDF by the same browser. It takes its turn in the same queue and waits only briefly: a person is waiting for the file.
  render.pdf = async (html, { maxWait = 60_000, signal } = {}) => {
    const out = await new Promise((resolve, reject) => {
      let waiting = true;
      const giveUp = (msg) => { if (waiting) { waiting = false; clearTimeout(timer); signal && signal.removeEventListener('abort', onAbort); reject(new Error(msg)); } };
      const timer = setTimeout(() => giveUp('The browser was busy for too long.'), maxWait);
      timer.unref?.();
      const onAbort = () => giveUp('The request was cancelled.');
      if (signal) { if (signal.aborted) return giveUp('The request was cancelled.'); signal.addEventListener('abort', onAbort, { once: true }); }
      inTurn(async () => {
        clearTimeout(timer);
        signal && signal.removeEventListener('abort', onAbort);
        if (!waiting) return null;
        waiting = false;
        return call('POST', '/v1/pdf', { html: String(html) });
      }).then(resolve, reject);
    });
    if (!out || typeof out.pdf !== 'string') throw new Error('The browser did not return a PDF.');
    return Buffer.from(out.pdf, 'base64');
  };
  render.health = () => call('GET', '/health');
  return render;
}
