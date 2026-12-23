import http from 'node:http'; import fs from 'node:fs'; import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const dir = new URL('.', import.meta.url).pathname;
// DEV-ONLY: throwaway Ed25519 keypair generated at startup, in memory. Private key never leaves this process.
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
const b64u = (b) => Buffer.from(b).toString('base64url');
const PM = 'http://localhost:4200';
function serve(port, routes) {
  http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'); const h = routes[url.pathname];
    if (!h) { res.writeHead(404); return res.end('nf'); }
    h(req, res);
  }).listen(port, '127.0.0.1', () => console.log('listening', port));
}
const file = (p, type) => (req, res) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(fs.readFileSync(dir + p)); };
serve(5600, {
  '/': file('index.html', 'text/html'), '/host.js': file('dist/host.js', 'text/javascript'),
  '/config': (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ publicKeyPem })); },
  '/token': (req, res) => { let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const { appId, origin, batchId } = JSON.parse(body);
    if (appId !== 'smartvid' || origin !== PM) { res.writeHead(403); return res.end('{}'); }
    const now = Math.floor(Date.now() / 1000);
    const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
    const claims = { iss: appId, aud: 'smartvideo-render-bridge', iat: now, exp: now + 600, jti: crypto.randomUUID(), batchId, origin, scope: ['render'] };
    const bodyB = b64u(JSON.stringify(claims));
    const sig = b64u(crypto.sign(null, Buffer.from(`${head}.${bodyB}`), privateKey));
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ token: `${head}.${bodyB}.${sig}`, expiresAt: (now + 600) * 1000 }));
  }); },
});
serve(5601, { '/': file('attacker.html', 'text/html') });
