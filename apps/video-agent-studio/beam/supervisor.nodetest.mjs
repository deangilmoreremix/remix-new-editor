/* global setTimeout */
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { describe, it } from 'node:test'
import {
  PoolBusyError,
  COOKIE_NAME,
  createEditorPool,
  createReplayGuard,
  createSupervisor,
  downstreamHeaders,
  editorEnv,
  isUserId,
  makeSession,
  parseCookies,
  readSession,
  signToken,
  upstreamHeaders,
  userIdFor,
  verifyToken,
} from './supervisor.mjs'

const SECRET = 's'.repeat(40)
const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const C = 'c'.repeat(32)
const claims = (over = {}) => ({ v: 1, aud: 'chatcut', iss: 'remix', sub: 'user_1', exp: 2_000, jti: 'j1', ...over })
const at = (seconds) => () => seconds * 1000

describe('token', () => {
  it('accepts a signed, unexpired token for this audience', () => {
    assert.equal(verifyToken(signToken(claims(), SECRET), SECRET, { now: at(1_000) }).sub, 'user_1')
  })
  it('rejects a wrong secret, tampering, expiry, audience, version and a missing jti', () => {
    const good = signToken(claims(), SECRET)
    assert.equal(verifyToken(good, 'x'.repeat(40), { now: at(1_000) }), null)
    assert.equal(verifyToken(`${good.split('.')[0]}x.${good.split('.')[1]}`, SECRET, { now: at(1_000) }), null)
    assert.equal(verifyToken(good, SECRET, { now: at(2_000) }), null)
    assert.equal(verifyToken(signToken(claims({ aud: 'agentsdr' }), SECRET), SECRET, { now: at(1_000) }), null)
    assert.equal(verifyToken(signToken(claims({ v: 2 }), SECRET), SECRET, { now: at(1_000) }), null)
    assert.equal(verifyToken(signToken(claims({ jti: '' }), SECRET), SECRET, { now: at(1_000) }), null)
    assert.equal(verifyToken('nonsense', SECRET), null)
    assert.equal(verifyToken(undefined, SECRET), null)
  })
  it('works once', () => {
    const once = createReplayGuard({ now: at(1_000) })
    assert.equal(once('j1', 2_000), true)
    assert.equal(once('j1', 2_000), false)
    assert.equal(once('j2', 2_000), true)
  })
})

describe('person id and session cookie', () => {
  it('derives a stable opaque id that is a folder-safe, per-person value', () => {
    const id = userIdFor('user_1', SECRET)
    assert.ok(isUserId(id))
    assert.equal(id, userIdFor('user_1', SECRET))
    assert.notEqual(id, userIdFor('user_2', SECRET))
    assert.ok(!id.includes('user'))
  })
  it('round-trips a session and rejects forgeries and expiry', () => {
    const id = userIdFor('user_1', SECRET)
    const cookie = makeSession(id, SECRET, { now: at(1_000) })
    assert.equal(readSession(cookie, SECRET, { now: at(1_001) }), id)
    assert.equal(readSession(cookie, 'x'.repeat(40), { now: at(1_001) }), null)
    assert.equal(readSession(cookie, SECRET, { now: at(1_000 + 8 * 3600 + 1) }), null)
    const [body] = cookie.split('.')
    const forged = Buffer.from(JSON.stringify({ uid: B, exp: 99_999_999_999 })).toString('base64url')
    assert.equal(readSession(`${forged}.${cookie.split('.')[1]}`, SECRET, { now: at(1_001) }), null)
    assert.equal(readSession(`${body}`, SECRET), null)
  })
  it('a token signed for the session cannot be used as a sign-in token, nor the reverse', () => {
    const id = userIdFor('user_1', SECRET)
    assert.equal(verifyToken(makeSession(id, SECRET, { now: at(1_000) }), SECRET, { now: at(1_001) }), null)
    assert.equal(readSession(signToken(claims(), SECRET), SECRET, { now: at(1_000) }), null)
  })
  it('parses cookies', () => {
    assert.deepEqual(parseCookies('a=1; b=2=3'), { a: '1', b: '2=3' })
    assert.deepEqual(parseCookies(undefined), {})
  })
})

describe('headers', () => {
  it('hides the session cookie and rewrites Host and Origin for the editor', () => {
    const out = upstreamHeaders(
      { host: 'chatcut.smartvid.app', origin: 'https://chatcut.smartvid.app', cookie: `${COOKIE_NAME}=secret; theme=dark`, 'x-forwarded-for': '1.2.3.4', accept: '*/*' },
      5301,
    )
    assert.equal(out.host, '127.0.0.1:5301')
    assert.equal(out.origin, 'http://127.0.0.1:5301')
    assert.equal(out.cookie, 'theme=dark')
    assert.equal(out['x-forwarded-for'], undefined)
    assert.equal(out.accept, '*/*')
    assert.equal(upstreamHeaders({ cookie: `${COOKIE_NAME}=secret` }, 1).cookie, undefined)
  })
  it('lets only the host pages frame the editor and drops the upstream cookie jar', () => {
    const out = downstreamHeaders(
      { 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'; frame-ancestors 'none'", 'set-cookie': ['x=1'], 'content-type': 'text/html' },
      "'self' https://smartvid.app",
    )
    assert.equal(out['x-frame-options'], undefined)
    assert.equal(out['set-cookie'], undefined)
    assert.equal(out['content-security-policy'], "default-src 'self'; frame-ancestors 'self' https://smartvid.app")
    assert.equal(out['content-type'], 'text/html')
  })
  it('never hands the host secrets to an editor, and points it at the person\'s own folder', () => {
    const env = editorEnv(
      { port: 5300, dataDir: '/data/users/abc' },
      { PATH: '/bin', CHATCUT_SSO_SECRET: 'x', SUPABASE_JWT_SECRET: 'y', CLERK_SECRET_KEY: 'z', BEAM_TOKEN: 't', OPENAI_API_KEY: 'k' },
    )
    assert.equal(env.PATH, '/bin')
    for (const name of ['CHATCUT_SSO_SECRET', 'SUPABASE_JWT_SECRET', 'CLERK_SECRET_KEY', 'BEAM_TOKEN']) assert.equal(env[name], undefined)
    assert.equal(env.OPENCHATCUT_DATA_DIR, '/data/users/abc')
    assert.equal(env.OPENCHATCUT_SETTINGS_FILE, '/data/users/abc/settings.env')
    assert.equal(env.PORT, '5300')
  })
})

const makePool = (options = {}) => {
  const started = []
  const stopped = []
  let clock = 1_000
  const pool = createEditorPool({
    dataRoot: '/data/users',
    basePort: 5300,
    maxActive: 2,
    idleMs: 60_000,
    now: () => clock,
    waitReady: async () => {},
    spawnEditor: ({ id, port, dataDir }) => {
      started.push({ id, port, dataDir })
      return { stop: () => stopped.push(id) }
    },
    ...options,
  })
  return { pool, started, stopped, tick: (ms) => (clock += ms) }
}

describe('editor pool', () => {
  it('starts one editor per person in that person\'s own folder and reuses it', async () => {
    const { pool, started } = makePool()
    const one = await pool.acquire(A)
    const again = await pool.acquire(A)
    const other = await pool.acquire(B)
    assert.equal(started.length, 2)
    assert.equal(started[0].dataDir, `/data/users/${A}`)
    assert.equal(started[1].dataDir, `/data/users/${B}`)
    assert.equal(one.url, again.url)
    assert.notEqual(one.url, other.url)
  })
  it('refuses anything that is not a made-up id (no path tricks)', async () => {
    const { pool } = makePool()
    for (const bad of ['../x', 'user_1', '', undefined, 'A'.repeat(32)]) await assert.rejects(() => pool.acquire(bad))
  })
  it('is busy when every slot is in use, and frees the oldest idle one when it can', async () => {
    const { pool, stopped, tick } = makePool()
    const a = await pool.acquire(A)
    const b = await pool.acquire(B)
    await assert.rejects(() => pool.acquire(C), PoolBusyError)
    a.release()
    tick(10)
    await pool.acquire(C)
    assert.deepEqual(stopped, [A])
    b.release()
  })
  it('stops an idle editor but never one that is in use', async () => {
    const { pool, stopped, tick } = makePool()
    const a = await pool.acquire(A)
    const b = await pool.acquire(B)
    b.release()
    tick(61_000)
    pool.sweep()
    assert.deepEqual(stopped, [B])
    assert.equal(pool.size(), 1)
    a.release()
  })
  it('stops an editor that fails to become ready and lets the next try start fresh', async () => {
    let fail = true
    const { pool, started, stopped } = makePool({
      waitReady: async () => {
        if (fail) throw new Error('slow')
      },
    })
    await assert.rejects(() => pool.acquire(A), /slow/)
    assert.deepEqual(stopped, [A])
    fail = false
    await pool.acquire(A)
    assert.equal(started.length, 2)
  })
})

/** Run the supervisor against a real tiny "editor" so the proxy path is exercised end to end. */
const withServer = async (run, { pool, env = {} } = {}) => {
  const seen = []
  const editor = http.createServer((req, res) => {
    seen.push({ url: req.url, headers: req.headers })
    res.writeHead(200, { 'content-type': 'text/plain', 'x-frame-options': 'DENY' })
    res.end('editor')
  })
  await new Promise((r) => editor.listen(0, '127.0.0.1', r))
  const editorPort = editor.address().port
  const released = []
  // Like the real pool, a lease ignores a second release (the proxy may release on both response end and socket close).
  const fakePool = pool || {
    acquire: async (id) => {
      let done = false
      return { url: `http://127.0.0.1:${editorPort}`, port: editorPort, release: () => { if (!done) { done = true; released.push(id) } } }
    },
  }
  const supervisor = createSupervisor({ env: { CHATCUT_SSO_SECRET: SECRET, ...env }, pool: fakePool })
  const server = http.createServer((req, res) => supervisor.handle(req, res))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    await run({ base, seen, released, editorPort })
  } finally {
    server.close()
    editor.close()
    server.closeAllConnections?.()
    editor.closeAllConnections?.()
  }
}
const freshToken = (sub = 'user_1', jti = 'j-' + Math.random()) => signToken(claims({ sub, jti, exp: Math.floor(Date.now() / 1000) + 60 }), SECRET)

describe('supervisor', () => {
  it('answers the health check without waking an editor', async () => {
    await withServer(
      async ({ base, seen }) => {
        const res = await fetch(`${base}/__health`)
        assert.equal(res.status, 200)
        assert.equal(seen.length, 0)
      },
      { pool: { acquire: async () => assert.fail('must not start an editor') } },
    )
  })
  it('refuses signed-out requests with 401 and never reaches an editor', async () => {
    await withServer(async ({ base, seen }) => {
      const res = await fetch(`${base}/`)
      assert.equal(res.status, 401)
      assert.equal(seen.length, 0)
      assert.equal((await fetch(`${base}/`, { headers: { cookie: `${COOKIE_NAME}=forged.value` } })).status, 401)
    })
  })
  it('asks the host page for a new sign-in when a frame loads without a session', async () => {
    await withServer(async ({ base, seen }) => {
      const page = await fetch(`${base}/`, { headers: { accept: 'text/html,application/xhtml+xml' } })
      assert.equal(page.status, 401)
      assert.match(await page.text(), /chatcut:reauth/)
      const api = await fetch(`${base}/api/x`, { headers: { accept: 'application/json' } })
      assert.equal(api.status, 401)
      assert.deepEqual(await api.json(), { error: 'sign_in_required' })
      assert.equal(seen.length, 0)
    })
  })
  it('signs a person in once, then proxies only for that person', async () => {
    await withServer(async ({ base, seen, released }) => {
      const token = freshToken()
      const login = await fetch(`${base}/__sso?token=${encodeURIComponent(token)}`, { redirect: 'manual' })
      assert.equal(login.status, 302)
      const setCookie = login.headers.get('set-cookie')
      assert.match(setCookie, /HttpOnly/)
      assert.match(setCookie, /Secure/)
      assert.match(setCookie, /SameSite=Lax/)
      const cookie = setCookie.split(';')[0]

      const replay = await fetch(`${base}/__sso?token=${encodeURIComponent(token)}`, { redirect: 'manual' })
      assert.equal(replay.status, 401)

      const page = await fetch(`${base}/projects?x=1`, { headers: { cookie: `${cookie}; theme=dark`, origin: 'https://chatcut.smartvid.app' } })
      assert.equal(page.status, 200)
      assert.equal(await page.text(), 'editor')
      assert.equal(page.headers.get('x-frame-options'), null)
      assert.match(page.headers.get('content-security-policy'), /frame-ancestors/)
      assert.equal(seen[0].url, '/projects?x=1')
      assert.equal(seen[0].headers.cookie, 'theme=dark')
      assert.match(seen[0].headers.host, /^127\.0\.0\.1:/)
      await new Promise((r) => setTimeout(r, 20))
      assert.deepEqual(released, [userIdFor('user_1', SECRET)])
    })
  })
  it('gives two people two different editors', async () => {
    const asked = []
    await withServer(
      async ({ base }) => {
        for (const sub of ['user_1', 'user_2']) {
          const login = await fetch(`${base}/__sso?token=${encodeURIComponent(freshToken(sub))}`, { redirect: 'manual' })
          await fetch(`${base}/`, { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })
        }
        assert.equal(asked.length, 2)
        assert.notEqual(asked[0], asked[1])
        assert.deepEqual(asked, [userIdFor('user_1', SECRET), userIdFor('user_2', SECRET)])
      },
      {
        pool: {
          acquire: async (id) => {
            asked.push(id)
            return { url: '', port: 9, release() {} }
          },
        },
      },
    )
  })
  it('says busy (503, Retry-After) when no slot is free', async () => {
    await withServer(
      async ({ base }) => {
        const login = await fetch(`${base}/__sso?token=${encodeURIComponent(freshToken())}`, { redirect: 'manual' })
        const res = await fetch(`${base}/`, { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })
        assert.equal(res.status, 503)
        assert.equal(res.headers.get('retry-after'), '30')
      },
      { pool: { acquire: async () => Promise.reject(new PoolBusyError()) } },
    )
  })
  it('refuses everything when switched off or without a long enough secret', async () => {
    await withServer(async ({ base }) => assert.equal((await fetch(`${base}/`)).status, 503), { env: { CHATCUT_DISABLED: '1' } })
    await withServer(async ({ base }) => assert.equal((await fetch(`${base}/`)).status, 503), { env: { CHATCUT_SSO_SECRET: 'short' } })
  })
  it('proxies a WebSocket upgrade for a signed-in person and refuses one without a session', async () => {
    const editor = http.createServer()
    const upgrades = []
    editor.on('upgrade', (req, socket) => {
      upgrades.push({ host: req.headers.host, cookie: req.headers.cookie })
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nhello')
    })
    const sockets = new Set()
    const track = (srv) => srv.on('connection', (c) => { sockets.add(c); c.once('close', () => sockets.delete(c)) })
    track(editor)
    await new Promise((r) => editor.listen(0, '127.0.0.1', r))
    const port = editor.address().port
    const supervisor = createSupervisor({
      env: { CHATCUT_SSO_SECRET: SECRET },
      pool: { acquire: async () => ({ url: '', port, release() {} }) },
    })
    const server = http.createServer((req, res) => supervisor.handle(req, res))
    server.on('upgrade', (req, socket, head) => supervisor.upgrade(req, socket, head))
    track(server)
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const ask = (cookie) =>
      new Promise((resolve) => {
        const c = net.connect(server.address().port, '127.0.0.1')
        let out = ''
        c.on('data', (d) => {
          out += d
          if (out.includes('hello') || out.includes('\r\n\r\n') && !out.includes('101')) c.destroy()
        })
        c.on('close', () => resolve(out))
        c.write(`GET /ws HTTP/1.1\r\nHost: chatcut.smartvid.app\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: x\r\nSec-WebSocket-Version: 13\r\n${cookie ? `Cookie: ${cookie}\r\n` : ''}\r\n`)
      })
    try {
      assert.match(await ask(''), /^HTTP\/1\.1 401/)
      assert.equal(upgrades.length, 0)
      const cookie = `${COOKIE_NAME}=${makeSession(userIdFor('user_1', SECRET), SECRET)}; theme=dark`
      const ok = await ask(cookie)
      assert.match(ok, /^HTTP\/1\.1 101/)
      assert.match(ok, /hello$/)
      assert.equal(upgrades[0].cookie, 'theme=dark')
      assert.match(upgrades[0].host, /^127\.0\.0\.1:/)
    } finally {
      for (const c of sockets) c.destroy()
      server.close()
      editor.close()
    }
  })
})
