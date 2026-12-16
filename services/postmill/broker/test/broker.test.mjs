import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { generateKeyPairSync } from 'node:crypto'
import { createHandler } from '../src/server.mjs'
import { randomBytes } from 'node:crypto'
import { signHandoffJwt, verifyHandoffJwt, signToken, verifyToken, nowSec, createReplayGuard } from '../src/tokens.mjs'
import { toPostmillIdentity } from '../src/identity.mjs'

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
