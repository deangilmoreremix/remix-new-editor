// The gateway's side of the browser worker: asks it to render a page and hands back screenshots as buffers. Never throws for "the worker is not
// there" in a way that fails an audit; the audit treats a thrown error as "skip the browser layer and say so".
import http from 'node:http';

/** Returns async (url, { lighthousePages }) => result, or null when no worker address is configured. */
export function createBrowserClient({ url = process.env.BROWSER_WORKER_URL, timeoutMs = 240_000 } = {}) {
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

  const render = async (target, { lighthousePages = [] } = {}) => {
    const out = await call('POST', '/v1/render', { url: target, lighthousePages });
    const revive = (side) => (side ? { ...side, shots: side.shots.map(({ b64, ...s }) => ({ ...s, buffer: Buffer.from(b64, 'base64') })) } : undefined);
    return { ...out, desktop: revive(out.desktop), mobile: revive(out.mobile) };
  };
  render.health = () => call('GET', '/health');
  return render;
}
