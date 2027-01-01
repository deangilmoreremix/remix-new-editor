import crypto from 'node:crypto'
import fs from 'node:fs'
export const RIG = '/tmp/claude-0/s/590833020237/scratchpad/pf10b/rig'
export const PM = 'https://social.smartvid.test:7601'
export const keys = JSON.parse(fs.readFileSync(`${RIG}/run/hostkeys.json`, 'utf8'))
export const secrets = JSON.parse(fs.readFileSync(`${RIG}/run/secrets.json`, 'utf8'))
const b64u = (b) => Buffer.from(b).toString('base64url')
export function handoffJwt(app, over = {}, key = keys[app].priv) {
  const iat = Math.floor(Date.now() / 1000)
  const claims = { iss: app, aud: 'postmill', sub: 'forge', email: 'f@example.com', ent: ['social'], iat, exp: iat + 60, jti: crypto.randomBytes(16).toString('hex'), ...over }
  const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' })), body = b64u(JSON.stringify(claims))
  return `${head}.${body}.${b64u(crypto.sign(null, Buffer.from(`${head}.${body}`), crypto.createPrivateKey(key)))}`
}
export class Jar {
  c = {}
  absorb(res) { for (const sc of res.headers.getSetCookie?.() ?? []) { const [kv, ...attrs] = sc.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim(); if (/max-age=0|expires=thu, 01 jan 1970/i.test(attrs.join(';')) || v === '') delete this.c[k]; else this.c[k] = v } }
  header() { return Object.entries(this.c).map(([k, v]) => `${k}=${v}`).join('; ') }
}
export async function http(method, url, { jar, headers = {}, body, csrf = true, redirect = 'manual' } = {}) {
  const h = { Origin: PM, Referer: PM + '/', ...headers }
  if (jar?.header()) h.Cookie = jar.header()
  if (csrf && jar?.c.csrf_token && method !== 'GET') h['x-csrf-token'] = jar.c.csrf_token
  let b
  if (body !== undefined) { b = typeof body === 'string' ? body : JSON.stringify(body); h['Content-Type'] ||= 'application/json' }
  const res = await fetch(url.startsWith('http') ? url : PM + url, { method, headers: h, body: b, redirect })
  jar?.absorb(res)
  const text = await res.text()
  let json; try { json = JSON.parse(text) } catch {}
  return { status: res.status, headers: res.headers, text, json, location: res.headers.get('location') }
}
// SSO login for one host user; returns a Jar with the Postmill session cookies.
export async function ssoLogin(app, sub, email, { extraCookies = {}, claims = {} } = {}) {
  const broker = new Jar(), pm = new Jar()
  Object.assign(pm.c, extraCookies)
  const token = handoffJwt(app, { sub, email, ...claims })
  const h = await http('GET', `/sso/handoff?token=${token}`, { jar: broker })
  const link = await http('GET', '/api/auth/oauth/GENERIC', { jar: pm })
  const url = link.json?.url ?? link.text
  const a = await http('GET', typeof url === 'string' ? url : '', { jar: broker })
  const loc = a.location ? new URL(a.location, PM) : null
  const ex = loc ? await http('POST', '/api/auth/oauth/GENERIC/exists', { jar: pm, body: { code: loc.searchParams.get('code'), state: loc.searchParams.get('state'), redirect_uri: `${loc.origin}${loc.pathname}` } }) : null
  return { pm, steps: { handoff: h.status, link: link.status, authorize: a.status, exists: ex?.status, existsBody: ex?.text?.slice(0, 200) }, link, a, ex }
}
export const out = []
export function rec(id, name, status, detail) { out.push({ id, name, status, detail }); console.log(`[${status}] ${id} ${name} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`) }
