/**
 * QA-only Vite config for the PM-18 run (tools/postmill-render-harness/pm18-run.mjs). Not used by the app build.
 * Derived from vite.gaps.config.mjs / vite.pm17.config.mjs, ports and paths moved to the PM-18 ranges. Everything is LOCAL and QA only:
 *   GET  /pm18/config       { publicKeyPem, postmillOrigin }  (the public half of a throwaway in-memory Ed25519 key)
 *   POST /pm18/token        mints a bridge token for ONE allowed Postmill origin (what the real backend function does)
 *   PUT  /pm18/sink/<name>  LOCAL SINK that stands in for the production uploader (MuAPI key + live storage): stores the bytes
 *   GET  /storage/v1/object/public/personalization-assets/<name>[?download=<file>]
 *                           the sink, SHAPED like a Supabase public object URL (no CORS; `?download=` answers as an attachment);
 *                           the host engine's runner derives the Download URL from it. Whether the real Supabase does the same is not verified.
 *   GET  /pm18/cors?on=1|0  (kept from the gaps config; PM-18 does not use it)
 *   GET  /pm18-assets/*     the generated test assets (master video, logos, product pictures, CSV)
 * The Ed25519 private key is generated at startup, kept in memory and never written anywhere.
 *
 * env: PM18_PORT, PM18_TLS_KEY, PM18_TLS_CERT, PM18_ASSETS, PM18_OUT, PM18_POSTMILL_ORIGIN
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import base from '../../vite.config.js'

const port = Number(process.env.PM18_PORT || 5900)
const assets = process.env.PM18_ASSETS || '/tmp/pm18-remix/assets'
const out = process.env.PM18_OUT || '/tmp/pm18-remix/out'
const postmillOrigin = process.env.PM18_POSTMILL_ORIGIN || 'http://localhost:4700'
const sinkDir = path.join(out, 'sink')
fs.mkdirSync(sinkDir, { recursive: true })

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' })
const b64u = (b) => Buffer.from(b).toString('base64url')
const MIME = { '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg', '.csv': 'text/csv', '.json': 'application/json' }
const safeName = (n) => /^[A-Za-z0-9._-]{1,200}$/.test(n) && !n.includes('..')
const sinkLog = []
let corsOn = false

function serveFile(req, res, file, extra = {}) {
  if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('not found') }
  const size = fs.statSync(file).size
  const type = MIME[path.extname(file)] || 'application/octet-stream'
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
  res.setHeader('content-type', type); res.setHeader('accept-ranges', 'bytes'); res.setHeader('cache-control', 'no-store')
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v)
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start > end || start >= size) { res.statusCode = 416; res.setHeader('content-range', `bytes */${size}`); return res.end() }
    res.statusCode = 206; res.setHeader('content-range', `bytes ${start}-${end}/${size}`); res.setHeader('content-length', end - start + 1)
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(file, { start, end }).pipe(res)
  }
  res.setHeader('content-length', size)
  return req.method === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res)
}

function pm18Plugin() {
  return {
    name: 'pm18-local-endpoints',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url || '/', 'https://localhost')
        if (url.pathname.startsWith('/pm18-assets/')) {
          const name = decodeURIComponent(url.pathname.slice('/pm18-assets/'.length))
          if (!safeName(name)) { res.statusCode = 400; return res.end('bad name') }
          return serveFile(req, res, path.join(assets, name))
        }
        const supa = '/storage/v1/object/public/personalization-assets/'
        if (url.pathname.startsWith(supa)) {
          const name = decodeURIComponent(url.pathname.slice(supa.length))
          if (!safeName(name)) { res.statusCode = 400; return res.end('bad name') }
          const dl = url.searchParams.get('download')
          const extra = dl !== null && safeName(dl) ? { 'content-disposition': `attachment; filename="${dl}"` } : {}
          return serveFile(req, res, path.join(sinkDir, name), extra)
        }
        if (!url.pathname.startsWith('/pm18/')) return next()
        const route = url.pathname.slice('/pm18/'.length)
        if (route === 'config' && req.method === 'GET') {
          res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ publicKeyPem, postmillOrigin }))
        }
        if (route === 'token' && req.method === 'POST') {
          let body = ''
          req.on('data', (c) => { body += c })
          req.on('end', () => {
            let q
            try { q = JSON.parse(body) } catch { res.statusCode = 400; return res.end('{}') }
            if (q.appId !== 'smartvid' || q.origin !== postmillOrigin || typeof q.batchId !== 'string') { res.statusCode = 403; return res.end('{}') }
            const now = Math.floor(Date.now() / 1000)
            const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }))
            const claims = { iss: 'smartvid', aud: 'smartvideo-render-bridge', iat: now, exp: now + 600, jti: crypto.randomUUID(), batchId: q.batchId, origin: q.origin, scope: ['render'] }
            const payload = b64u(JSON.stringify(claims))
            const sig = b64u(crypto.sign(null, Buffer.from(`${head}.${payload}`), privateKey))
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ token: `${head}.${payload}.${sig}`, expiresAt: (now + 600) * 1000 }))
          })
          return
        }
        if (route === 'cors') { corsOn = url.searchParams.get('on') === '1'; res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ corsOn })) }
        if (route.startsWith('sink/')) {
          const name = decodeURIComponent(route.slice('sink/'.length))
          if (!safeName(name)) { res.statusCode = 400; return res.end('bad name') }
          const file = path.join(sinkDir, name)
          if (req.method === 'PUT') {
            const chunks = []
            req.on('data', (c) => chunks.push(c))
            req.on('end', () => {
              const bytes = Buffer.concat(chunks)
              fs.writeFileSync(file, bytes)
              const entry = { name, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), at: Date.now() }
              sinkLog.push(entry); fs.writeFileSync(path.join(out, 'sink-log.json'), JSON.stringify(sinkLog, null, 2))
              res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(entry))
            })
            return
          }
          if (req.method === 'GET' || req.method === 'HEAD') return serveFile(req, res, file, corsOn ? { 'access-control-allow-origin': '*' } : {})
        }
        res.statusCode = 404; res.end('nf')
      })
    },
  }
}

export default {
  ...base,
  plugins: [...(base.plugins || []), pm18Plugin()],
  server: {
    ...base.server,
    host: 'localhost',
    port,
    strictPort: true,
    https: { key: fs.readFileSync(process.env.PM18_TLS_KEY || '/tmp/pm18-remix/tls-key.pem'), cert: fs.readFileSync(process.env.PM18_TLS_CERT || '/tmp/pm18-remix/tls-cert.pem') },
    // No dev proxies: nothing on this page may reach another service.
    proxy: {},
    hmr: false,
    watch: { ...(base.server?.watch || {}), ignored: [...(base.server?.watch?.ignored || []), '/tmp/**'] },
  },
}
