// One user's editor, started by pool.mjs with `node --import tsx`. It is the upstream desktop server on a loopback port, answering
// only requests that carry this editor's secret: every user's code can reach loopback.
import { timingSafeEqual } from 'node:crypto';
import { closeSync, existsSync, readFileSync, writeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const GUARDED = new Set(['request', 'upgrade', 'connect']);

/** Refuses any request or upgrade on `server` without `x-sc-editor: <secret>`, whenever its listener was added. */
export function requireSecret(server, secret) {
  const expected = Buffer.from(secret);
  const emit = server.emit;
  server.emit = function guarded(event, ...args) {
    if (GUARDED.has(event)) {
      const [req, out] = args;
      const given = Buffer.from(String(req.headers['x-sc-editor'] ?? ''));
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        if (event === 'request') { req.resume(); out.writeHead(403).end(); }
        else out.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        return true;
      }
      delete req.headers['x-sc-editor']; // upstream proxies some requests to outside services
    }
    return emit.call(this, event, ...args);
  };
}

/**
 * Upstream's server-side agent calls its own /llm at `http://<the Host it was asked by>`, which here is the gate, with no session.
 * Those calls, and no others, are sent straight back to this editor with its secret.
 */
export function routeSelfCalls(port, secret, publicOrigin) {
  const prefix = `http://${new URL(publicOrigin).host}/llm/`;
  const loopback = `http://127.0.0.1:${port}`;
  const send = globalThis.fetch;
  globalThis.fetch = async function selfRouted(input, init) {
    let url = null;
    try { url = new URL(input instanceof Request ? input.url : input); } catch { /* fetch reports it */ }
    if (!url?.href.startsWith(prefix) || url.username || url.password) return send(input, init);
    const request = new Request(input, init);
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.set('origin', loopback);
    headers.set('x-sc-editor', secret);
    // Read whole, so that it is sent with its length. A redirect is refused: it could carry the secret elsewhere.
    const body = request.body ? await request.arrayBuffer() : undefined;
    return send(`${loopback}${url.pathname}${url.search}`,
      { method: request.method, headers, body, signal: request.signal, redirect: 'error' });
  };
}

if (process.env.SC_EDITOR_SECRET) {
  const { startEmbeddedServer } = await import('../desktop/embedded-server.ts');
  const { seedKeystore } = await import('../server/keystore.ts');
  const { parseEnvText } = await import('../server/env-text.ts');
  const { server, port } = await startEmbeddedServer(fileURLToPath(new URL('../dist', import.meta.url)));
  // Still the same turn of the event loop as listen(), so no request has been read yet.
  requireSecret(server, process.env.SC_EDITOR_SECRET);
  routeSelfCalls(port, process.env.SC_EDITOR_SECRET, process.env.OPENCHATCUT_EDITOR_URL);
  // Upstream's embedded server reads back only /app/.env.local, so the keys and settings this user saved are read here. Without
  // this they would be gone each time the editor stops for being idle.
  const saved = process.env.OPENCHATCUT_SETTINGS_FILE;
  if (saved && existsSync(saved)) seedKeystore(parseEnvText(readFileSync(saved, 'utf8')));
  writeSync(3, `${JSON.stringify({ port })}\n`);
  closeSync(3);
}
