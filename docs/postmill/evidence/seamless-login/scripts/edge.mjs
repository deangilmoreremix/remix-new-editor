// Local stand-in for the all-in-one image's nginx (docker/nginx.prod.conf), but with TLS and the SSO broker mounted at /sso.
//   /sso/*  -> broker :5610     /api/* -> backend :3600 (prefix stripped)     /.well-known/postmill-identity -> backend
//   everything else -> Next.js :4600.  WebSocket upgrades are piped through.
import https from 'node:https'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
const opts = { key: fs.readFileSync('/tmp/pm-e2e/run/key.pem'), cert: fs.readFileSync('/tmp/pm-e2e/run/cert.pem') }
const route = (url) => {
  if (url === '/sso' || url.startsWith('/sso/') || url.startsWith('/sso?')) return { port: 5610, path: url }
  if (url.startsWith('/api/')) return { port: 3600, path: url.slice(4) }
  if (url.startsWith('/socket.io')) return { port: 3600, path: url }
  if (url.startsWith('/.well-known/postmill-identity')) return { port: 3600, path: url }
  return { port: 4600, path: url }
}
const server = https.createServer(opts, (req, res) => {
  const r = route(req.url)
  const headers = { ...req.headers, 'x-forwarded-proto': 'https', 'x-forwarded-for': req.socket.remoteAddress }
  const p = http.request({ host: '127.0.0.1', port: r.port, path: r.path, method: req.method, headers }, (pr) => { res.writeHead(pr.statusCode, pr.headers); pr.pipe(res) })
  p.on('error', (e) => { res.writeHead(502); res.end('edge: ' + e.message) })
  req.pipe(p)
})
server.on('upgrade', (req, socket, head) => {
  const r = route(req.url)
  const up = net.connect(r.port, '127.0.0.1', () => {
    up.write(`${req.method} ${r.path} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n')
    if (head?.length) up.write(head)
    socket.pipe(up).pipe(socket)
  })
  up.on('error', () => socket.destroy()); socket.on('error', () => up.destroy())
})
server.listen(5601, '127.0.0.1', () => console.log('edge https on 5601'))
// API on its own origin (api.social.smartvid.test:5605 -> backend :3600, no path prefix). Needed because the AI Designer's socket.io
// client builds io(`${backendUrl}/ai-designer`): behind a `/api` prefix the namespace becomes "/api/ai-designer" and the server answers "Invalid namespace".
const api = https.createServer(opts, (req, res) => {
  const p = http.request({ host: '127.0.0.1', port: 3600, path: req.url, method: req.method, headers: { ...req.headers, 'x-forwarded-proto': 'https' } }, (pr) => { res.writeHead(pr.statusCode, pr.headers); pr.pipe(res) })
  p.on('error', (e) => { res.writeHead(502); res.end('edge-api: ' + e.message) })
  req.pipe(p)
})
api.on('upgrade', (req, socket, head) => {
  const up = net.connect(3600, '127.0.0.1', () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n')
    if (head?.length) up.write(head)
    socket.pipe(up).pipe(socket)
  })
  up.on('error', () => socket.destroy()); socket.on('error', () => up.destroy())
})
api.listen(5605, '127.0.0.1', () => console.log('api edge https on 5605'))
