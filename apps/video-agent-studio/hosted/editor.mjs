// One user's editor, started by pool.mjs with `node --import tsx`. It is the upstream desktop server on a loopback port, answering
// only requests that carry this editor's secret: every user's code can reach loopback.
import { timingSafeEqual } from 'node:crypto';
import { closeSync, writeSync } from 'node:fs';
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

if (process.env.SC_EDITOR_SECRET) {
  const { startEmbeddedServer } = await import('../desktop/embedded-server.ts');
  const { server, port } = await startEmbeddedServer(fileURLToPath(new URL('../dist', import.meta.url)));
  // Still the same turn of the event loop as listen(), so no request has been read yet.
  requireSecret(server, process.env.SC_EDITOR_SECRET);
  writeSync(3, `${JSON.stringify({ port })}\n`);
  closeSync(3);
}
