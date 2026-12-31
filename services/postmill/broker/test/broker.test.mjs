import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { generateKeyPairSync } from 'node:crypto'
import { createHandler } from '../src/server.mjs'
import { randomBytes } from 'node:crypto'
import { signHandoffJwt, verifyHandoffJwt, signToken, verifyToken, nowSec, createReplayGuard } from '../src/tokens.mjs'
import { toPostmillIdentity, workspaceName } from '../src/identity.mjs'
import { openFromSmartVideoPage } from '../src/pages.mjs'
import { createRedisReplayGuard, parseRedisUrl } from '../src/replay-redis.mjs'
import { replayGuardsFromEnv } from '../src/server.mjs'
import { createServer as createTcpServer } from 'node:net'

const keys = () => { const { publicKey, privateKey } = generateKeyPairSync('ed25519'); return { pub: publicKey.export({ type: 'spki', format: 'pem' }), priv: privateKey.export({ type: 'pkcs8', format: 'pem' }) } }
const A = keys(), B = keys(), EVIL = keys()
const hostApps = { smartvid: { publicKeyPem: A.pub }, go: { publicKeyPem: B.pub } }
const claims = (over = {}) => ({ iss: 'smartvid', aud: 'postmill', sub: 'user_2abc', email: 'Pat@Example.com', name: 'Pat', ent: ['social'], iat: nowSec(), exp: nowSec() + 60, jti: randomBytes(16).toString('hex'), ...over })
const config = { secret: 's3cret-s3cret-s3cret', clientId: 'cid', clientSecret: 'csecret', frontendUrl: 'https://social.example', secureCookie: true, hostApps }

test('accepts a valid handoff and rejects forgeries', () => {
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims()), hostApps).ok, true)
  assert.equal(verifyHandoffJwt(signHandoffJwt(EVIL.priv, claims()), hostApps).reason, 'bad-signature')
  // app "go" cannot mint an identity for "smartvid" (and vice versa)
  assert.equal(verifyHandoffJwt(signHandoffJwt(B.priv, claims({ iss: 'smartvid' })), hostApps).reason, 'bad-signature')
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ iss: 'nobody' })), hostApps).reason, 'unknown-app')
  const good = signHandoffJwt(A.priv, claims()).split('.')
  const tampered = [good[0], Buffer.from(JSON.stringify(claims({ sub: 'someone_else' }))).toString('base64url'), good[2]].join('.')
  assert.equal(verifyHandoffJwt(tampered, hostApps).reason, 'bad-signature')
  const none = [Buffer.from('{"alg":"none"}').toString('base64url'), good[1], ''].join('.')
  assert.equal(verifyHandoffJwt(none, hostApps).reason, 'bad-alg')
})

test('rejects expired, long-lived, wrong-audience and non-entitled handoffs', () => {
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ exp: nowSec() - 1, iat: nowSec() - 30 })), hostApps).reason, 'expired')
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ exp: nowSec() + 3600 })), hostApps).reason, 'ttl-too-long')
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ aud: 'other' })), hostApps).reason, 'bad-audience')
  // a pre-dated token (iat far ahead, exp = iat + 60) is refused; a few seconds of skew between the host and the broker is tolerated
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ iat: nowSec() + 3600, exp: nowSec() + 3660 })), hostApps).reason, 'iat-in-future')
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ iat: nowSec() + 10, exp: nowSec() + 70 })), hostApps).ok, true)
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ ent: [] })), hostApps).reason, 'not-entitled')
  assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ ent: undefined })), hostApps).reason, 'not-entitled')
})

test('same email in two apps stays two separate Postmill identities', () => {
  const a = toPostmillIdentity(claims({ iss: 'smartvid', sub: 'user_1', email: 'same@x.com' }))
  const b = toPostmillIdentity(claims({ iss: 'go', sub: 'user_1', email: 'same@x.com' }))
  assert.notEqual(a.sub, b.sub)
  assert.notEqual(a.email, b.email)
  assert.equal(a.real_email, 'same@x.com')
})

test('signed tokens are bound to their kind and expire', () => {
  const t = signToken('k', 'code', { x: 1 }, 60)
  assert.equal(verifyToken('k', 'code', t).x, 1)
  assert.equal(verifyToken('k', 'session', t), null)
  assert.equal(verifyToken('other', 'code', t), null)
  assert.equal(verifyToken('k', 'code', signToken('k', 'code', {}, -5)), null)
})

let server, base
before(async () => { server = createServer(createHandler(config)); await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}` })
after(() => server.close())
const redirectUri = 'https://social.example/settings'
const handoff = async (jwt) => fetch(`${base}/sso/handoff?token=${encodeURIComponent(jwt)}`, { redirect: 'manual' })
const cookieOf = (r) => r.headers.get('set-cookie').split(';')[0]

test('full OIDC flow over HTTP: handoff -> authorize -> token -> userinfo', async () => {
  const h = await handoff(signHandoffJwt(A.priv, claims()))
  assert.equal(h.status, 302)
  assert.match(h.headers.get('set-cookie'), /HttpOnly.*SameSite=Lax.*Secure/)
  const cookie = cookieOf(h)
  const a = await fetch(`${base}/sso/authorize?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&state=xyz`, { redirect: 'manual', headers: { cookie } })
  assert.equal(a.status, 302)
  const back = new URL(a.headers.get('location'))
  assert.equal(back.origin + back.pathname, redirectUri)
  assert.equal(back.searchParams.get('state'), 'xyz')
  const code = back.searchParams.get('code')
  const t = await fetch(`${base}/sso/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'cid', client_secret: 'csecret', code, redirect_uri: redirectUri }) })
  const { access_token } = await t.json()
  const u = await (await fetch(`${base}/sso/userinfo`, { headers: { authorization: `Bearer ${access_token}` } })).json()
  assert.equal(u.sub, 'smartvid:user_2abc')
  assert.equal(u.email, 'user_2abc@smartvid.sso.smartvid.app')
  assert.equal(u.real_email, 'Pat@Example.com')
})

test('authorize needs a session, the right client and the exact redirect_uri', async () => {
  const q = `client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`
  assert.equal((await fetch(`${base}/sso/authorize?${q}`, { redirect: 'manual' })).status, 401)
  const cookie = cookieOf(await handoff(signHandoffJwt(A.priv, claims())))
  assert.equal((await fetch(`${base}/sso/authorize?client_id=bad&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`, { redirect: 'manual', headers: { cookie } })).status, 400)
  assert.equal((await fetch(`${base}/sso/authorize?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent('https://evil.example/settings')}`, { redirect: 'manual', headers: { cookie } })).status, 400)
})

test('token endpoint rejects a wrong secret, a code replayed to another redirect, and a forged cookie', async () => {
  const cookie = cookieOf(await handoff(signHandoffJwt(A.priv, claims())))
  const a = await fetch(`${base}/sso/authorize?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`, { redirect: 'manual', headers: { cookie } })
  const code = new URL(a.headers.get('location')).searchParams.get('code')
  const post = (o) => fetch(`${base}/sso/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'cid', client_secret: 'csecret', code, redirect_uri: redirectUri, ...o }) })
  assert.equal((await post({ client_secret: 'nope' })).status, 401)
  assert.equal((await post({ redirect_uri: 'https://evil.example/settings' })).status, 400)
  assert.equal((await post({ code: 'x.y' })).status, 400)
  const forged = `sv_sso=${signToken('wrong-secret', 'session', { identity: { sub: 'smartvid:admin' } }, 600)}`
  assert.equal((await fetch(`${base}/sso/authorize?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`, { redirect: 'manual', headers: { cookie: forged } })).status, 401)
  assert.equal((await handoff(signHandoffJwt(A.priv, claims({ ent: [] })))).status, 401)
})

test('a handoff token works once: a replay inside its lifetime is refused, and a token without jti is refused', async () => {
  const jwt = signHandoffJwt(A.priv, claims())
  assert.equal((await handoff(jwt)).status, 302)
  const again = await handoff(jwt)
  assert.equal(again.status, 401)
  assert.equal((await again.json()).reason, 'replayed')
  // the same jti from the other app is a different token (ids are scoped by app)
  const shared = randomBytes(16).toString('hex')
  assert.equal((await handoff(signHandoffJwt(A.priv, claims({ jti: shared })))).status, 302)
  assert.equal((await handoff(signHandoffJwt(B.priv, claims({ iss: 'go', jti: shared })))).status, 302)
  const none = await handoff(signHandoffJwt(A.priv, claims({ jti: undefined })))
  assert.equal(none.status, 401)
  assert.equal((await none.json()).reason, 'no-jti')
})

test('an authorization code can be exchanged once', async () => {
  const cookie = cookieOf(await handoff(signHandoffJwt(A.priv, claims())))
  const a = await fetch(`${base}/sso/authorize?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`, { redirect: 'manual', headers: { cookie } })
  const code = new URL(a.headers.get('location')).searchParams.get('code')
  const post = () => fetch(`${base}/sso/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'cid', client_secret: 'csecret', code, redirect_uri: redirectUri }) })
  assert.equal((await post()).status, 200)
  const second = await post()
  assert.equal(second.status, 400)
  assert.equal((await second.json()).error, 'invalid_grant')
})

test('replay guard: remembers ids until they expire, ignores bad ids, and fails closed when full', () => {
  let t = 1000
  const g = createReplayGuard({ max: 2, now: () => t })
  assert.equal(g.consume('a', 1010), true)
  assert.equal(g.consume('a', 1010), false)
  assert.equal(g.consume('', 1010), false)
  assert.equal(g.consume('b', 'soon'), false)
  assert.equal(g.consume('b', 1020), true)
  assert.equal(g.consume('c', 1030), false) // full of live ids: refuse rather than forget one
  t = 1011
  assert.equal(g.consume('c', 1030), true) // 'a' expired and was pruned
  t = 1021
  assert.equal(g.consume('a', 2000), true) // an expired id may be reused (its token is long dead)
})

test('opening Postmill without a handoff cookie gets a small branded page, not JSON: 401, no-store, no form, links to the host apps', async () => {
  const branded = {
    ...config,
    hostApps: {
      smartvid: { publicKeyPem: A.pub, label: 'SmartVideo AI', home: 'https://smartvid.app' },
      go: { publicKeyPem: B.pub, label: 'SmartVideo <GO> AI', home: 'https://go.smartvid.app/?a=1&b="2"' },
      bad: { publicKeyPem: B.pub, label: 'Not linked', home: 'javascript:alert(1)' },
    },
  }
  const srv = createServer(createHandler(branded))
  await new Promise((r) => srv.listen(0, r))
  try {
    const url = `http://127.0.0.1:${srv.address().port}/sso/authorize?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`
    const r = await fetch(url, { redirect: 'manual' })
    assert.equal(r.status, 401)
    assert.match(r.headers.get('content-type'), /^text\/html/)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    assert.match(r.headers.get('content-security-policy'), /default-src 'none'/)
    const page = await r.text()
    assert.doesNotMatch(page, /<form|<input|<button|<script|password/i)
    assert.match(page, /href="https:\/\/smartvid\.app\/"/)
    assert.match(page, /SmartVideo AI/)
    // operator values are escaped, and a non-http(s) home is never linked
    assert.match(page, /SmartVideo &lt;GO&gt; AI/)
    assert.match(page, /href="https:\/\/go\.smartvid\.app\/\?a=1&amp;b=%222%22"/)
    assert.doesNotMatch(page, /javascript:/)
    // still refused as before for a forged cookie, and a wrong client or redirect_uri stays a JSON 400
    const forged = await fetch(url, { redirect: 'manual', headers: { cookie: `sv_sso=${signToken('wrong-secret', 'session', { identity: { sub: 'smartvid:admin' } }, 600)}` } })
    assert.equal(forged.status, 401)
    assert.match(forged.headers.get('content-type'), /^text\/html/)
    assert.equal((await fetch(url.replace('client_id=cid', 'client_id=bad'), { redirect: 'manual' })).status, 400)
  } finally { srv.close() }
})

test('the no-cookie page works without any configured home and never contains a form', () => {
  const page = openFromSmartVideoPage({ smartvid: { publicKeyPem: 'x' } })
  assert.match(page, /Open Social from SmartVideo/)
  assert.doesNotMatch(page, /<form|<input|<a /)
  assert.match(openFromSmartVideoPage(undefined), /<h1>/)
})

test('first-time customers get a workspace name from the signed handoff or the app label, never from the browser', async () => {
  const hostApp = { label: 'SmartVideo AI' }
  assert.equal(workspaceName(claims(), hostApp), 'SmartVideo AI workspace')
  assert.equal(workspaceName(claims({ company: '  Acme   Ltd ' }), hostApp), 'Acme Ltd')
  assert.equal(workspaceName(claims({ company: '\u0000\n\t ' }), hostApp), 'SmartVideo AI workspace')
  assert.equal(workspaceName(claims({ company: 'x'.repeat(500) }), hostApp).length, 128)
  assert.equal(workspaceName(claims({ iss: 'go' }), undefined), 'go workspace')
  assert.equal(toPostmillIdentity(claims(), hostApp).company, 'SmartVideo AI workspace')
  // end to end: userinfo (what Postmill reads) carries it; the `company` query parameter of any request is ignored
  const cookie = cookieOf(await handoff(signHandoffJwt(A.priv, claims({ company: 'Acme Ltd' }))))
  const a = await fetch(`${base}/sso/authorize?client_id=cid&response_type=code&company=Evil&redirect_uri=${encodeURIComponent(redirectUri)}`, { redirect: 'manual', headers: { cookie } })
  const code = new URL(a.headers.get('location')).searchParams.get('code')
  const t = await fetch(`${base}/sso/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'cid', client_secret: 'csecret', code, redirect_uri: redirectUri }) })
  const u = await (await fetch(`${base}/sso/userinfo`, { headers: { authorization: `Bearer ${(await t.json()).access_token}` } })).json()
  assert.equal(u.company, 'Acme Ltd')
  assert.equal(u.sub, 'smartvid:user_2abc')
})

test('the handoff also sets a plain ss_brand cookie naming the host app, and nothing about identity is in it', async () => {
  const h = await handoff(signHandoffJwt(A.priv, claims()))
  const cookies = h.headers.getSetCookie()
  assert.equal(cookies.length, 2)
  assert.match(cookies[0], /^sv_sso=.*HttpOnly/)
  const brand = cookies.find((c) => c.startsWith('ss_brand='))
  assert.match(brand, /^ss_brand=smartvid; SameSite=Lax; Path=\/; Max-Age=31536000; Secure$/)
  assert.doesNotMatch(brand, /HttpOnly/) // the page script reads it to pick the icon
})

// ── v2.0.0 re-port (patch 0006): verified e-mail, sign-out, shared single-use store ──

test('userinfo marks the identity e-mail verified (the host only signs for a Clerk-verified primary e-mail), and still never merges apps', async () => {
  assert.equal(toPostmillIdentity(claims()).email_verified, true)
  const cookie = cookieOf(await handoff(signHandoffJwt(A.priv, claims())))
  const a = await fetch(`${base}/sso/authorize?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`, { redirect: 'manual', headers: { cookie } })
  const code = new URL(a.headers.get('location')).searchParams.get('code')
  const t = await fetch(`${base}/sso/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'cid', client_secret: 'csecret', code, redirect_uri: redirectUri }) })
  const u = await (await fetch(`${base}/sso/userinfo`, { headers: { authorization: `Bearer ${(await t.json()).access_token}` } })).json()
  assert.equal(u.email_verified, true)
  assert.equal(u.email, 'user_2abc@smartvid.sso.smartvid.app')
})

test('an app id that is an Object.prototype key is "unknown-app", not a crash or a match', () => {
  for (const iss of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(verifyHandoffJwt(signHandoffJwt(A.priv, claims({ iss })), hostApps).reason, 'unknown-app')
  }
})

test('logout: drops the broker cookie, returns a top-level browser to the host app it came from, and shows a link page inside a frame', async () => {
  const withHomes = { ...config, hostApps: { smartvid: { publicKeyPem: A.pub, label: 'SmartVideo AI', home: 'https://smartvid.app' }, go: { publicKeyPem: B.pub, label: 'GO', home: 'https://go.smartvid.app' } } }
  const srv = createServer(createHandler(withHomes))
  await new Promise((r) => srv.listen(0, r))
  const url = `http://127.0.0.1:${srv.address().port}/sso/logout`
  try {
    const top = await fetch(url, { redirect: 'manual', headers: { cookie: 'ss_brand=go; sv_sso=x', 'sec-fetch-dest': 'document' } })
    assert.equal(top.status, 302)
    assert.equal(top.headers.get('location'), 'https://go.smartvid.app/')
    assert.match(top.headers.get('set-cookie'), /^sv_sso=; HttpOnly; SameSite=Lax; Path=\/sso; Max-Age=0; Secure/)
    // framed: no redirect (it would load the host app inside the frame); the page links to the host with target=_top
    const framed = await fetch(url, { redirect: 'manual', headers: { cookie: 'ss_brand=smartvid', 'sec-fetch-dest': 'iframe' } })
    assert.equal(framed.status, 200)
    assert.match(framed.headers.get('set-cookie'), /Max-Age=0/)
    const page = await framed.text()
    assert.match(page, /signed out of Social/)
    assert.match(page, /href="https:\/\/smartvid\.app\/" target="_top"/)
    assert.doesNotMatch(page, /<form|<input|<script/i)
    // the destination is never taken from the request, and an unknown, forged or prototype-key brand cookie never redirects anywhere
    for (const brand of ['evil', '__proto__', 'constructor', '']) {
      const r = await fetch(`${url}?next=https://evil.example/&returnUrl=//evil.example`, { redirect: 'manual', headers: { cookie: `ss_brand=${brand}`, 'sec-fetch-dest': 'document' } })
      assert.equal(r.status, 200, brand)
      assert.equal(r.headers.get('location'), null)
    }
    // after logout /authorize has no cookie to use
    assert.equal((await fetch(`${url.replace('/logout', '/authorize')}?client_id=cid&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}`, { redirect: 'manual', headers: { cookie: 'sv_sso=' } })).status, 401)
  } finally { srv.close() }
})

// A tiny fake Redis: speaks just enough RESP for AUTH, SELECT and SET key value NX EX ttl (records every command).
async function fakeRedis({ password, mode = 'ok' } = {}) {
  const store = new Map()
  const log = []
  const srv = createTcpServer((sock) => {
    let buf = ''
    let authed = !password
    sock.on('data', (d) => {
      buf += d.toString()
      for (;;) {
        const m = /^\*(\d+)\r\n/.exec(buf)
        if (!m) return
        const n = Number(m[1])
        let rest = buf.slice(m[0].length)
        const args = []
        for (let i = 0; i < n; i++) {
          const l = /^\$(\d+)\r\n/.exec(rest)
          if (!l) return
          const len = Number(l[1])
          if (rest.length < l[0].length + len + 2) return
          args.push(rest.slice(l[0].length, l[0].length + len))
          rest = rest.slice(l[0].length + len + 2)
        }
        buf = rest
        log.push(args)
        const cmd = args[0].toUpperCase()
        if (mode === 'hang') return
        if (mode === 'error') { sock.write('-ERR boom\r\n'); continue }
        if (cmd === 'AUTH') { authed = args[args.length - 1] === password; sock.write(authed ? '+OK\r\n' : '-WRONGPASS invalid\r\n') }
        else if (!authed) sock.write('-NOAUTH Authentication required\r\n')
        else if (cmd === 'SELECT') sock.write('+OK\r\n')
        else if (cmd === 'SET') {
          if (args.includes('NX') && store.has(args[1])) sock.write('$-1\r\n')
          else { store.set(args[1], args[2]); sock.write('+OK\r\n') }
        } else sock.write('-ERR unknown\r\n')
      }
    })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  return { port: srv.address().port, store, log, close: () => srv.close() }
}

test('redis replay guard: first use wins, a replay (even from a second guard instance = second broker) is refused, ttl follows the token expiry', async () => {
  const redis = await fakeRedis()
  try {
    const url = `redis://127.0.0.1:${redis.port}`
    const g1 = createRedisReplayGuard({ url, now: () => 1000 })
    const g2 = createRedisReplayGuard({ url, now: () => 1000 })
    assert.equal(await g1.consume('smartvid:abc', 1060), true)
    assert.equal(await g1.consume('smartvid:abc', 1060), false)
    assert.equal(await g2.consume('smartvid:abc', 1060), false)
    assert.equal(await g2.consume('go:abc', 1060), true) // ids are scoped by the caller (app prefix)
    const set = redis.log.find((c) => c[0] === 'SET')
    assert.deepEqual(set.slice(2), ['1', 'NX', 'EX', '65']) // 60 s left + 5 s margin
    assert.match(set[1], /^smartvideo:sso:replay:[0-9a-f]{64}$/) // the id is hashed, never stored raw
    for (const bad of [['', 1060], [undefined, 1060], ['x', 'soon']]) assert.equal(await g1.consume(...bad), false)
  } finally { redis.close() }
})

test('redis replay guard fails CLOSED: unreachable, error reply, timeout and wrong password all refuse', async () => {
  const dead = await fakeRedis(); const deadPort = dead.port; dead.close()
  assert.equal(await createRedisReplayGuard({ url: `redis://127.0.0.1:${deadPort}` }).consume('a', nowSec() + 60), false)
  const err = await fakeRedis({ mode: 'error' })
  const hang = await fakeRedis({ mode: 'hang' })
  const auth = await fakeRedis({ password: 'right' })
  try {
    assert.equal(await createRedisReplayGuard({ url: `redis://127.0.0.1:${err.port}` }).consume('a', nowSec() + 60), false)
    assert.equal(await createRedisReplayGuard({ url: `redis://127.0.0.1:${hang.port}`, timeoutMs: 150 }).consume('a', nowSec() + 60), false)
    assert.equal(await createRedisReplayGuard({ url: `redis://:wrong@127.0.0.1:${auth.port}` }).consume('a', nowSec() + 60), false)
    assert.equal(await createRedisReplayGuard({ url: `redis://:right@127.0.0.1:${auth.port}/3` }).consume('a', nowSec() + 60), true)
    // the wrong-password attempt pipelined AUTH+SET, the server refused the SET (NOAUTH), so nothing was stored by it
    assert.deepEqual(auth.log.map((c) => c[0]), ['AUTH', 'SET', 'AUTH', 'SELECT', 'SET'])
    assert.equal(auth.store.size, 1)
  } finally { err.close(); hang.close(); auth.close() }
  assert.throws(() => parseRedisUrl('http://x'), /redis:\/\//)
})

test('with the redis guard, a handoff replay is refused over HTTP and an unreachable store refuses the login (fail closed)', async () => {
  const redis = await fakeRedis()
  const live = createServer(createHandler({ ...config, handoffGuard: createRedisReplayGuard({ url: `redis://127.0.0.1:${redis.port}`, prefix: 'h:' }), codeGuard: createRedisReplayGuard({ url: `redis://127.0.0.1:${redis.port}`, prefix: 'c:' }) }))
  await new Promise((r) => live.listen(0, r))
  const at = (jwt) => fetch(`http://127.0.0.1:${live.address().port}/sso/handoff?token=${encodeURIComponent(jwt)}`, { redirect: 'manual' })
  try {
    const jwt = signHandoffJwt(A.priv, claims())
    assert.equal((await at(jwt)).status, 302)
    const again = await at(jwt)
    assert.equal(again.status, 401)
    assert.equal((await again.json()).reason, 'replayed')
    redis.close()
    live.closeAllConnections?.()
    const dead = createServer(createHandler({ ...config, handoffGuard: createRedisReplayGuard({ url: 'redis://127.0.0.1:1' }) }))
    await new Promise((r) => dead.listen(0, r))
    const r = await fetch(`http://127.0.0.1:${dead.address().port}/sso/handoff?token=${encodeURIComponent(signHandoffJwt(A.priv, claims()))}`, { redirect: 'manual' })
    assert.equal(r.status, 401)
    assert.equal(r.headers.get('set-cookie'), null)
    dead.close()
  } finally { live.close() }
})

test('replayGuardsFromEnv: redis when a URL is configured, memory only when none (or forced), never silently', () => {
  assert.equal(replayGuardsFromEnv({}).store, 'memory')
  assert.equal(replayGuardsFromEnv({ REDIS_URL: 'redis://127.0.0.1:6379' }).store, 'redis')
  assert.equal(replayGuardsFromEnv({ SSO_REPLAY_REDIS_URL: 'redis://127.0.0.1:6379' }).store, 'redis')
  assert.equal(replayGuardsFromEnv({ REDIS_URL: 'redis://127.0.0.1:6379', SSO_REPLAY_STORE: 'memory' }).store, 'memory')
  assert.throws(() => replayGuardsFromEnv({ REDIS_URL: 'not a url' }))
})
