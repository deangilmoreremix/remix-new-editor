// Playwright driver for patch 0006 on Postmill v2.0.0 (local rig, fake host, NO Clerk, nothing deployed).
// usage: node drive.cjs <flow...>   flows: arrive native assertions expiry logout api
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const fs = require('fs')
const { execSync } = require('child_process')
const crypto = require('crypto')
const R = '/tmp/claude-0/s/590833020237/scratchpad/v2parity/rig-data'
const OUT = process.env.OUT || `${R}/out`
fs.mkdirSync(OUT + '/screenshots', { recursive: true }); fs.mkdirSync(OUT + '/data', { recursive: true })
const PM = 'https://social.smartvid.test:6601'
const HOSTS = { smartvid: 'https://app.smartvid.test:6602', go: 'https://go.smartvid.test:6603' }
const keys = JSON.parse(fs.readFileSync(`${R}/run/hostkeys.json`, 'utf8'))
const sql = (s) => execSync('su postgres -c ' + JSON.stringify('psql -d pm_patched_smoke -At -F "|" -c ' + JSON.stringify('set search_path=postmill; ' + s))).toString().trim().split('\n').filter((l) => l && l !== 'SET').join('\n')
const redact = (u) => String(u).replace(/token=[^&]+/, 'token=<handoff>').replace(/code=[^&#]+/, 'code=<code>').replace(/state=[^&#]+/, 'state=<state>')
const results = {}
const record = (flow, key, value) => { (results[flow] ||= {})[key] = value; console.log(`[${flow}] ${key}:`, typeof value === 'object' ? JSON.stringify(value) : value) }
const launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--ignore-certificate-errors', '--no-sandbox', '--no-proxy-server'] })
const newCtx = (b) => b.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 })
const shot = (page, name) => page.screenshot({ path: `${OUT}/screenshots/${name}.png` })
const save = (name, obj) => fs.writeFileSync(`${OUT}/data/${name}.json`, JSON.stringify(obj, null, 2))

const b64u = (b) => Buffer.from(b).toString('base64url')
function handoffJwt(app, over = {}, { key = keys[app]?.priv || keys.evil.priv, alg = 'EdDSA' } = {}) {
  const iat = Math.floor(Date.now() / 1000)
  const claims = { iss: app, aud: 'postmill', sub: 'forge', email: 'f@example.com', ent: ['social'], iat, exp: iat + 60, jti: crypto.randomBytes(16).toString('hex'), ...over }
  const head = b64u(JSON.stringify({ alg, typ: 'JWT' })), body = b64u(JSON.stringify(claims))
  return `${head}.${body}.${b64u(crypto.sign(null, Buffer.from(`${head}.${body}`), crypto.createPrivateKey(key)))}`
}

// Host page -> fake postmill-session (real createHandler) -> iframe (or top window) on the handoff URL. NO clicks. Samples the frame while it loads.
async function openSocial(ctx, app, user, { mode = 'iframe', timeoutMs = 60000 } = {}) {
  const page = await ctx.newPage()
  const out = { app, user, mode, clicks: 0, popups: [], frameUrls: [], seen: { signInButton: false, companyField: false, passwordOrEmailInput: false, setupWizard: false, anyInput: false }, finalPath: null }
  ctx.on('page', (p) => { if (p !== page) out.popups.push(p.url()) })
  if (user) await page.goto(`${HOSTS[app]}/fake-sign-in?user=${user}`)
  page.on('framenavigated', (fr) => { out.frameUrls.push(redact(fr.url())) })
  await page.goto(`${HOSTS[app]}/social?mode=${mode}`)
  await page.waitForFunction(() => document.getElementById('s') && document.getElementById('s').dataset.status, null, { timeout: 15000 }).catch(() => {})
  out.functionStatus = await page.evaluate(() => document.getElementById('s')?.dataset.status || null).catch(() => null)
  out.functionLine = await page.evaluate(() => document.getElementById('s')?.textContent || null).catch(() => null)
  if (out.functionStatus !== '200') return { out, page }
  const t0 = Date.now()
  const target = () => (mode === 'iframe' ? page.frames().find((x) => x !== page.mainFrame()) : page.mainFrame())
  const sample = async () => {
    const fr = target(); if (!fr) return
    try {
      const s = await fr.evaluate(() => ({
        inputs: document.querySelectorAll('input,textarea').length,
        text: (document.body?.innerText || '').slice(0, 4000),
        path: location.pathname,
      }))
      if (s.inputs > 0) out.seen.anyInput = true
      if (/sign in with|continue with smartvideo|login with/i.test(s.text)) out.seen.signInButton = true
      if (/company/i.test(s.text) && s.inputs > 0) out.seen.companyField = true
      if (/\/setup/.test(s.path)) out.seen.setupWizard = true
      out.finalPath = s.path
    } catch {}
  }
  const done = (p) => /^\/(dashboard|launches|analytics|media|settings)(\/|$)/.test(p || '')
  while (Date.now() - t0 < timeoutMs) {
    await sample()
    if (done(out.finalPath)) break
    await page.waitForTimeout(120)
  }
  out.elapsedMs = Date.now() - t0
  await page.waitForTimeout(1500); await sample()
  return { out, page }
}

const flows = {}

// ---------------------------------------------------------------- arrive: seamless login, returning user, two host apps, direct visit, top-level redirect
flows.arrive = async (b) => {
  const f = 'arrive'
  const ctx = await newCtx(b)
  const a = await openSocial(ctx, 'smartvid', 'ada')
  record(f, 'ada first time (iframe)', { ...a.out, frameUrls: a.out.frameUrls.slice(-8) })
  await shot(a.page, 'a1-first-time-dashboard-in-host-iframe')
  const cookies = await ctx.cookies(PM)
  record(f, 'cookies on Postmill origin', cookies.map((c) => ({ name: c.name, httpOnly: c.httpOnly, secure: c.secure, sameSite: c.sameSite, path: c.path, domain: c.domain, ttlHours: c.expires > 0 ? +(((c.expires * 1000) - Date.now()) / 36e5).toFixed(2) : 'session' })))
  const users = sql(`select u.email,u."providerName",u."providerId",u."emailVerified",u.activated,u."isSuperAdmin",o.name,(o."setupCompletedAt" is not null) from "User" u join "UserOrganization" uo on uo."userId"=u.id join "Organization" o on o.id=uo."organizationId" order by u."createdAt"`)
  record(f, 'users after ada', users)
  record(f, 'role of ada in own org', sql(`select ar.key from "UserOrganization" uo join "AppRole" ar on ar.id=uo."roleId" join "User" u on u.id=uo."userId" where u."providerId"='smartvid:ada'`))
  record(f, 'session of ada (hours until expiry, revoked)', sql(`select round(extract(epoch from (s."expiresAt"-now()))/3600.0,2), s."revokedAt" is not null from "Session" s join "User" u on u.id=s."userId" where u."providerId"='smartvid:ada' order by s."createdAt" desc limit 1`))
  // user/self over the cookie: setupCompleted
  const self = await a.page.frames().find((x) => x !== a.page.mainFrame()).evaluate(async () => { const r = await fetch('/api/user/self', { credentials: 'include' }); return { status: r.status, body: await r.json().catch(() => null) } })
  record(f, '/user/self', { status: self.status, setupCompleted: self.body?.setupCompleted, email: self.body?.email })
  await ctx.close()

  // returning customer: brand-new browser context (no Postmill cookies), new handoff
  const ctx2 = await newCtx(b)
  const r = await openSocial(ctx2, 'smartvid', 'ada')
  record(f, 'ada returning', { functionStatus: r.out.functionStatus, finalPath: r.out.finalPath, elapsedMs: r.out.elapsedMs, anyInput: r.out.seen.anyInput, setupWizard: r.out.seen.setupWizard })
  record(f, 'ada user rows', sql(`select count(*) from "User" where "providerId"='smartvid:ada'`))
  await shot(r.page, 'a2-returning-dashboard')
  await ctx2.close()

  // two users with the SAME real e-mail (shared@example.com): bo on smartvid, bo on go, ada on smartvid -> three separate accounts
  const c3 = await newCtx(b); const bo1 = await openSocial(c3, 'smartvid', 'bo'); await shot(bo1.page, 'a3-bo-on-smartvid'); await c3.close()
  const c4 = await newCtx(b); const bo2 = await openSocial(c4, 'go', 'bo'); await shot(bo2.page, 'a4-same-clerk-id-on-go-app'); await c4.close()
  record(f, 'bo smartvid', { status: bo1.out.functionStatus, path: bo1.out.finalPath })
  record(f, 'bo go', { status: bo2.out.functionStatus, path: bo2.out.finalPath })
  record(f, 'separate accounts, same real e-mail', sql(`select u."providerId",u.email,o.id is not null as has_org,o.name from "User" u join "UserOrganization" uo on uo."userId"=u.id join "Organization" o on o.id=uo."organizationId" where u."providerId" in ('smartvid:ada','smartvid:bo','go:bo') order by u."providerId"`))
  record(f, 'org of go:bo differs from smartvid:bo', sql(`select count(distinct uo."organizationId") from "UserOrganization" uo join "User" u on u.id=uo."userId" where u."providerId" in ('smartvid:bo','go:bo')`))

  // direct visit to Postmill without any handoff: no form, the "open from SmartVideo" page
  const c5 = await newCtx(b); const p5 = await c5.newPage()
  const resp = []
  p5.on('response', (r) => { if (/\/sso\/authorize/.test(r.url())) resp.push({ status: r.status(), ct: r.headers()['content-type'], cache: r.headers()['cache-control'] }) })
  await p5.goto(PM + '/'); await p5.waitForTimeout(6000)
  record(f, 'direct visit', { url: redact(p5.url()), authorizeResponses: resp, inputs: await p5.locator('input,button,form').count(), h1: await p5.locator('h1').first().textContent().catch(() => null), links: await p5.locator('a').evaluateAll((as) => as.map((a) => a.href)) })
  await shot(p5, 'a5-direct-visit-no-handoff'); await c5.close()

  // top-level redirect arrival instead of the iframe (user "moved")
  const c6 = await newCtx(b); const t = await openSocial(c6, 'smartvid', 'moved', { mode: 'top' })
  record(f, 'top-level arrival', { status: t.out.functionStatus, finalPath: t.out.finalPath, anyInput: t.out.seen.anyInput, url: redact(t.page.url()) })
  await shot(t.page, 'a6-top-level-arrival-dashboard'); await c6.close()
}

// ---------------------------------------------------------------- native routes unreachable
flows.native = async (b) => {
  const f = 'native'
  const ctx = await newCtx(b); const page = await ctx.newPage()
  const probe = async (method, path, body) => { const r = await ctx.request.fetch(PM + path, { method, maxRedirects: 0, headers: { origin: PM, 'content-type': 'application/json' }, data: body ? JSON.stringify(body) : undefined }); return { status: r.status() } }
  const rows = []
  const api = [
    ['POST', '/api/auth/register', { email: 'x@example.com', password: 'Passw0rd!123', company: 'x', provider: 'LOCAL' }],
    ['POST', '/api/auth/login', { email: 'x@example.com', password: 'Passw0rd!123', provider: 'LOCAL' }],
    ['POST', '/api/auth/forgot', { email: 'x@example.com' }],
    ['POST', '/api/auth/forgot-return', { token: 'x', password: 'Passw0rd!123', repeatPassword: 'Passw0rd!123' }],
    ['POST', '/api/auth/activate', { code: 'x' }],
    ['POST', '/api/auth/verify-email', { code: 'x' }],
    ['POST', '/api/auth/resend-activation', { email: 'x@example.com' }],
    ['POST', '/api/auth/native/v1/oauth/GENERIC/exists', { code: 'x', state: 'x' }],
    ['GET', '/api/auth/oauth-mobile-callback?code=x&state=y'],
    ['GET', '/api/auth/oauth/GITHUB'], ['GET', '/api/auth/oauth/GOOGLE'], ['GET', '/api/auth/oauth/LOCAL'],
    ['POST', '/api/auth/oauth/GITHUB/exists', { code: 'x', state: 'x' }],
    ['GET', '/api/auth/oauth/GENERIC'],
    ['GET', '/api/auth/can-register'], ['POST', '/api/auth/refresh', {}],
  ]
  for (const [m, p, body] of api) rows.push({ route: `${m} ${p.split('?')[0]}`, ...(await probe(m, p, body)) })
  // frontend pages
  const fe = []
  for (const p of ['/auth/register', '/auth/forgot', '/auth/forgot/abc', '/auth/activate/abc', '/auth/verify-email/abc', '/auth/native/login', '/auth/native/register', '/auth/callback/apple']) {
    const rr = await ctx.request.get(PM + p, { maxRedirects: 0 }); const r = { status: rr.status(), loc: rr.headers()['location'] || null }
    // follow in the browser to see where it lands
    const pg = await ctx.newPage(); await pg.goto(PM + p); await pg.waitForTimeout(1500)
    fe.push({ page: p, rawFetch: r.status, location: r.loc ? redact(new URL(r.loc, PM).pathname) : null, landed: redact(new URL(pg.url()).pathname) })
    await pg.close()
  }
  record(f, 'backend routes (status as seen through the edge)', rows)
  record(f, 'frontend pages', fe)
  // sign-in start page in SSO mode: no inputs
  await page.goto(PM + '/auth/login'); await page.waitForTimeout(3500)
  record(f, '/auth/login content', { inputs: await page.locator('input').count(), url: redact(page.url()) })
  await ctx.close()
}

// ---------------------------------------------------------------- assertions: expired / replayed / tampered / wrong audience ...
flows.assertions = async (b) => {
  const f = 'assertions'
  const ctx = await newCtx(b)
  const call = async (label, jwt) => {
    const r = await ctx.request.get(`${PM}/sso/handoff?token=${encodeURIComponent(jwt)}`, { maxRedirects: 0 })
    let reason = null; if (r.status() === 401) reason = (await r.json().catch(() => ({}))).reason
    const row = { status: r.status(), reason, setCookie: !!r.headers()['set-cookie'] }
    record(f, label, row); return row
  }
  const now = Math.floor(Date.now() / 1000)
  await call('valid (control)', handoffJwt('smartvid', { sub: 'forge_ok' }))
  const replay = handoffJwt('smartvid', { sub: 'forge_replay' })
  await call('replay: first use', replay); await call('replay: second use', replay)
  await call('expired (exp in the past)', handoffJwt('smartvid', { iat: now - 200, exp: now - 100 }))
  await call('ttl too long (3600 s)', handoffJwt('smartvid', { exp: now + 3600 }))
  await call('wrong audience', handoffJwt('smartvid', { aud: 'other-service' }))
  await call('signed with another app key (go key claiming smartvid)', handoffJwt('smartvid', {}, { key: keys.go.priv }))
  await call('signed with an unregistered key', handoffJwt('smartvid', {}, { key: keys.evil.priv }))
  await call('unknown issuer', handoffJwt('nobody'))
  await call('no entitlement claim', handoffJwt('smartvid', { ent: [] }))
  await call('no jti', handoffJwt('smartvid', { jti: undefined }))
  await call('alg none', 'eyJhbGciOiJub25lIn0.' + b64u(JSON.stringify({ iss: 'smartvid', aud: 'postmill', sub: 'x', ent: ['social'], iat: now, exp: now + 60, jti: 'x'.repeat(20) })) + '.')
  const good = handoffJwt('smartvid', { sub: 'forge_t' }).split('.')
  await call('tampered payload (sub changed after signing)', [good[0], b64u(JSON.stringify({ iss: 'smartvid', aud: 'postmill', sub: 'admin', ent: ['social'], iat: now, exp: now + 60, jti: 'y'.repeat(20) })), good[2]].join('.'))
  await call('prototype-key issuer', handoffJwt('constructor'))
  await call('garbage', 'not-a-jwt')
  // fake host: unpaid / unverified / unsigned never get a URL
  for (const [label, user] of [['unpaid customer', 'unpaid'], ['unverified e-mail', 'unverified'], ['not signed in', null]]) {
    const c = await newCtx(b); const o = await openSocial(c, 'smartvid', user)
    record(f, `host: ${label}`, { postmillSessionStatus: o.out.functionStatus, line: o.out.functionLine, iframes: await o.page.locator('iframe').evaluateAll((fs) => fs.map((x) => x.getAttribute('src') || '')) })
    if (label === 'unpaid customer') await shot(o.page, 'b1-unpaid-no-session')
    await c.close()
  }
  record(f, 'Postmill users created by rejected/unpaid attempts', sql(`select count(*) from "User" where "providerId" like '%forge%' or "providerId" like '%unpaid%' or "providerId" like '%unverified%'`))
  record(f, 'valid control created exactly the forge_ok user', sql(`select "providerId" from "User" where "providerId" like '%forge%'`))
  // the handoff cookie of the control user, but a modified one / none
  const bad = await ctx.request.get(`${PM}/sso/authorize?client_id=x&response_type=code&redirect_uri=${encodeURIComponent(PM + '/settings')}`, { maxRedirects: 0 })
  record(f, 'authorize with a wrong client id', bad.status())
  await ctx.close()
}

// ---------------------------------------------------------------- expiry / refresh does not extend / revocation / logout
flows.logout = async (b) => {
  const f = 'logout'
  const ctx = await newCtx(b)
  const a = await openSocial(ctx, 'smartvid', 'ada')
  const page = a.page
  record(f, 'arrived', { path: a.out.finalPath })
  const exp0 = sql(`select s."expiresAt"::text from "Session" s join "User" u on u.id=s."userId" where u."providerId"='smartvid:ada' and s."revokedAt" is null order by s."createdAt" desc limit 1`)
  const frame = page.frames().find((x) => x !== page.mainFrame())
  // no sliding extension: calls + refresh
  await frame.evaluate(async () => { for (let i = 0; i < 3; i++) await fetch('/api/user/self', { credentials: 'include' }) })
  const refresh = await frame.evaluate(async () => { const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' }); return r.status })
  const exp1 = sql(`select s."expiresAt"::text from "Session" s join "User" u on u.id=s."userId" where u."providerId"='smartvid:ada' and s."revokedAt" is null order by s."createdAt" desc limit 1`)
  record(f, 'refresh status / session expiry unchanged by API calls and a refresh', { refresh, before: exp0, after: exp1, unchanged: exp0 === exp1 })
  // keep the cookies to replay after logout
  const jar = await ctx.cookies(PM)
  const authCookie = jar.find((c) => c.name === 'auth')?.value, refreshCookie = jar.find((c) => c.name === 'refresh_token')?.value
  // drive the UI: avatar menu -> Logout -> confirm
  let ui = 'driven through the UI'
  try {
    await frame.locator('[data-tooltip-id="tooltip"]').first().waitFor({ timeout: 3000 }).catch(() => {})
    const menu = frame.getByRole('button', { name: /account|profile|user|menu/i }).first()
    await frame.locator('button:has(img[alt*="avatar" i]), button:has(img[src*="gravatar"]), [data-testid="user-avatar-menu"]').first().click({ timeout: 4000 })
    await frame.getByText(/^Logout$/).first().click({ timeout: 4000 })
    await frame.getByRole('button', { name: /yes,? logout/i }).click({ timeout: 4000 })
  } catch (e) {
    ui = 'UI click path failed (' + String(e.message).split('\n')[0].slice(0, 80) + '); did the same two steps the UI does: POST /user/logout then navigate to /auth/logout'
    await frame.evaluate(async () => { const csrf = (document.cookie.match(/csrf[^=]*=([^;]+)/) || [])[1]; await fetch('/api/user/logout', { method: 'POST', credentials: 'include', headers: csrf ? { 'x-csrf-token': csrf } : {} }); location.href = '/auth/logout' })
  }
  record(f, 'logout driven by', ui)
  await page.waitForTimeout(3500)
  const f2 = page.frames().find((x) => x !== page.mainFrame())
  record(f, 'after logout: frame url', redact(f2?.url()))
  record(f, 'after logout: frame text', (await f2?.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => null)))
  record(f, 'after logout: frame link', await f2?.locator('a').evaluateAll((as) => as.map((a) => ({ href: a.href, target: a.target }))).catch(() => null))
  await shot(page, 'c1-logout-in-iframe-returns-to-host-link')
  record(f, 'sessions of ada (revoked?)', sql(`select count(*) filter (where "revokedAt" is not null), count(*) filter (where "revokedAt" is null and "expiresAt" > now()) from "Session" s join "User" u on u.id=s."userId" where u."providerId"='smartvid:ada'`))
  const after = await ctx.cookies(PM)
  record(f, 'cookies left on Postmill origin', after.map((c) => c.name))
  // click the link (user gesture) -> top window goes to the host
  await f2.locator('a').first().click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(1500)
  record(f, 'after clicking the link: top window url', redact(page.url()))
  // replay the old cookies directly against the API: revoked session must not work
  const replayCtx = await newCtx(b)
  await replayCtx.addCookies([{ name: 'auth', value: authCookie, url: PM }, { name: 'refresh_token', value: refreshCookie, url: PM }])
  const rq = (m, u, d) => replayCtx.request.fetch(PM + u, { method: m, maxRedirects: 0, headers: { origin: PM, 'content-type': 'application/json', auth: authCookie }, data: d })
  const replay = { self: (await rq('GET', '/api/user/self')).status(), refresh: (await rq('POST', '/api/auth/refresh', '{}')).status(), selfWithAuthHeader: (await replayCtx.request.get(PM + '/api/user/self', { headers: { auth: authCookie } })).status() }
  record(f, 'replay of the old auth + refresh cookies after logout', replay)
  // the broker cookie is gone: /auth/login cannot sign the customer straight back in
  const c2 = await newCtx(b); const p2 = await c2.newPage()
  await p2.goto(PM + '/auth/login'); await p2.waitForTimeout(6000)
  record(f, 'visiting /auth/login after logout (fresh context) ends at', { url: redact(p2.url()), h1: await p2.locator('h1').first().textContent().catch(() => null) })
  await shot(p2, 'c2-after-logout-no-resurrection'); await c2.close()

  // top-level logout: redirect straight to the host app
  const ctx3 = await newCtx(b); const t = await openSocial(ctx3, 'go', 'bo', { mode: 'top' })
  await t.page.goto(PM + '/auth/logout'); await t.page.waitForTimeout(2500)
  record(f, 'top-level /auth/logout lands on', redact(t.page.url()))
  await shot(t.page, 'c3-top-level-logout-back-at-host')
  await ctx3.close()

  // session expiry (time shift: the stored expiry is moved into the past, nothing else changes) and an explicit expiry of a fresh session
  const ctx4 = await newCtx(b); const e = await openSocial(ctx4, 'smartvid', 'ada')
  const jar4 = await ctx4.cookies(PM)
  sql(`update "Session" set "expiresAt" = now() - interval '1 minute' where "userId" = (select id from "User" where "providerId"='smartvid:ada') and "revokedAt" is null`)
  const ex = await e.page.frames().find((x) => x !== e.page.mainFrame()).evaluate(async () => ({ self: (await fetch('/api/user/self', { credentials: 'include' })).status, refresh: (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' })).status }))
  record(f, 'expired session (stored expiry moved to the past): /user/self and /auth/refresh', ex)
  const npLog = []; const np = await ctx4.newPage(); np.on('response', (r) => { if (/user\/self|auth\/refresh|\/sso\//.test(r.url())) npLog.push(r.status() + ' ' + r.url().replace(/\?.*/, '')) }); await np.goto(PM + '/dashboard').catch(() => {}); await np.waitForTimeout(9000)
  record(f, 'expired session: reopening /dashboard top-level ends at', { url: redact(np.url()), h1: await np.locator('h1').first().textContent().catch(() => null), dashboardVisible: await np.getByText(/Good (morning|afternoon|evening|night)/).count() })
  record(f, 'expired session: responses seen by the reopened page', npLog)
  await shot(np, 'd1-expired-session-needs-fresh-handoff')
  // the 10 minute broker cookie is what silently re-issued the session above (the host verified the customer < 10 min ago).
  // Once it is gone (10 minutes after the handoff, or after sign-out) an expired session cannot come back without the host:
  sql(`update "Session" set "expiresAt" = now() - interval '1 minute' where "revokedAt" is null`)
  const ck = await ctx4.cookies(PM + '/sso/x'); await ctx4.clearCookies({ name: 'sv_sso' })
  record(f, 'sv_sso cookie present before clearing (path /sso)', ck.some((c) => c.name === 'sv_sso'))
  const npLog2 = []; const np2 = await ctx4.newPage(); np2.on('response', (r) => { if (/user\/self|auth\/refresh|\/sso\//.test(r.url())) npLog2.push(r.status() + ' ' + r.url().replace(/\?.*/, '')) })
  await np2.goto(PM + '/dashboard').catch(() => {}); await np2.waitForTimeout(8000)
  record(f, 'expired session AND broker cookie gone: ends at', { url: redact(np2.url()), responses: npLog2 })
  await shot(np2, 'd2-expired-and-broker-cookie-gone-back-to-host')
  // a fresh host assertion gives a new session again
  const again = await openSocial(ctx4, 'smartvid', 'ada'); record(f, 'fresh handoff after expiry', { path: again.out.finalPath })
  await ctx4.close()
}

// ---------------------------------------------------------------- public API key still works for an SSO org (not an escape hatch for unpaid users: those never get an org)
flows.api = async (b) => {
  const f = 'api'
  const ctx = await newCtx(b); const a = await openSocial(ctx, 'go', 'bo')
  const key = sql(`select o."apiKey" from "Organization" o join "UserOrganization" uo on uo."organizationId"=o.id join "User" u on u.id=uo."userId" where u."providerId"='go:bo' limit 1`)
  const r1 = await ctx.request.get(`${PM}/api/public/v1/integrations`, { headers: { Authorization: key } })
  const r2 = await ctx.request.get(`${PM}/api/public/v1/integrations`, { headers: { Authorization: 'not-a-key' } })
  record(f, 'public API with the org key / with a wrong key', { withKey: r1.status(), wrongKey: r2.status() })
  await ctx.close()
}

;(async () => {
  const b = await launch()
  const want = process.argv.slice(2)
  for (const name of want) { console.log('=== flow', name); try { await flows[name](b) } catch (e) { console.log('FLOW ERROR', name, e); record(name, 'error', String(e).slice(0, 300)) } }
  save('results-' + want.join('-'), results)
  await b.close()
})()
