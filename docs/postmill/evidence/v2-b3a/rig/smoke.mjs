import fs from 'node:fs'
import { generateKeyPairSync, createPrivateKey, sign, randomBytes } from 'node:crypto'
const RUN = process.env.RUN
const keys = JSON.parse(fs.readFileSync(`${RUN}/hostkeys.json`, 'utf8'))
const b64u = (b) => Buffer.from(b).toString('base64url')
const iat = Math.floor(Date.now() / 1000)
const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' })), body = b64u(JSON.stringify({ iss: 'smartvid', aud: 'postmill', sub: 'smoke1', email: 'smoke@example.com', ent: ['social'], iat, exp: iat + 60, jti: randomBytes(16).toString('hex') }))
const jwt = `${head}.${body}.${b64u(sign(null, Buffer.from(`${head}.${body}`), createPrivateKey(keys.smartvid.priv)))}`
const FE = process.env.FRONTEND_URL
let r = await fetch(`http://127.0.0.1:6610/sso/handoff?token=${jwt}`, { redirect: 'manual' })
console.log('handoff', r.status)
const svc = r.headers.getSetCookie().find((c) => c.startsWith('sv_sso=')).split(';')[0]
r = await fetch('http://127.0.0.1:6600/auth/oauth/GENERIC')
const link = await r.text(); const stateCookie = r.headers.getSetCookie().find((c) => c.startsWith('postmill_oauth_state=')).split(';')[0]
console.log('link status', r.status, link.slice(0, 80), stateCookie.slice(0, 40))
const u = new URL(link)
r = await fetch(`http://127.0.0.1:6610/sso/authorize${u.search}`, { redirect: 'manual', headers: { cookie: svc } })
console.log('authorize', r.status)
const back = new URL(r.headers.get('location'))
r = await fetch('http://127.0.0.1:6600/auth/oauth/GENERIC/exists', { method: 'POST', headers: { 'content-type': 'application/json', origin: FE, cookie: stateCookie, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ code: back.searchParams.get('code'), state: back.searchParams.get('state'), redirect_uri: `${FE}/settings` }) })
console.log('exists', r.status, await r.text(), r.headers.getSetCookie().map((c) => c.split('=')[0] + ' ' + (c.match(/(HttpOnly|Secure|SameSite=\w+)/g) || []).join(',')))
