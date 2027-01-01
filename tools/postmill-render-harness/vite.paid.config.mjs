/**
 * QA-only Vite config for the paid-modes run (tools/postmill-render-harness/paid-run.mjs). Not used by the app build.
 *
 * Serves this repo's own modules (root config, every alias) over HTTPS with a throwaway self-signed certificate (the bridge content guard accepts only https URLs from the dialog) and adds these dev-only endpoints on the
 * SAME origin as the host page. NOTHING here talks to a network service:
 *   GET  /paid/assets/<name>     generated test assets (master video, logos, product pictures)
 *   GET  /paid/dialog            a one-line "Postmill window": relays messages between the host page and a BroadcastChannel
 *   POST /paid/token             mints a bridge token like netlify/functions/postmill-bridge-token.js: EdDSA, scope ['render'], plus
 *                                ['render','generate'] and a `spend` claim ONLY when the body asks for spend AND PAID_QA_SPEND_CEILING allows it.
 *                                (The real function is unit-tested in netlify/functions/__tests__; this is a stand-in so a browser can verify a token.)
 *   POST /paid/provider          STAND-IN image provider: records the request and answers with a URL of a LOCAL picture. It is NOT a MuAPI model and
 *                                makes no network call; it exists to count how many paid requests the ledger sends.
 *   GET  /paid/provider-log      the recorded requests
 *   PUT  /paid/sink/<name>       stores a finished MP4 (stands in for the production uploader); GET serves it back with Range support
 *   GET  /paid/sink-list         names, sizes and sha256 of what was uploaded
 * The Ed25519 private key is generated at startup, kept in memory and never written.
 *
 * env: PAID_PORT, PAID_ASSETS, PAID_OUT, PAID_TLS_KEY, PAID_TLS_CERT
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import base from '../../vite.config.js'

const port = Number(process.env.PAID_PORT || 5610)
const assets = process.env.PAID_ASSETS || '/tmp/bh-assets'
const out = process.env.PAID_OUT || '/tmp/paid-out'
const sinkDir = path.join(out, 'sink')
fs.mkdirSync(sinkDir, { recursive: true })
const ceiling = { maxJobs: Number(process.env.PAID_QA_MAX_JOBS || 20), maxSpendUsd: Number(process.env.PAID_QA_MAX_SPEND_USD || 10) }

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' })
const b64u = (b) => Buffer.from(b).toString('base64url')
const MIME = { '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg', '.csv': 'text/csv', '.json': 'application/json' }
const safeName = (n) => /^[A-Za-z0-9._-]{1,200}$/.test(n) && !n.includes('..')
const providerLog = []
const sinkLog = []

function serveFile(req, res, file) {
  if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('not found') }
  const size = fs.statSync(file).size
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
  res.setHeader('content-type', MIME[path.extname(file)] || 'application/octet-stream'); res.setHeader('accept-ranges', 'bytes'); res.setHeader('cache-control', 'no-store')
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
const readBody = (req) => new Promise((resolve) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => resolve(Buffer.concat(c))) })

const DIALOG = '<!doctype html><meta charset="utf-8"><title>QA stand-in for the Postmill window</title><script src="/paid/dialog.js"></script>'
const DIALOG_JS = `const bc = new BroadcastChannel('paid-dialog');
window.addEventListener('message', (e) => bc.postMessage({ kind: 'in', data: e.data, origin: e.origin }));
bc.onmessage = (e) => { if (e.data && e.data.kind === 'out') parent.postMessage(e.data.env, location.origin); };
`

function paidPlugin() {
  return {
    name: 'paid-local-endpoints',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost')
        if (!url.pathname.startsWith('/paid/')) return next()
        const route = url.pathname.slice('/paid/'.length)
        const json = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)) }
        if (route === 'dialog.js') { res.setHeader('content-type', 'text/javascript'); return res.end(DIALOG_JS) }
        if (route === 'dialog') { res.setHeader('content-type', 'text/html'); return res.end(DIALOG) }
        if (route.startsWith('assets/')) {
          const name = decodeURIComponent(route.slice('assets/'.length))
          return safeName(name) ? serveFile(req, res, path.join(assets, name)) : json(400, {})
        }
        if (route === 'config') return json(200, { publicKeyPem, origin: `https://localhost:${port}`, ceiling })
        if (route === 'token' && req.method === 'POST') {
          let q
          try { q = JSON.parse((await readBody(req)).toString('utf8')) } catch { return json(400, {}) }
          if (q.appId !== 'smartvid' || q.origin !== `https://localhost:${port}` || typeof q.batchId !== 'string') return json(403, {})
          const now = Math.floor(Date.now() / 1000)
          const jti = crypto.randomUUID()
          let spend
          const s = q.spend
          if (s && Number.isInteger(s.maxJobs) && s.maxJobs >= 1 && typeof s.maxSpendUsd === 'number' && s.maxSpendUsd >= 0.01) {
            spend = { approved: true, maxJobs: Math.min(s.maxJobs, ceiling.maxJobs), maxSpendUsd: Math.min(Math.round(s.maxSpendUsd * 100) / 100, ceiling.maxSpendUsd), authorizationId: jti }
          }
          const claims = { iss: 'smartvid', aud: 'smartvideo-render-bridge', iat: now, exp: now + 600, jti, batchId: q.batchId, origin: q.origin, scope: spend ? ['render', 'generate'] : ['render'], ...(spend ? { spend } : {}) }
          const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }))
          const payload = b64u(JSON.stringify(claims))
          const sig = b64u(crypto.sign(null, Buffer.from(`${head}.${payload}`), privateKey))
          return json(200, { token: `${head}.${payload}.${sig}`, expiresAt: (now + 600) * 1000, ...(spend ? { spend } : {}) })
        }
        if (route === 'provider' && req.method === 'POST') {
          let q
          try { q = JSON.parse((await readBody(req)).toString('utf8')) } catch { return json(400, {}) }
          const n = providerLog.length + 1
          providerLog.push({ n, at: Date.now(), kind: q.kind, model: q.model, prompt: q.prompt, aspectRatio: q.aspectRatio ?? null })
          fs.writeFileSync(path.join(out, 'provider-log.json'), JSON.stringify(providerLog, null, 2))
          const pic = `biz${String(((n - 1) % 10) + 1).padStart(3, '0')}-product.jpg`
          return json(200, { url: `https://localhost:${port}/paid/assets/${pic}` })
        }
        if (route === 'provider-log') return json(200, providerLog)
        if (route === 'sink-list') return json(200, sinkLog)
        if (route.startsWith('sink/')) {
          const name = decodeURIComponent(route.slice('sink/'.length))
          if (!safeName(name)) return json(400, {})
          const file = path.join(sinkDir, name)
          if (req.method === 'PUT') {
            const bytes = await readBody(req)
            fs.writeFileSync(file, bytes)
            const entry = { name, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), at: Date.now() }
            sinkLog.push(entry); fs.writeFileSync(path.join(out, 'sink-log.json'), JSON.stringify(sinkLog, null, 2))
            return json(200, entry)
          }
          return serveFile(req, res, file)
        }
        return json(404, {})
      })
    },
  }
}

export default {
  ...base,
  plugins: [...(base.plugins || []), paidPlugin()],
  server: {
    ...base.server, host: 'localhost', port, strictPort: true,
    https: { key: fs.readFileSync(process.env.PAID_TLS_KEY), cert: fs.readFileSync(process.env.PAID_TLS_CERT) },
    proxy: {}, // nothing on this page may reach another service
    hmr: false,
    watch: { ...(base.server?.watch || {}), ignored: [...(base.server?.watch?.ignored || []), '/tmp/**'] },
  },
}
