// Local stand-in for the all-in-one image's nginx: /sso/* -> broker, /api/* -> backend (prefix stripped), rest -> Next.js. TLS, self-signed.
import https from 'node:https'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
const RUN = process.env.RUN
const opts = { key: fs.readFileSync(`${RUN}/key.pem`), cert: fs.readFileSync(`${RUN}/cert.pem`) }
const route = (url) => {
  if (url === '/sso' || url.startsWith('/sso/') || url.startsWith('/sso?')) return { port: 6610, path: url }
  if (url.startsWith('/api/')) return { port: 6600, path: url.slice(4) }
  if (url.startsWith('/socket.io') || url.startsWith('/.well-known/postmill-identity')) return { port: 6600, path: url }
  return { port: 6690, path: url }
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
server.listen(6601, '127.0.0.1', () => console.log('edge https on 6601'))
