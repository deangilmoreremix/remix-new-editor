// Identity broker: host-app handoff -> cookie -> OIDC authorize/token/userinfo for Postmill's generic provider.
import { createServer } from 'node:http'
import { timingSafeEqual, randomBytes } from 'node:crypto'
import { signToken, verifyToken, verifyHandoffJwt, createReplayGuard } from './tokens.mjs'
import { toPostmillIdentity } from './identity.mjs'
import { openFromSmartVideoPage, safeHome } from './pages.mjs'
import { createRedisReplayGuard } from './replay-redis.mjs'

const CODE_TTL = 60
const COOKIE_TTL = 600
const ACCESS_TTL = 3600
const COOKIE_NAME = 'sv_sso'
const BRAND_COOKIE = 'ss_brand'

export function loadConfig(env = process.env) {
  const need = (k) => { if (!env[k]) throw new Error(`${k} is required`); return env[k] }
  const hostApps = JSON.parse(need('SSO_HOST_APPS')) // { "smartvid": { "publicKeyPem": "...", "label": "SmartVideo AI", "home": "https://smartvid.app" }, ... }
  return {
    secret: need('SSO_SIGNING_SECRET'),
    clientId: need('SSO_CLIENT_ID'),
    clientSecret: need('SSO_CLIENT_SECRET'),
    frontendUrl: need('FRONTEND_URL').replace(/\/$/, ''),
    secureCookie: env.SSO_INSECURE_COOKIE !== '1',
    hostApps,
  }
}

const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
const readCookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1]
const readBody = (req) => new Promise((resolve) => { let d = ''; req.on('data', (c) => { d += c; if (d.length > 16_384) req.destroy() }); req.on('end', () => resolve(new URLSearchParams(d))) })
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)) }
const html = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" }); res.end(body) }
const redirect = (res, location, headers = {}) => { res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...headers }); res.end() }

export function createHandler(config) {
  // Single use: a handoff token (by app + jti) and an authorization code can each be redeemed once. Per process (see tokens.mjs).
  const handoffs = config.handoffGuard ?? createReplayGuard()
  const codes = config.codeGuard ?? createReplayGuard()
  return async function handler(req, res) {
    const url = new URL(req.url, 'http://broker.local')
    const path = url.pathname.replace(/^\/sso/, '') || '/'
    try {
      // 1. Host app hands the browser over with a short-lived signed token.
      if (req.method === 'GET' && path === '/handoff') {
        const r = verifyHandoffJwt(url.searchParams.get('token'), config.hostApps)
        if (!r.ok) return json(res, 401, { error: 'invalid_handoff', reason: r.reason })
        const jti = r.claims.jti
        if (typeof jti !== 'string' || jti.length < 16) return json(res, 401, { error: 'invalid_handoff', reason: 'no-jti' })
        if (!(await handoffs.consume(`${r.claims.iss}:${jti}`, r.claims.exp))) return json(res, 401, { error: 'invalid_handoff', reason: 'replayed' })
        const cookie = signToken(config.secret, 'session', { identity: toPostmillIdentity(r.claims, config.hostApps[r.claims.iss]) }, COOKIE_TTL)
        const flags = `HttpOnly; SameSite=Lax; Path=/sso; Max-Age=${COOKIE_TTL}${config.secureCookie ? '; Secure' : ''}`
        // Which SmartVideo app the customer came from, so SmartSocial shows that app's icon set (patch 0007). Not a secret and not
        // an identity: a plain cookie the page script may read, a year long; the frontend ignores anything but a known value.
        const brandCookie = /^[a-z0-9_-]{1,16}$/.test(r.claims.iss) ? [`${BRAND_COOKIE}=${r.claims.iss}; SameSite=Lax; Path=/; Max-Age=31536000${config.secureCookie ? '; Secure' : ''}`] : []
        return redirect(res, `${config.frontendUrl}/`, { 'Set-Cookie': [`${COOKIE_NAME}=${cookie}; ${flags}`, ...brandCookie] })
      }
      // 2. Postmill sends the browser here (generic OIDC authUrl).
      if (req.method === 'GET' && path === '/authorize') {
        const redirectUri = url.searchParams.get('redirect_uri')
        if (url.searchParams.get('client_id') !== config.clientId || url.searchParams.get('response_type') !== 'code') return json(res, 400, { error: 'invalid_request' })
        if (redirectUri !== `${config.frontendUrl}/settings`) return json(res, 400, { error: 'invalid_redirect_uri' })
        const session = verifyToken(config.secret, 'session', readCookie(req, COOKIE_NAME))
        // Someone opened Postmill directly (or the 10 minute cookie ran out): there is no login here, so answer with a
        // small page that sends them back to the SmartVideo app, not raw JSON.
        if (!session) return html(res, 401, openFromSmartVideoPage(config.hostApps))
        const code = signToken(config.secret, 'code', { identity: session.identity, redirectUri, n: randomBytes(12).toString('hex') }, CODE_TTL)
        const back = new URL(redirectUri)
        back.searchParams.set('code', code)
        const state = url.searchParams.get('state')
        if (state) back.searchParams.set('state', state)
        return redirect(res, back.toString())
      }
      // 3. Postmill's backend exchanges the code.
      if (req.method === 'POST' && path === '/token') {
        const form = await readBody(req)
        if (form.get('grant_type') !== 'authorization_code' || form.get('client_id') !== config.clientId || !safeEq(form.get('client_secret') || '', config.clientSecret)) return json(res, 401, { error: 'invalid_client' })
        const code = verifyToken(config.secret, 'code', form.get('code'))
        if (!code || code.redirectUri !== form.get('redirect_uri')) return json(res, 400, { error: 'invalid_grant' })
        if (!(await codes.consume(form.get('code'), code.exp))) return json(res, 400, { error: 'invalid_grant' })
        return json(res, 200, { access_token: signToken(config.secret, 'access', { identity: code.identity }, ACCESS_TTL), token_type: 'Bearer', expires_in: ACCESS_TTL })
      }
      // 4. Postmill's backend reads the profile.
      if (req.method === 'GET' && path === '/userinfo') {
        const token = (req.headers.authorization || '').replace(/^Bearer /, '')
        const access = verifyToken(config.secret, 'access', token)
        if (!access) return json(res, 401, { error: 'invalid_token' })
        return json(res, 200, access.identity)
      }
      // 5. Sign-out (Postmill's frontend sends the browser here after it revoked the Postmill sessions). Drops the short handoff
      // cookie, so /authorize cannot sign the customer straight back in, and returns the browser to the SmartVideo app it came from.
      // The destination is only ever a `home` from this broker's own SSO_HOST_APPS, chosen by the ss_brand cookie (the app id the
      // handoff recorded); never a value from the request. Without a known app it shows the "open Social from SmartVideo" page.
      if ((req.method === 'GET' || req.method === 'POST') && path === '/logout') {
        const flags = `HttpOnly; SameSite=Lax; Path=/sso; Max-Age=0${config.secureCookie ? '; Secure' : ''}`
        const brand = readCookie(req, BRAND_COOKIE) ?? ''
        const home = Object.hasOwn(config.hostApps, brand) ? safeHome(config.hostApps[brand]?.home) : null
        // Inside the host app's iframe a redirect would load the host app INSIDE the frame, and a script cannot leave the frame without a
        // click; so a framed request gets the page with a link that targets the top window, and a top-level request is redirected.
        const framed = ['iframe', 'frame', 'embed', 'object'].includes(String(req.headers['sec-fetch-dest'] || ''))
        if (home && !framed) return redirect(res, home, { 'Set-Cookie': `${COOKIE_NAME}=; ${flags}` })
        res.setHeader('Set-Cookie', `${COOKIE_NAME}=; ${flags}`)
        return html(res, 200, openFromSmartVideoPage(config.hostApps, { signedOut: true }))
      }
      if (path === '/health') return json(res, 200, { status: 'ok' })
      return json(res, 404, { error: 'not_found' })
    } catch (err) {
      return json(res, 500, { error: 'server_error' })
    }
  }
}

/**
 * Single-use stores for a real deployment: Redis (shared by every instance, survives restarts, fails closed) when SSO_REPLAY_REDIS_URL or
 * REDIS_URL is set, else the in-memory guards (one process only; SSO_REPLAY_STORE=memory forces this for local runs).
 */
export function replayGuardsFromEnv(env = process.env) {
  const url = env.SSO_REPLAY_STORE === 'memory' ? '' : env.SSO_REPLAY_REDIS_URL || env.REDIS_URL || ''
  if (!url) return { handoffGuard: createReplayGuard(), codeGuard: createReplayGuard(), store: 'memory' }
  return {
    handoffGuard: createRedisReplayGuard({ url, prefix: 'smartvideo:sso:handoff:' }),
    codeGuard: createRedisReplayGuard({ url, prefix: 'smartvideo:sso:code:' }),
    store: 'redis',
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { store, ...guards } = replayGuardsFromEnv()
  const config = { ...loadConfig(), ...guards }
  console.log(`sso replay store: ${store}`)
  const port = Number(process.env.SSO_PORT || 5100)
  createServer(createHandler(config)).listen(port, () => console.log(`sso broker on :${port}`))
}
