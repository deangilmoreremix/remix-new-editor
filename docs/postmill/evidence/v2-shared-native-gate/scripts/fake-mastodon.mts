// RIG ONLY (never shipped): a local fake Mastodon-API instance for the built-backend drive. Reuses the spec fixture of patch 0023.
// Control: GET /__rig/writes (statuses created), GET /__rig/all (every request), POST /__rig/reset.
import http from 'node:http'
import { FakeMastodonInstance, json } from '/tmp/claude-0/s/590833020237/scratchpad/t3/work23/libraries/providers/kernel/src/domains/social-families/mastodon-fake-instance.fixtures'

const PORT = Number(process.env.RIG_FAKE_PORT || 8811)
const fake = await FakeMastodonInstance.start()
// A real instance never hands out the same status id twice (the Post table is unique on integrationId + releaseId).
let nextId = 1000
fake.on('POST /api/v1/statuses', (_req, res) => { const id = String(++nextId); json(res, 200, { id, in_reply_to_id: null, content: '<p>ok</p>', created_at: '2026-01-01T00:00:00.000Z', account: { id: '109', acct: 'tester', username: 'tester', display_name: 'Tester' } }) })
// Front the fixture on a fixed port so the backend and the drive know the address; forward everything else to it.
const front = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0]
  if (path === '/__rig/writes') return json(res, 200, fake.requests.filter((r) => r.method === 'POST' && r.url.split('?')[0] === '/api/v1/statuses').map((r) => ({ url: r.url, auth: String(r.headers.authorization || '').slice(0, 14), body: r.body.slice(0, 600) })))
  if (path === '/__rig/all') return json(res, 200, fake.requests.map((r) => ({ method: r.method, url: r.url })))
  if (path === '/__rig/reset') { fake.requests.length = 0; return json(res, 200, { ok: true }) }
  const up = http.request({ host: '127.0.0.1', port: fake.port, method: req.method, path: req.url, headers: req.headers }, (r) => { res.writeHead(r.statusCode || 502, r.headers); r.pipe(res) })
  up.on('error', () => { res.statusCode = 502; res.end() })
  req.pipe(up)
})
front.listen(PORT, '127.0.0.1', () => console.log('fake mastodon on', PORT))
