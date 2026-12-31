import fs from 'node:fs'
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'
import { PM, Jar, http, ssoLogin, handoffJwt, keys, secrets, out, rec, RIG } from './lib.mjs'
const sql = (s) => { try { return execSync(`su postgres -c ${JSON.stringify(`psql -h 127.0.0.1 -p 5733 -d pf10b -At -F '|' -c ${JSON.stringify('set search_path=postmill; ' + s)}`)}`, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().split('\n').filter((l) => l && l !== 'SET').join('\n') } catch (e) { return 'SQLERR ' + String(e.stderr).slice(0, 120) } }
const redact = (s) => String(s).replace(/(token|apiKey|plaintext|signature|secret)("?[:=]"?)[A-Za-z0-9._~+/=-]{12,}/gi, '$1$2<redacted>').slice(0, 260)
const ex = (r) => `HTTP ${r.status} ${redact(r.text || r.location || '')}`
const hooks = () => (fs.existsSync(`${RIG}/logs/hooks.jsonl`) ? fs.readFileSync(`${RIG}/logs/hooks.jsonl`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])

// E01 unauthenticated
{ const r = await http('GET', '/api/user/self'); rec('E01', 'no session -> 401', r.status === 401 ? 'PASS' : 'FAIL', ex(r))
  const r2 = await http('POST', '/api/brands', { body: { name: 'x' } }); rec('E01b', 'no session POST /brands -> 401', r2.status === 401 ? 'PASS' : 'FAIL', ex(r2)) }

// E02 SSO handoff
const A = await ssoLogin('smartvid', 'user_aaa', 'aaa@example.com')
{ const self = await http('GET', '/api/user/self', { jar: A.pm })
  rec('E02', 'SSO handoff -> session cookies (auth, refresh_token, csrf_token) and /user/self', self.status === 200 && A.pm.c.auth && A.pm.c.csrf_token ? 'PASS' : 'FAIL', `steps=${JSON.stringify(A.steps)} cookies=${Object.keys(A.pm.c)} self ${ex(self).slice(0, 200)}`)
  // negative handoffs
  const bad = new Jar(); const evil = handoffJwt('smartvid', { sub: 'x' }, keys.evil.priv)
  const r = await http('GET', `/sso/handoff?token=${evil}`, { jar: bad }); rec('E02b', 'handoff signed by unregistered key refused', r.status >= 400 ? 'PASS' : 'FAIL', ex(r))
  const noent = await http('GET', `/sso/handoff?token=${handoffJwt('smartvid', { sub: 'y', ent: [] })}`, { jar: new Jar() }); rec('E02c', 'handoff without entitlement refused', noent.status >= 400 ? 'PASS' : 'FAIL', ex(noent)) }

const RUNID = Date.now().toString(36)
const orgId = sql(`select o.id from "Organization" o join "UserOrganization" uo on uo."organizationId"=o.id join "User" u on u.id=uo."userId" where u."providerId" like '%user_aaa' limit 1`)
const userId = sql(`select u.id from "User" u where u."providerId" like '%user_aaa' limit 1`)
console.log('org', orgId, 'user', userId, 'provider', sql(`select "providerId" from "User" limit 3`))
const encTok = execSync(`bash -c 'source ${RIG}/env.sh >/dev/null 2>&1; cd ${RIG}/e2e; node enc.cjs placeholder-token 2>/dev/null | tail -1'`).toString().trim()
sql(`delete from "Post" where "organizationId"='${orgId}'; delete from "Integration" where id in ('int-bsky','int-li')`)
sql(`insert into "Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token,profile) values ('int-bsky','did:plc:test','${orgId}','Test Bluesky','bluesky','social','${encTok}','test.bsky.social'),('int-li','li1','${orgId}','Test LinkedIn','linkedin','social','${encTok}','li') on conflict do nothing`)

// E03 brand CRUD
{ const c = await http('POST', '/api/brands', { jar: A.pm, body: { name: 'E2E Brand', instructions: 'Friendly', language: 'en', palette: ['#112233'] } })
  const id = c.json?.id
  const l = await http('GET', '/api/brands', { jar: A.pm })
  const u = id && await http('PUT', `/api/brands/${id}`, { jar: A.pm, body: { name: 'E2E Brand 2', instructions: 'Calm' } })
  const g = await http('GET', '/api/brands', { jar: A.pm })
  const d = id && await http('DELETE', `/api/brands/${id}`, { jar: A.pm })
  const g2 = await http('GET', '/api/brands', { jar: A.pm })
  const has = (r, n) => JSON.stringify(r.json || '').includes(n)
  rec('E03', 'brand profile CRUD', c.status < 300 && has(l, 'E2E Brand') && u?.status < 300 && has(g, 'E2E Brand 2') && d?.status < 300 && !has(g2, 'E2E Brand 2') ? 'PASS' : 'FAIL', `create ${c.status} ${redact(c.text).slice(0,120)} | list ${l.status} | update ${u?.status} | list ${g.status} | delete ${d?.status} | list-after-delete has=${has(g2, 'E2E Brand 2')}`)
  const noCsrf = await http('POST', '/api/brands', { jar: A.pm, csrf: false, body: { name: 'nocsrf' } }); rec('E03b', 'cookie POST without CSRF header refused', noCsrf.status === 403 ? 'PASS' : 'FAIL', ex(noCsrf)) }

// E04 composer draft via API (cookie session); and now/schedule through public API refused
let postId
{ const body = { type: 'draft', date: new Date(Date.now() + 3600000).toISOString(), shortLink: false, tags: [], posts: [{ integration: { id: 'int-bsky' }, value: [{ content: 'Hello from e2e draft', image: [] }], settings: { __type: 'bluesky' } }] }
  const r = await http('POST', '/api/posts', { jar: A.pm, body })
  postId = r.json?.[0]?.postId
  const row = postId ? sql(`select state,"publishDate" is not null from "Post" where id='${postId}'`) : ''
  rec('E04', 'composer draft create via API (type draft)', r.status < 300 && postId ? 'PASS' : 'FAIL', `${ex(r)} dbrow=${row}`)
  const rn = await http('POST', '/api/posts', { jar: A.pm, body: { ...body, type: 'now', date: new Date().toISOString() } })
  rec('E04b', 'web composer type now: person path (not clamped); records outcome', 'INFO', ex(rn)) }
let apiKey
{ const k = await http('POST', '/api/user/api-keys', { jar: A.pm, body: { name: 'e2e' } }); apiKey = k.json?.plaintext
  rec('E05a', 'create org API key (for public API checks)', k.status < 300 ? 'PASS' : 'FAIL', `${k.status} keys=${Object.keys(k.json || {})}`)
  const pub = (type) => http('POST', '/api/public/v1/posts', { headers: { Authorization: apiKey }, body: { type, date: new Date(Date.now() + 86400000).toISOString(), shortLink: false, tags: [], posts: [{ integration: { id: 'int-bsky' }, value: [{ content: `public api ${type}`, image: [] }], settings: { __type: 'bluesky' } }] } })
  const rn = await pub('now'); rec('E05', 'draft-only clamp: public API type now refused', rn.status >= 400 && /draft_only/.test(rn.text) ? 'PASS' : 'FAIL', ex(rn))
  const rs = await pub('schedule'); const grp = rs.json?.[0]?.postId; const st = grp ? sql(`select state from "Post" where id='${grp}'`) : ''
  rec('E05c', 'public API type schedule clamped to draft (planning date only)', rs.status < 300 && /draft/i.test(st + rs.text) ? 'PASS' : 'FAIL', `${ex(rs)} dbstatus=${st}`)
  const rd = await pub('draft'); rec('E05d', 'public API type draft stored', rd.status < 300 ? 'PASS' : 'FAIL', ex(rd)) }

// E06 calendar share
{ const put = await http('PUT', '/api/calendar-share', { jar: A.pm, body: { scope: 'ALL', enabled: true, approvalsEnabled: false } })
  const token = put.json?.token ?? put.json?.share?.token
  const get = await http('GET', '/api/calendar-share?scope=ALL', { jar: A.pm })
  const t = token ?? get.json?.token ?? get.json?.share?.token
  const q = `startDate=${new Date(Date.now() - 864e5).toISOString()}&endDate=${new Date(Date.now() + 30 * 864e5).toISOString()}`
  const pub = t && await http('GET', `/api/public/calendar-share/${t}?${q}`)
  const del = await http('DELETE', '/api/calendar-share?scope=ALL', { jar: A.pm })
  const pub2 = t && await http('GET', `/api/public/calendar-share/${t}?${q}`)
  rec('E06', 'calendar share link create / read / revoke', put.status < 300 && t && pub?.status === 200 && del.status < 300 && pub2.status >= 400 ? 'PASS' : 'FAIL', `PUT ${put.status} GET ${get.status} public-read ${pub?.status} ${redact(pub?.text).slice(0, 100)} revoke ${del.status} public-read-after ${pub2?.status}`) }

// E07 invite create / accept / revoke
{ const mkInv = () => http('POST', '/api/settings/team', { jar: A.pm, body: { email: 'invitee@example.com', role: 'USER', sendEmail: false } })
  const inv = await mkInv(); const tok = inv.json?.url && new URL(inv.json.url).searchParams.get('org')
  const list = await http('GET', '/api/settings/team/invites', { jar: A.pm })
  rec('E07a', 'invite link create (copyable one-time link, no e-mail sent, listed in the server ledger)', inv.status === 201 && tok && inv.json.emailed === false && list.json?.invites?.some((i) => i.id === inv.json.id) ? 'PASS' : 'FAIL', `create ${inv.status} emailed=${inv.json?.emailed} id=${inv.json?.id} | list ${list.status} invites=${list.json?.invites?.length}`)
  const B = await ssoLogin('go', `user_bbb_${RUNID}`, `bbb_${RUNID}@example.com`, { extraCookies: { org: tok } })
  const member = sql(`select count(*) from "UserOrganization" uo join "User" u on u.id=uo."userId" where u."providerId"='go:user_bbb_${RUNID}' and uo."organizationId"='${orgId}' and uo."disabled"=false`)
  const list2 = await http('GET', '/api/settings/team/invites', { jar: A.pm })
  rec('E07b', 'invite accepted through the invitee\'s own host session (member of the inviting org; invite consumed)', B.steps.exists === 200 && member === '1' && !list2.json?.invites?.some((i) => i.id === inv.json.id) ? 'PASS' : 'FAIL', `steps=${JSON.stringify(B.steps)} memberRows=${member} invitesAfter=${list2.json?.invites?.length}`)
  const reuse = await ssoLogin('smartvid', `user_ccc_${RUNID}`, `ccc_${RUNID}@example.com`, { extraCookies: { org: tok } })
  const memberC = sql(`select count(*) from "UserOrganization" uo join "User" u on u.id=uo."userId" where u."providerId"='smartvid:user_ccc_${RUNID}' and uo."organizationId"='${orgId}'`)
  rec('E07c', 'a used invite link cannot be accepted again (single use)', memberC === '0' ? 'PASS' : 'FAIL', `exists=${reuse.steps.exists} ${reuse.steps.existsBody} memberRows=${memberC}`)
  const inv2 = await mkInv(); const tok2 = new URL(inv2.json.url).searchParams.get('org')
  const rv = await http('DELETE', `/api/settings/team/invites/${inv2.json.id}`, { jar: A.pm })
  const D = await ssoLogin('go', `user_ddd_${RUNID}`, `ddd_${RUNID}@example.com`, { extraCookies: { org: tok2 } })
  const memberD = sql(`select count(*) from "UserOrganization" uo join "User" u on u.id=uo."userId" where u."providerId"='go:user_ddd_${RUNID}' and uo."organizationId"='${orgId}'`)
  rec('E07d', 'revoked invite link refused (signature still valid, ledger entry gone)', rv.status < 300 && memberD === '0' ? 'PASS' : 'FAIL', `revoke ${rv.status} exists=${D.steps.exists} ${D.steps.existsBody} memberRows=${memberD}`) }
// E08 import preview refused for unsupported provider
{ const r = await http('POST', '/api/smartvideo/import/preview', { jar: A.pm, body: { integrationId: 'int-li' } })
  rec('E08', 'import preview refused for unsupported provider (409 IMPORT_UNSUPPORTED)', r.status === 409 && /IMPORT_UNSUPPORTED/.test(r.text) ? 'PASS' : 'FAIL', ex(r)) }
// E09 autopost generate refused without AI key
{ const feedUrl = 'https://hook.smartvid.test:7620/feed.xml'
  const c = await http('POST', '/api/autopost', { jar: A.pm, body: { title: 'E2E feed', content: '', lastUrl: '', syncLast: false, url: feedUrl, active: false, onSlot: false, addPicture: false, generateContent: true, integrations: [{ id: 'int-bsky' }] } })
  const id = c.json?.id
  const t = id && await http('POST', `/api/autopost/${id}/test`, { jar: A.pm, body: {} })
  const g = id && await http('POST', `/api/autopost/${id}/generate-drafts`, { jar: A.pm, body: {} })
  const cnt = sql(`select count(*) from "Post" where "organizationId"='${orgId}' and "deletedAt" is null`)
  rec('E09', 'autopost generate refused without the customer AI key (422)', g?.status === 422 ? 'PASS' : 'FAIL', `create ${c.status} ${redact(c.text).slice(0, 80)} | test ${t?.status} ${redact(t?.text).slice(0, 120)} | generate ${g?.status} ${redact(g?.text).slice(0, 200)} | posts in org=${cnt}`) }
// E10 agent endpoints refuse without a key
{ const r = await http('POST', '/api/copilot/agent', { jar: A.pm, body: { threadId: 't1', messages: [] } })
  rec('E10', 'agent endpoint /copilot/agent refused without AI key (422)', r.status === 422 ? 'PASS' : 'FAIL', ex(r))
  const r2 = await http('POST', '/api/copilot/chat', { jar: A.pm, body: { messages: [] } }); rec('E10b', 'chat endpoint /copilot/chat without AI key', r2.status === 422 ? 'PASS' : 'FAIL', ex(r2)) }
await new Promise((r) => setTimeout(r, 65000))
// E11 native publish refused without approval, E12 approval verification
{ const pv = await http('GET', `/api/smartvideo/publish/preview?postId=${postId}`, { jar: A.pm })
  rec('E11a', 'native publish preview computes content hash server-side', pv.status === 200 && pv.json?.contentHash ? 'PASS' : 'FAIL', ex(pv))
  const n0 = await http('POST', '/api/smartvideo/publish/now', { jar: A.pm, body: { postId } })
  rec('E11', 'native publish refused without approval (403 approval_missing)', n0.status === 403 && /approval_missing/.test(n0.text) ? 'PASS' : 'FAIL', ex(n0))
  const iso = (d) => new Date(d).toISOString()
  const mk = (over = {}, key = keys.smartvid.priv) => { const doc = { postId, provider: 'bluesky', integrationId: 'int-bsky', organizationId: orgId, platforms: ['bluesky'], contentHash: pv.json?.contentHash, approvedBy: 'user_aaa', approvedAt: iso(Date.now() - 1000), expiresAt: iso(Date.now() + 5 * 60000), action: 'publish_now_native', ...over }
    const { signature: _s, ...rest } = doc
    const stable = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : `{${Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',')}}`) : JSON.stringify(v))
    const msg = Buffer.from(`postmill-approval/v1\npublish\n${stable(rest)}`, 'utf8')
    return { ...rest, signature: crypto.sign(null, msg, crypto.createPrivateKey(key)).toString('base64url') } }
  globalThis.mk = mk
  const wrongKey = await http('POST', '/api/smartvideo/publish/now', { jar: A.pm, body: { postId, approval: mk({}, keys.evil.priv) } })
  rec('E12a', 'approval signed by an unregistered Ed25519 key refused (approval_signature_invalid)', wrongKey.status === 403 && /approval_signature_invalid/.test(wrongKey.text) ? 'PASS' : 'FAIL', ex(wrongKey))
  const tamper = await http('POST', '/api/smartvideo/publish/now', { jar: A.pm, body: { postId, approval: mk({ contentHash: 'f'.repeat(64) }) } })
  rec('E12b', 'approval for different content refused (approval_content_mismatch)', tamper.status === 403 && /approval_content_mismatch/.test(tamper.text) ? 'PASS' : 'FAIL', ex(tamper))
  const otherUser = await http('POST', '/api/smartvideo/publish/now', { jar: A.pm, body: { postId, approval: mk({ approvedBy: 'someone_else' }) } })
  rec('E12c', 'approval granted to a different person refused (approval_wrong_user)', otherUser.status === 403 && /approval_wrong_user/.test(otherUser.text) ? 'PASS' : 'FAIL', ex(otherUser))
  const expired = await http('POST', '/api/smartvideo/publish/now', { jar: A.pm, body: { postId, approval: mk({ approvedAt: iso(Date.now() - 20 * 60000), expiresAt: iso(Date.now() - 10 * 60000) }) } })
  rec('E12d', 'expired approval refused', expired.status === 403 ? 'PASS' : 'FAIL', ex(expired))
  const ok = await http('POST', '/api/smartvideo/publish/now', { jar: A.pm, body: { postId, approval: mk() } })
  rec('E12', 'valid approval (test Ed25519 key registered in SMARTVIDEO_APPROVAL_PUBLIC_KEYS) passes verification (outcome after verification: provider call with placeholder token, no network)', ok.status !== 403 && ok.status !== 429 ? 'PASS' : 'FAIL', ex(ok)) }
// E13 webhooks
sql(`delete from "Webhooks" where "organizationId"='${orgId}'`)
{ const w = await http('POST', '/api/webhooks', { jar: A.pm, body: { name: 'e2e hook', url: 'https://hook.smartvid.test:7620/hook', events: ['draft.created', 'post.published'], integrations: [] } })
  const wid = w.json?.id
  const ping = wid && await http('POST', `/api/webhooks/test-ping/${wid}`, { jar: A.pm, body: {} })
  const dr = await http('POST', '/api/public/v1/posts', { headers: { Authorization: apiKey }, body: { type: 'draft', date: new Date(Date.now() + 86400000).toISOString(), shortLink: false, tags: [], posts: [{ integration: { id: 'int-bsky' }, value: [{ content: 'webhook draft', image: [] }], settings: { __type: 'bluesky' } }] } })
  await new Promise((r) => setTimeout(r, 1500))
  const h = hooks().filter((x) => x.url === '/hook')
  const sigOk = (x) => x.headers['x-postmill-signature'] === 'sha256=' + crypto.createHmac('sha256', secrets.jwt).update(x.body).digest('hex')
  const ev = h.map((x) => x.headers['x-postmill-event'] || JSON.parse(x.body).event)
  rec('E13', 'webhook test ping carries X-Postmill-Signature (HMAC-SHA256 of the raw body, recomputed here with the rig JWT_SECRET)', h.length >= 1 && h.every(sigOk) ? 'PASS' : 'FAIL', `create ${w.status} ${redact(w.text).slice(0, 90)} ping ${ping?.status} ${redact(ping?.text).slice(0, 60)} deliveries=${h.length} events=${JSON.stringify(ev)} allSignaturesValid=${h.every(sigOk)} sample=${h[0]?.headers['x-postmill-signature']?.slice(0, 14)}...`)
  rec('E13b', 'inline webhook fired when an AI-path draft is saved (draft.created)', ev.includes('draft.created') ? 'PASS' : 'FAIL', `public draft ${dr.status} events=${JSON.stringify(ev)}`)
  const bad = await http('POST', '/api/webhooks', { jar: A.pm, body: { name: 'bad', url: 'http://127.0.0.1:9/x', events: ['draft.created'], integrations: [] } })
  rec('E13c', 'webhook URL must be public HTTPS (http/loopback refused at create)', bad.status === 400 ? 'PASS' : 'FAIL', ex(bad)) }
fs.writeFileSync(`${RIG}/e2e/state.json`, JSON.stringify({ orgId, userId, postId }))
fs.writeFileSync(`${RIG}/e2e/results1.json`, JSON.stringify(out, null, 1))
