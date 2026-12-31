// FAKE host app (no Clerk, no production): mimics the `/social` page and `postmill-session` of a SmartVideo app.
// The signed-in "customer" is a plain cookie `fake_session=<user id>` set by /fake-sign-in (stands in for Clerk's verified session). Everything
// after that is the repo's REAL netlify/functions/postmill-session.js createHandler (entitlement + verified e-mail checks, Ed25519 signing, 60 s TTL,
// jti) with only the Clerk REST lookup replaced by the table below. Usage: node host.mjs <app id: smartvid|go> <port>
import https from 'node:https'
import fs from 'node:fs'
const [, , app, port] = process.argv
const RUN = process.env.RUN
const keys = JSON.parse(fs.readFileSync(`${RUN}/hostkeys.json`, 'utf8'))
process.env.CLERK_SECRET_KEY = 'sk_test_local_fake'
process.env.POSTMILL_SSO_PRIVATE_KEY = process.env.USE_EVIL_KEY === '1' ? keys.evil.priv : keys[app].priv
process.env.POSTMILL_URL = 'https://social.smartvid.test:6601'
process.env.POSTMILL_HOST_APP = process.env.HOST_APP_ID || app
process.env.POSTMILL_WAKE_PROBE = 'off'
const verified = (e) => ({ id: 'e1', email_address: e, verification: { status: 'verified' } })
const mk = (first, email, meta = {}, ver = true) => ({ first_name: first, last_name: 'Local', primary_email_address_id: 'e1', email_addresses: [ver ? verified(email) : { id: 'e1', email_address: email, verification: { status: 'unverified' } }], public_metadata: meta })
// user table: id -> { clerk user, entitled }  (entitled puts the Clerk Billing feature into the session claims, as withClerkAuth would)
const USERS = {
  ada: { u: mk('Ada', 'shared@example.com'), entitled: true },
  bo: { u: mk('Bo', 'shared@example.com'), entitled: true },      // same real e-mail as ada, different Clerk id (and used on both hosts)
  unpaid: { u: mk('Unpaid', 'unpaid@example.com'), entitled: false },
  unverified: { u: mk('Unver', 'unver@example.com', {}, false), entitled: true },
  legacy: { u: mk('Legacy', 'legacy@example.com', { legacy_access: true }), entitled: false },
  moved: { u: mk('Moved', 'old@example.com'), entitled: true },
}
const fn = await import('/home/user/remix-new-editor/netlify/functions/postmill-session.js')
const fakeClerk = async (url) => {
  const id = decodeURIComponent(String(url).split('/users/')[1])
  return USERS[id] ? { ok: true, status: 200, json: async () => USERS[id].u } : { ok: false, status: 404, json: async () => ({}) }
}
const handler = fn.createHandler({ fetchImpl: fakeClerk })
const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1]
const page = (body) => `<!doctype html><meta charset=utf-8><title>${app} host</title><body style="margin:0;font:14px sans-serif;background:#111;color:#eee"><div style="padding:8px 12px;border-bottom:1px solid #333">Fake SmartVideo host <b id=app>${app}</b> on :${port} (no Clerk). <a style="color:#8ab4ff" href="/social">/social</a></div>${body}`
https.createServer({ key: fs.readFileSync(`${RUN}/key.pem`), cert: fs.readFileSync(`${RUN}/cert.pem`) }, async (req, res) => {
  const u = new URL(req.url, 'https://x')
  const send = (code, body, h = {}) => { res.writeHead(code, { 'content-type': 'text/html', 'cache-control': 'no-store', ...h }); res.end(body) }
  if (u.pathname === '/fake-sign-in') {
    return send(200, page(`<p id=ok>fake sign-in as ${u.searchParams.get('user')}</p>`), { 'set-cookie': `fake_session=${u.searchParams.get('user')}; Path=/; Secure; SameSite=Lax` })
  }
  if (u.pathname === '/fake-sign-out') return send(200, page('<p id=ok>fake sign-out</p>'), { 'set-cookie': 'fake_session=; Path=/; Max-Age=0; Secure; SameSite=Lax' })
  if (u.pathname === '/.netlify/functions/postmill-session') {
    const userId = cookie(req, 'fake_session')
    const known = userId && USERS[userId]
    const auth = known ? { userId, claims: { fea: known.entitled ? ['o:smartvideo_full_access'] : [] } } : undefined
    const r = await handler({ httpMethod: req.method, headers: req.headers, auth })
    res.writeHead(r.statusCode, r.headers); return res.end(r.body)
  }
  if (u.pathname === '/social') {
    // as SocialPage.js: ask postmill-session, then show the returned handoff URL in an iframe (mode=top: navigate the top window instead)
    const mode = u.searchParams.get('mode') || 'iframe'
    return send(200, page(`<div id=s>asking postmill-session...</div><div id=host style="display:flex"><iframe id=f title=Social allow="clipboard-write; fullscreen" style="width:1200px;height:760px;border:0;background:#09090b"></iframe></div>
<script>
fetch('/.netlify/functions/postmill-session',{method:'POST',credentials:'include'}).then(async r=>{const b=await r.json().catch(()=>({}));document.getElementById('s').textContent='postmill-session -> '+r.status+' '+(b.error||b.status||'url');document.getElementById('s').dataset.status=r.status;
 if(b.url){ if('${mode}'==='top'){location.replace(b.url)} else {document.getElementById('f').src=b.url} } })
</script>`))
  }
  send(200, page('<p>host home</p>'))
}).listen(Number(port), '127.0.0.1', () => console.log(app, 'fake host on', port))
