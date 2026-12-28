// A host app (remix = smartvid.app / ohb = go.smartvid.app) with its REAL postmill-session function behind the REAL withClerkAuth,
// verifying SIMULATED Clerk tokens (clerksim.mjs). Only the Clerk REST user lookup is faked. Also serves a tiny framing page.
import https from 'node:https'
import fs from 'node:fs'
const [, , which, port] = process.argv
const root = which === 'ohb' ? '/home/user/OpenHiggsBolt' : '/home/user/remix-new-editor'
const keys = JSON.parse(fs.readFileSync('/tmp/pm-e2e/run/hostkeys.json', 'utf8'))
const app = which === 'ohb' ? 'go' : 'smartvid'
if (which !== 'other') {
  process.env.CLERK_SECRET_KEY = 'sk_test_local_simulated'
  process.env.CLERK_JWKS_URL = 'https://clerk.smartvid.test:5620/jwks.json'
  process.env.CLERK_ISSUER = 'https://clerk.smartvid.test:5620'
  process.env.POSTMILL_SSO_PRIVATE_KEY = (process.env.WRONG_KEY ? fs.readFileSync('/tmp/pm-e2e/run/wrongkey.pem', 'utf8') : keys[app].priv)
  process.env.POSTMILL_URL = 'https://social.smartvid.test:5601'
  if (process.env.HOST_APP_OVERRIDE) process.env.POSTMILL_HOST_APP = process.env.HOST_APP_OVERRIDE
}
const verified = (e) => ({ id: 'e1', email_address: e, verification: { status: 'verified' } })
const USERS = {
  user_pat_remix: { first_name: 'Pat', last_name: 'Lee', primary_email_address_id: 'e1', email_addresses: [verified('pat@example.com')], public_metadata: {} },
  user_pat_go: { first_name: 'Pat', last_name: 'Lee', primary_email_address_id: 'e1', email_addresses: [verified('pat@example.com')], public_metadata: {} },
  user_same_id: { first_name: 'Same', last_name: 'Id', primary_email_address_id: 'e1', email_addresses: [verified('same@example.com')], public_metadata: {} },
  user_unverified: { first_name: 'Un', primary_email_address_id: 'e1', email_addresses: [{ id: 'e1', email_address: 'un@example.com', verification: { status: 'unverified' } }], public_metadata: {} },
  user_seamless_one: { first_name: 'Sam', last_name: 'Rivera', primary_email_address_id: 'e1', email_addresses: [verified('sam@example.com')], public_metadata: {} },
  user_seamless_go: { first_name: 'Gia', last_name: 'Ortiz', primary_email_address_id: 'e1', email_addresses: [verified('gia@example.com')], public_metadata: {} },
  user_seamless_both: { first_name: 'Bo', last_name: 'Both', primary_email_address_id: 'e1', email_addresses: [verified('bo@example.com')], public_metadata: {} },
  user_seamless_reg: { first_name: 'Reg', last_name: 'Closed', primary_email_address_id: 'e1', email_addresses: [verified('reg@example.com')], public_metadata: {} },
  user_seamless_ai: { first_name: 'Ada', last_name: 'Ai', primary_email_address_id: 'e1', email_addresses: [verified('ada@example.com')], public_metadata: {} },
  user_seamless_noent: { first_name: 'No', last_name: 'Ent', primary_email_address_id: 'e1', email_addresses: [verified('noent@example.com')], public_metadata: {} },
  user_legacy: { first_name: 'Leg', primary_email_address_id: 'e1', email_addresses: [verified('legacy@example.com')], public_metadata: { legacy_access: true } },
}
const fakeClerk = async (url) => {
  const id = decodeURIComponent(String(url).split('/users/')[1])
  // any user_sl_<name> is a verified customer called <name> (first-time users for the seamless-login evidence run)
  const m = /^user_sl_([a-z]+)$/.exec(id)
  if (m && !USERS[id]) USERS[id] = { first_name: m[1][0].toUpperCase() + m[1].slice(1), last_name: 'Local', primary_email_address_id: 'e1', email_addresses: [verified(m[1] + '@example.com')], public_metadata: {} }
  return USERS[id] ? { ok: true, status: 200, json: async () => USERS[id] } : { ok: false, status: 404, json: async () => ({}) }
}
let handler = null
if (which !== 'other') {
  const fn = await import(`${root}/netlify/functions/postmill-session.js`)
  const { withClerkAuth } = await import(`${root}/netlify/functions/_shared/clerkAuth.js`)
  handler = withClerkAuth(fn.createHandler({ fetchImpl: fakeClerk }))
  console.log(which, 'default host app id =', fn.DEFAULT_HOST_APP)
}
const page = (title, src) => `<!doctype html><meta charset=utf-8><title>${title}</title><body style="font:14px sans-serif;background:#111;color:#eee"><h3 id=t>${title}</h3><div id=s>idle</div><iframe id=f title=Social style="width:1100px;height:700px;border:1px solid #444;background:#09090b" ${src ? `src="${src}"` : ''}></iframe>`
https.createServer({ key: fs.readFileSync('/tmp/pm-e2e/run/key.pem'), cert: fs.readFileSync('/tmp/pm-e2e/run/cert.pem') }, async (req, res) => {
  const u = new URL(req.url, 'https://x')
  if (u.pathname === '/.netlify/functions/postmill-session' && handler) {
    let body = ''; for await (const c of req) body += c
    const r = await handler({ httpMethod: req.method, headers: req.headers, body })
    res.writeHead(r.statusCode, r.headers); return res.end(r.body)
  }
  res.setHeader('content-type', 'text/html'); res.setHeader('cache-control', 'no-store')
  res.end(page(`${which} host (${app}) on :${port}`, u.searchParams.get('src')))
}).listen(Number(port), '127.0.0.1', () => console.log(which, 'host sim on', port))
