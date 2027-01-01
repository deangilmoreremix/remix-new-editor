// PUB-02 HTTP-level run against the REAL patched backend (nest build), REAL Postgres, REAL Redis, the REAL BlueskyProvider + @atproto/api through
// the hardened fetch. SIMULATED: the Bluesky service (a local TLS double on 127.0.0.1:443, a STUB, never live), authentication (forged header JWT
// instead of the broker SSO), and the host's approval signing endpoint (the REAL host-core service and signer behind a local server).
import fs from 'node:fs'
import { execSync } from 'node:child_process'
const acc = JSON.parse(fs.readFileSync('/tmp/pub02/rig/accounts.json', 'utf8'))
const API = 'http://127.0.0.1:3600'
const PW = 'abcd-efgh-ijkl-mnop'
const clerkOf = (k) => acc[k].providerId.split(':')[1]
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`) }
const api = async (who, method, path, body) => {
  const res = await fetch(API + path, { method, headers: { auth: acc[who].jwt, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, json, text }
}
const host = async (app, who, payload) => {
  const res = await fetch(`http://localhost:${app === 'smartvid' ? 4610 : 4611}/approvals`, { method: 'POST', headers: { authorization: `Bearer ${clerkOf(who)}`, 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  return { status: res.status, json: await res.json() }
}
const sql = (q) => execSync(`psql "${process.env.PSQL_URL}" -X -At -c ${JSON.stringify(q)}`).toString().trim()
const doubleLog = () => (fs.existsSync('/tmp/pub02/rig/bsky-double.log.jsonl') ? fs.readFileSync('/tmp/pub02/rig/bsky-double.log.jsonl', 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const creates = () => doubleLog().filter((e) => e.path.endsWith('createRecord')).length
const logins = () => doubleLog().filter((e) => e.path.endsWith('createSession')).length
const tomorrow = () => new Date(Date.now() + 86400_000).toISOString().slice(0, 19)
const now = () => new Date().toISOString().slice(0, 19)
const mkPost = (who, integrationId, content, type = 'now') => api(who, 'POST', '/posts', { type, shortLink: false, date: type === 'now' ? now() : tomorrow(), tags: [], posts: [{ integration: { id: integrationId }, group: 'g' + Math.random().toString(36).slice(2, 8), settings: { __type: 'bluesky' }, value: [{ content, image: [] }] }] })

console.log('--- 1. connect: the service field is not accepted, the account connects with handle + app password')
let r = await api('sv1', 'GET', '/integrations/list')
check('sv1 starts with no channels', r.status === 200 && (r.json?.integrations ?? []).length === 0, `status ${r.status}`)
r = await api('sv1', 'GET', '/integrations/social/bluesky')
const state = r.json?.url
check('the original connect endpoint serves Bluesky (state issued)', r.status === 200 && typeof state === 'string' && state.length > 8, `status ${r.status}`)
const connectBody = (fields) => ({ state, code: Buffer.from(JSON.stringify(fields)).toString('base64'), timezone: '0' })
const before = doubleLog().length
r = await api('sv1', 'POST', '/integrations/social-connect/bluesky', connectBody({ service: 'https://evil.example', identifier: 'sv1.bsky.social', password: PW }))
check('a free-text service URL is refused server-side', r.status >= 400, `status ${r.status} body ${r.text.slice(0, 120)}`)
check('...and nothing was sent to any Bluesky host for it', doubleLog().length === before)
for (const svc of ['http://bsky.social', 'https://bsky.social.evil.example', 'https://169.254.169.254', 'https://localhost', 'https://bsky.social:8443']) {
  const rr = await api('sv1', 'POST', '/integrations/social-connect/bluesky', connectBody({ service: svc, identifier: 'sv1.bsky.social', password: PW }))
  check(`service ${svc} is refused`, rr.status >= 400, `status ${rr.status}`)
}
check('none of the refused connects reached a Bluesky host', doubleLog().length === before)
r = await api('sv1', 'GET', '/integrations/social/bluesky')
const state2 = r.json?.url
r = await api('sv1', 'POST', '/integrations/social-connect/bluesky', { state: state2, code: Buffer.from(JSON.stringify({ identifier: 'sv1.bsky.social', password: PW })).toString('base64'), timezone: '0' })
check('connect with handle + app password succeeds', r.status === 200 || r.status === 201, `status ${r.status} ${r.text.slice(0, 160)}`)
check('the double saw exactly one login, to its fixed host', logins() === 1 && doubleLog().filter((e) => e.path.endsWith('createSession')).every((e) => e.host === 'bsky.social'), JSON.stringify(doubleLog().map((e) => `${e.host}${e.path}`)))
r = await api('sv1', 'GET', '/integrations/list')
const mine = (r.json?.integrations ?? [])
check('/integrations/list shows the Bluesky account (original composer/calendar picker source)', mine.length === 1 && mine[0].identifier === 'bluesky', JSON.stringify(mine.map((i) => ({ identifier: i.identifier, name: i.name }))))
const bsky = mine[0]
check('the list never returns the app password or tokens', !r.text.includes(PW) && !r.text.includes('DOUBLE-ACCESS-JWT') && !r.text.includes('DOUBLE-REFRESH-JWT') && !/customInstanceDetails|refreshToken|"token"/.test(r.text))

console.log('--- 2. isolation and the MuAPI rows')
r = await api('sv2', 'GET', '/integrations/list')
check('org B cannot list org A\'s Bluesky account', (r.json?.integrations ?? []).length === 0)
r = await api('sv2', 'DELETE', '/integrations', { id: bsky.id })
check('org B cannot disconnect it', r.status >= 400 || sql(`select count(*) from postmill."Integration" where id='${bsky.id}' and "deletedAt" is null`) === '1', `status ${r.status}`)
r = await api('go1', 'GET', '/integrations/list')
check('the same Clerk id under the other host prefix (go) sees nothing', (r.json?.integrations ?? []).length === 0)
r = await api('sv1', 'POST', '/smartvideo/channels/sync', { status: 'ok', accounts: [{ id: 'a1', platform: 'youtube', name: 'My Channel', usable: true }] })
check('AG-01 channel sync still works (muapi-youtube row stored)', r.status === 200 || r.status === 201, `status ${r.status}`)
r = await api('sv1', 'GET', '/integrations/list')
check('muapi-youtube is NOT in the composer/calendar list; Bluesky still is', (r.json?.integrations ?? []).map((i) => i.identifier).join(',') === 'bluesky', (r.json?.integrations ?? []).map((i) => i.identifier).join(','))
const muapiRow = sql(`select id from postmill."Integration" where "organizationId"='${acc.sv1.org}' and "providerIdentifier"='muapi-youtube' and "deletedAt" is null`)
r = await mkPost('sv1', muapiRow, '<p>to youtube via postmill</p>')
check('a post to the muapi-youtube row cannot be created (404, nothing publishable)', r.status === 404 || r.status >= 400, `status ${r.status} ${r.text.slice(0, 100)}`)

console.log('--- 3. calendar planning never publishes')
const c0 = creates()
r = await mkPost('sv1', bsky.id, '<p>planned for tomorrow</p>', 'schedule')
const planned = r.json?.[0]?.postId
check('Add to calendar (schedule) creates a post', !!planned, `status ${r.status}`)
await new Promise((x) => setTimeout(x, 4000))
check('...it stays a QUEUE planning item and nothing reached Bluesky', sql(`select state from postmill."Post" where id='${planned}'`) === 'QUEUE' && creates() === c0)
r = await mkPost('sv1', bsky.id, '<p>post now, no approval yet</p>', 'now')
const p1 = r.json?.[0]?.postId
check('creating a "now" post only stores it (no publish workflow exists)', !!p1)
await new Promise((x) => setTimeout(x, 4000))
check('...still QUEUE after 4 s, nothing sent', sql(`select state from postmill."Post" where id='${p1}'`) === 'QUEUE' && creates() === c0)

console.log('--- 4. Publish Now: approval gate')
r = await api('sv1', 'GET', `/smartvideo/publish/preview?postId=${p1}`)
check('preview returns server-built content + hash + display', r.status === 200 && /^[0-9a-f]{64}$/.test(r.json?.contentHash ?? '') && r.json?.content?.provider === 'bluesky', `status ${r.status}`)
const preview = r.json
r = await api('sv1', 'POST', '/smartvideo/publish/now', { postId: p1 })
check('no approval -> 403', r.status === 403 && /approval/.test(r.json?.code ?? ''), `${r.status} ${r.json?.code}`)
r = await api('sv1', 'POST', '/smartvideo/publish/now', { postId: p1, approval: { postId: p1, signature: 'x'.repeat(40) } })
check('malformed approval -> refused', r.status >= 400 && r.status < 500, `${r.status} ${r.json?.code}`)
check('nothing was posted by any refusal', creates() === c0)
const ask = (who = 'sv1', content = preview.content, hash = preview.contentHash, app = 'smartvid') => host(app, who, { action: 'approve_native_publish', content, contentHash: hash, display: preview.display })
let ap = await ask()
check('the host (real host-core signer) signs an approval for the signed-in person', ap.status === 200 && ap.json?.approval?.action === 'publish_now_native', `status ${ap.status}`)
const other = await ask('sv2')
check('a different person gets a hash mismatch from the host (content is bound to the person)', other.status === 409 || other.status === 422, `status ${other.status}`)
r = await api('sv2', 'POST', '/smartvideo/publish/now', { postId: p1, approval: ap.json.approval })
check('org B cannot publish org A\'s post, even with a valid approval', r.status >= 400 && creates() === c0, `${r.status} ${r.json?.code}`)
r = await api('sv1', 'POST', '/smartvideo/publish/now', { postId: p1, approval: { ...ap.json.approval, contentHash: 'a'.repeat(64) } })
check('tampered approval (hash) -> refused', r.status === 403, `${r.status} ${r.json?.code}`)
check('nothing was posted', creates() === c0)
r = await api('sv1', 'POST', '/smartvideo/publish/now', { postId: p1, approval: ap.json.approval })
check('valid approval -> published through the real BlueskyProvider against the STUB double', r.status === 200 && r.json?.published === true && /bsky\.app\/profile/.test(r.json?.releaseURL ?? ''), `${r.status} ${JSON.stringify(r.json)}`)
check('the double received exactly one createRecord, with the approved text', creates() === c0 + 1 && /post now, no approval yet/.test(doubleLog().filter((e) => e.path.endsWith('createRecord')).at(-1).note))
check('the post is PUBLISHED with a release URL in the original fields', /^PUBLISHED\|https:\/\/bsky\.app/.test(sql(`select state||'|'||coalesce("releaseURL",'') from postmill."Post" where id='${p1}'`)), sql(`select state||'|'||coalesce("releaseURL",'') from postmill."Post" where id='${p1}'`))
r = await api('sv1', 'POST', '/smartvideo/publish/now', { postId: p1, approval: ap.json.approval })
check('replaying the same approval -> refused, no second post', r.status >= 400 && creates() === c0 + 1, `${r.status} ${r.json?.code}`)
console.log('--- 5. edited content invalidates the approval')
r = await mkPost('sv1', bsky.id, '<p>second post, will be edited</p>', 'now')
const p2 = r.json[0].postId
const pv2 = (await api('sv1', 'GET', `/smartvideo/publish/preview?postId=${p2}`)).json
ap = await ask('sv1', pv2.content, pv2.contentHash)
sql(`update postmill."Post" set content='<p>EDITED AFTER APPROVAL</p>' where id='${p2}'`)
r = await api('sv1', 'POST', '/smartvideo/publish/now', { postId: p2, approval: ap.json.approval })
check('content edited after approval -> refused (server recomputes the hash)', r.status === 403 && creates() === c0 + 1, `${r.status} ${r.json?.code}`)
console.log('--- 6. validation before the provider is called')
r = await mkPost('sv1', bsky.id, '<p>' + 'x'.repeat(301) + '</p>', 'now')
check('301 characters -> the original composer endpoint refuses it ("post is too long")', r.status === 400 && /too long/.test(r.json?.message ?? ''), `${r.status} ${r.json?.message}`)
r = await mkPost('sv1', bsky.id, '<p>short, will be made too long behind the composer</p>', 'now')
const p3 = r.json[0].postId
sql(`update postmill."Post" set content='<p>${'x'.repeat(301)}</p>' where id='${p3}'`)
r = await api('sv1', 'GET', `/smartvideo/publish/preview?postId=${p3}`)
check('301 characters -> clear refusal, nothing signed or sent', r.status === 422 && /300/.test(r.json?.message ?? ''), `${r.status} ${r.json?.message}`)
r = await api('sv1', 'POST', '/posts/valid', { type: 'now', posts: [{ integration: { id: bsky.id }, group: 'g', settings: { __type: 'bluesky' }, value: [{ content: '<p>hi</p>', image: ['a','b','c','d','e'].map((x) => ({ id: x, path: `https://cdn.example.com/${x}.png` })) }] }] })
check('5 images -> composer validation says maximum 4', /4/.test(r.text) && /picture|image/i.test(r.text), r.text.slice(0, 200))
r = await api('sv1', 'POST', '/posts/valid', { type: 'now', posts: [{ integration: { id: bsky.id }, group: 'g', settings: { __type: 'bluesky' }, value: [{ content: '<p>hi</p>', image: [{ id: 'm', path: 'https://cdn.example.com/clip.mov' }] }] }] })
check('a .mov video -> "only accepts MP4"', /MP4/.test(r.text), r.text.slice(0, 200))
console.log('--- 6b. disconnect and reconnect (original delete route)')
r = await api('sv1', 'DELETE', '/integrations', { id: bsky.id })
check('the owner can disconnect the Bluesky account', r.status === 200 || r.status === 201, `status ${r.status} ${r.text.slice(0, 100)}`)
r = await api('sv1', 'GET', '/integrations/list')
check('after disconnecting the list is empty (Bluesky gone from the pickers)', (r.json?.integrations ?? []).length === 0)
const c1 = creates()
r = await api('sv1', 'GET', `/smartvideo/publish/preview?postId=${p2}`)
check('a post whose channel was disconnected cannot be previewed or published', r.status >= 400, `${r.status} ${r.json?.code ?? ''}`)
const st3 = (await api('sv1', 'GET', '/integrations/social/bluesky')).json?.url
r = await api('sv1', 'POST', '/integrations/social-connect/bluesky', { state: st3, code: Buffer.from(JSON.stringify({ identifier: 'sv1.bsky.social', password: PW })).toString('base64'), timezone: '0' })
check('reconnecting works (handle + app password again)', r.status === 200 || r.status === 201, `status ${r.status}`)
r = await api('sv1', 'GET', '/integrations/list')
check('the reconnected account is listed again', (r.json?.integrations ?? []).filter((i) => i.identifier === 'bluesky').length === 1)
check('disconnect/reconnect published nothing', creates() === c1)
console.log('--- 7. credentials never exposed')
const backendLog = fs.readFileSync('/tmp/pub02/rig/backend.log', 'utf8')
check('the backend log contains neither the app password nor the double\'s tokens', !backendLog.includes(PW) && !backendLog.includes('DOUBLE-ACCESS-JWT') && !backendLog.includes('DOUBLE-REFRESH-JWT'))
check('the double\'s own log never recorded a password', !fs.readFileSync('/tmp/pub02/rig/bsky-double.log.jsonl', 'utf8').includes(PW))
const audits = sql(`select count(*) from postmill."AuditLog" where "organizationId"='${acc.sv1.org}' and entity='smartvideo_native_publish'`)
check('every attempt was audit-logged (AuditLog rows for the native publish)', Number(audits) >= 8, `${audits} rows`)
console.log(results.every(Boolean) ? 'ALL HTTP CHECKS PASSED' : `FAILURES: ${results.filter((x) => !x).length}`)
console.log('--- audit rows (action | entity | details, no secrets)')
console.log(sql(`select action||' | '||entity||' | '||left(details::text,160) from postmill."AuditLog" where "organizationId"='${acc.sv1.org}' and entity='smartvideo_native_publish' order by "createdAt"`))
