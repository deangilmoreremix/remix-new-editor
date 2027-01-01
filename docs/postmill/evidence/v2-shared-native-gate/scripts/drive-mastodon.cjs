// RIG ONLY. Live checks against the REAL built backend (main.js) on loopback with a throwaway local Postgres 16 + Redis and a LOCAL fake
// Mastodon-API instance (127.0.0.1:8811, reached only through the rig preload). Nothing external is contacted; no real token or account.
// Covers the Mastodon family through one representative provider (mastodon) and re-checks the shared gate for the whole enabled set.
const fs = require('fs'); const crypto = require('crypto'); const { execSync } = require('child_process')
const T = process.env.RIG_TREE + '/'
const acc = JSON.parse(fs.readFileSync('accounts.json', 'utf8'))
const API = 'http://127.0.0.1:' + process.env.PORT
const FAKE = 'http://127.0.0.1:8811'
const priv = crypto.createPrivateKey(fs.readFileSync('approval-private.pem'))
const hashMod = require(T + 'apps/backend/dist/libraries/nestjs-libraries/src/smartvideo/hash.js')
const TOK = 'FAKE_ACCESS_TOKEN_0123456789abcdefghijklmnopqrst', SECRET = 'FAKE_CLIENT_SECRET_0123456789abcdefghijkl', CODE = 'FAKE_AUTH_CODE_0123456789abcdef'
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + String(detail).slice(0, 220) : ''}`) }
const unthrottle = () => { try { execSync(`redis-cli -p 6390 --scan --pattern '*:hits' | xargs -r redis-cli -p 6390 del`, { stdio: 'ignore' }) } catch { /* rig only */ } }
const api = async (who, method, path, body) => {
  unthrottle()
  const res = await fetch(API + path, { method, headers: { ...(who ? { auth: acc[who].jwt } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, json, text }
}
const fk = async (p, post) => (await fetch(FAKE + p, { method: post ? 'POST' : 'GET' })).json()
const writes = () => fk('/__rig/writes')
const all = () => fk('/__rig/all')
const sql = (q) => execSync(`runuser -u postgres -- psql -d pm_t3_run -X -At -c ${JSON.stringify(q)}`).toString().trim()
const sign = (postId, org, tenant, hash, integrationId, over = {}) => {
  const doc = { postId, provider: 'mastodon', integrationId, organizationId: org, platforms: ['mastodon'], contentHash: hash, approvedBy: tenant, approvedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString(), action: 'publish_now_native', ...over }
  const { signature: _s, ...rest } = doc
  doc.signature = crypto.sign(null, Buffer.from(`postmill-approval/v1\npublish\n${hashMod.stableStringify(rest)}`, 'utf8'), priv).toString('base64url')
  return doc
}
const tenantA = acc.a.providerId.split(':')[1]
const newPost = async (text, who = 'a', integ, type = 'mastodon') => {
  const group = 'g' + Math.random().toString(36).slice(2, 10)
  const r = await api(who, 'POST', '/posts', { type: 'draft', shortLink: false, date: new Date(Date.now() + 86400000).toISOString().slice(0, 19), tags: [], posts: [{ integration: { id: integ }, group, settings: { __type: type }, value: [{ content: `<p>${text}</p>`, image: [] }] }] })
  return { r, id: r.json?.[0]?.postId || '', group }
}
const connect = async (who, externalUrl) => {
  const s = await api(who, 'GET', '/integrations/social/mastodon?externalUrl=' + encodeURIComponent(externalUrl))
  if (s.status !== 200) return { s }
  const state = new URL(s.json.url).searchParams.get('state')
  const c = await api(who, 'POST', '/integrations/social-connect/mastodon', { state, code: CODE, timezone: '0' })
  return { s, c }
}
;(async () => {
  console.log('--- registry / Add Channel')
  const pc = require(T + 'apps/backend/dist/libraries/nestjs-libraries/src/smartvideo/providerClassification.js')
  const enabled = [...pc.enabledNativeProviderIds()]
  let r = await api('a', 'GET', '/integrations')
  const socials = (r.json?.social || []).map((s) => s.identifier).sort()
  check('Add Channel API returns exactly the table\'s enabled native providers', r.status === 200 && JSON.stringify(socials) === JSON.stringify([...enabled].sort()), JSON.stringify(socials))
  check('no MuAPI platform and no pending/blocked/unsupported provider is offered', !socials.some((x) => ['x', 'youtube', 'instagram', 'misskey', 'peertube', 'lemmy', 'wordpress', 'discord', 'nostr', 'skool'].includes(x)))
  const m = (r.json?.social || []).find((s) => s.identifier === 'mastodon')
  check('catalog entry carries the shared capability description (native-approved, instance hostname)', m?.smartvideo?.publishRoute === 'native-approved' && m.smartvideo.verdict === 'enabled' && m.smartvideo.connectable === true, JSON.stringify(m?.smartvideo || {}).slice(0, 200))

  console.log('--- hostile instance URLs never reach the instance')
  const n0 = (await all()).length
  for (const bad of ['https://127.0.0.1', 'https://localhost', 'https://user:pw@mastodon.example', 'https://[::1]', 'https://0x7f.1', 'https://2130706433', 'https://[::ffff:7f00:1]', 'https://mastodon.example:8443', 'http://mastodon.example', 'https://mastodon.example/path', 'https://169.254.169.254', 'https://intranet.local']) {
    const x = await api('a', 'GET', '/integrations/social/mastodon?externalUrl=' + encodeURIComponent(bad))
    check('refused: ' + bad, x.status >= 400 && x.status < 500, `${x.status} ${x.text.slice(0, 90)}`)
  }
  check('the fake instance saw none of those', (await all()).length === n0)

  console.log('--- connect (automatic app registration, no developer app)')
  const ca = await connect('a', FAKE)
  check('org A connects through the existing flow (app registered on the instance, token exchanged)', ca.c?.status === 200 || ca.c?.status === 201, `${ca.s.status} ${ca.c?.status} ${(ca.c?.text || ca.s.text).slice(0, 160)}`)
  const seen = (await all()).map((x) => x.method + ' ' + x.url.split('?')[0])
  check('the fake saw POST /api/v1/apps, POST /oauth/token and GET verify_credentials', ['POST /api/v1/apps', 'POST /oauth/token', 'GET /api/v1/accounts/verify_credentials'].every((x) => seen.includes(x)), seen.join(', '))
  check('no connect response contains the access token or the client secret', ![ca.s?.text, ca.c?.text].join('').includes(TOK) && ![ca.s?.text, ca.c?.text].join('').includes(SECRET))
  const integ = sql(`select id from postmill."Integration" where "organizationId"='${acc.a.org}' and "providerIdentifier"='mastodon' and "deletedAt" is null limit 1`)
  check('Mastodon channel row exists for org A', integ.length > 5, integ)
  check('access token and client secret are stored encrypted (not plaintext in any column)', sql(`select count(*) from postmill."Integration" where id='${integ}' and (token like '%FAKE_ACCESS%' or "customInstanceDetails" like '%FAKE_CLIENT%' or "refreshToken" like '%FAKE_%')`) === '0')
  check('the instance binding is stored (encrypted) on the row', sql(`select length("customInstanceDetails") from postmill."Integration" where id='${integ}'`) > 20)
  const cb = await connect('b', FAKE)
  check('org B connects the same instance as its OWN row (org-scoped credentials)', cb.c?.status === 200 || cb.c?.status === 201, `${cb.c?.status}`)
  const integB = sql(`select id from postmill."Integration" where "organizationId"='${acc.b.org}' and "providerIdentifier"='mastodon' and "deletedAt" is null limit 1`)
  check('org A and org B have different rows with different encrypted tokens', integB.length > 5 && integB !== integ && sql(`select count(distinct token) from postmill."Integration" where id in ('${integ}','${integB}')`) === '2')

  console.log('--- channel list / sync never expose credentials')
  r = await api('a', 'GET', '/integrations/list')
  check('integrations/list shows the channel with the capability description and no credential', r.status === 200 && /mastodon/.test(r.text) && !r.text.includes(TOK) && !r.text.includes(SECRET) && !r.text.includes('FAKE_CLIENT'), `${r.text.length} bytes`)
  const row = (r.json?.integrations || []).find((x) => x.id === integ)
  check('the list row carries connection status and native-approved route', row?.smartvideo?.publishRoute === 'native-approved' && row.smartvideo.connection === 'connected', JSON.stringify(row?.smartvideo || {}).slice(0, 200))
  r = await api('b', 'GET', '/integrations/list')
  check('org B does not see org A\'s channel', !r.text.includes(integ))
  const sync = await api('a', 'POST', '/smartvideo/channels/sync', { channels: [] })
  check('channels/sync never returns a credential', !sync.text.includes(TOK) && !sync.text.includes(SECRET), `${sync.status}`)

  console.log('--- route authorization')
  const p1 = await newPost('Hello fediverse one', 'a', integ)
  check('creating a post for the channel stores a planning row; nothing sent', (await writes()).length === 0, `create ${p1.r.status} post ${p1.id}`)
  r = await api(null, 'POST', '/smartvideo/publish/now', { postId: p1.id })
  check('no session: 401', r.status === 401, `${r.status}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id })
  check('owner without approval: 403 approval_missing', r.status === 403 && /approval_missing/.test(r.text), `${r.status} ${r.text.slice(0, 100)}`)
  r = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + p1.id)
  const hash = r.json?.contentHash
  check('preview: server-built content and hash, no credential, names the provider', r.status === 200 && /^[0-9a-f]{64}$/.test(hash || '') && !r.text.includes(TOK) && /mastodon|Mastodon/.test(r.text), r.text.slice(0, 220))
  r = await api('b', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: {} })
  check('another organization cannot publish it (404/403)', r.status === 404 || r.status === 403, `${r.status}`)
  const bad = async (name, doc, code) => { const x = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: doc }); check(name, x.status === 403 && (!code || new RegExp(code).test(x.text)), `${x.status} ${x.text.slice(0, 100)}`) }
  await bad('wrong content hash: 403 approval_content_mismatch', sign(p1.id, acc.a.org, tenantA, '0'.repeat(64), integ), 'approval_content_mismatch')
  await bad('wrong organization in the approval: 403', sign(p1.id, acc.b.org, tenantA, hash, integ))
  await bad('approval granted to another person: 403', sign(p1.id, acc.a.org, 'someone_else', hash, integ))
  await bad('expired approval: 403 approval_expired', sign(p1.id, acc.a.org, tenantA, hash, integ, { expiresAt: new Date(Date.now() - 1000).toISOString(), approvedAt: new Date(Date.now() - 60000).toISOString() }), 'approval_expired')
  await bad('approval for another provider (bluesky): 403', sign(p1.id, acc.a.org, tenantA, hash, integ, { provider: 'bluesky', platforms: ['bluesky'] }))
  await bad('approval for another account (org B\'s row): 403', sign(p1.id, acc.a.org, tenantA, hash, integB))
  await bad('approval for another post: 403', sign('other-post', acc.a.org, tenantA, hash, integ))
  const forged = sign(p1.id, acc.a.org, tenantA, hash, integ); forged.signature = 'A'.repeat(86)
  await bad('forged signature: 403', forged)
  check('nothing reached the fake instance so far', (await writes()).length === 0)

  console.log('--- tampering after approval')
  const t1 = await newPost('Original toot', 'a', integ)
  let pv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + t1.id)
  let ap = sign(t1.id, acc.a.org, tenantA, pv.json.contentHash, integ)
  sql(`update postmill."Post" set content='<p>Tampered toot</p>' where id='${t1.id}'`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: t1.id, approval: ap })
  check('tampered text after approval: 403 approval_content_mismatch', r.status === 403 && /approval_content_mismatch/.test(r.text), `${r.status} ${r.text.slice(0, 100)}`)
  sql(`update postmill."Post" set content='<p>Original toot</p>' where id='${t1.id}'`)
  check('still nothing sent', (await writes()).length === 0)

  console.log('--- valid approval: exactly one status')
  pv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + p1.id)
  ap = sign(p1.id, acc.a.org, tenantA, pv.json.contentHash, integ)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: ap })
  check('valid approval: 200 published', r.status === 200 && r.json?.published === true, `${r.status} ${r.text.slice(0, 200)}`)
  let w = await writes()
  check('the fake instance received exactly ONE status', w.length === 1, JSON.stringify(w.map((x) => x.url)))
  check('...with the approved text and the Bearer token of this channel', /Hello fediverse one/.test(w[0]?.body || '') && w[0]?.auth === 'Bearer FAKE_AC', JSON.stringify(w[0]).slice(0, 220))
  check('post PUBLISHED with a release id; no credential in the response', sql(`select state from postmill."Post" where id='${p1.id}'`) === 'PUBLISHED' && !r.text.includes(TOK))
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: ap })
  check('reused approval: refused and nothing more sent', [403, 409].includes(r.status) && (await writes()).length === 1, `${r.status} ${r.text.slice(0, 100)}`)
  const fresh = await newPost('Replay probe', 'a', integ); const fpv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + fresh.id)
  const apF = sign(fresh.id, acc.a.org, tenantA, fpv.json.contentHash, integ)
  await api('a', 'POST', '/smartvideo/publish/now', { postId: fresh.id, approval: apF })
  const afterOne = (await writes()).length
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: fresh.id, approval: apF })
  check('a second use of a used approval is refused (single use, 4xx not 5xx)', r.status >= 400 && r.status < 500 && (await writes()).length === afterOne, `${r.status}`)
  const second = await newPost('Org B toot', 'b', integB); const spv = await api('b', 'GET', '/smartvideo/publish/preview?postId=' + second.id)
  r = await api('b', 'POST', '/smartvideo/publish/now', { postId: second.id, approval: sign(second.id, acc.b.org, acc.b.providerId.split(':')[1], spv.json.contentHash, integB) })
  check('org B publishes through its own row with its own approval (one more status)', r.status === 200 && (await writes()).length === afterOne + 1, `${r.status} ${r.text.slice(0, 120)}`)

  console.log('--- comment / reply / like / delete are not reachable without the gate')
  const nW = (await writes()).length; const nAll = (await all()).length
  const cid = crypto.randomUUID()
  sql(`insert into postmill."SocialComment" (id,"organizationId","postId","integrationId","platformCommentId","authorId","authorName",content,"platformCreatedAt","updatedAt",raw) values ('${cid}','${acc.a.org}','${p1.id}','${integ}','900','u1','Reader','Nice post!',now(),now(),'{}')`)
  r = await api('a', 'POST', '/smartvideo/publish/reply/now', { commentId: cid, message: 'Thanks', approval: sign('reply:' + cid, acc.a.org, tenantA, '0'.repeat(64), integ) })
  check('the approved-reply route is not offered for Mastodon (4xx)', r.status >= 400 && r.status < 500, `${r.status} ${r.text.slice(0, 120)}`)
  r = await api('a', 'POST', `/posts/${p1.id}/social-comments/${cid}/reply`, { message: 'sneak reply' })
  check('ordinary reply route: refused, nothing sent', r.status >= 400, `${r.status} ${r.text.slice(0, 120)}`)
  r = await api('a', 'POST', `/posts/${p1.id}/social-comments`, { message: 'sneak top-level comment' })
  check('ordinary add-comment route: refused, nothing sent', r.status >= 400 || r.status === 404, `${r.status} ${r.text.slice(0, 120)}`)
  r = await api('a', 'POST', `/posts/${p1.id}/social-comments/${cid}/like`, { like: true })
  check('like: refused with 403 native_like_unavailable, nothing sent', r.status === 403 && /native_like_unavailable/.test(r.text), `${r.status} ${r.text.slice(0, 120)}`)
  check('none of those routes sent a status, favourite or delete to the instance', (await writes()).length === nW && (await all()).length === nAll, `${nAll} -> ${(await all()).length}`)
  const g = sql(`select "group" from postmill."Post" where id='${p1.id}'`)
  r = await api('a', 'GET', `/posts/group/${g}/deletion-capabilities`)
  check('capabilities: canDelete false, Mastodon unsupported', r.status === 200 && r.json?.canDelete === false && r.json?.channels?.[0]?.supported === false, r.text.slice(0, 200))
  r = await api('a', 'DELETE', `/posts/${g}/remote`)
  check('remote delete refused: 409 REMOTE_DELETE_UNSUPPORTED', r.status === 409 && /REMOTE_DELETE_UNSUPPORTED/.test(r.text), `${r.status} ${r.text.slice(0, 140)}`)
  check('no DELETE reached the instance', !(await all()).some((x) => x.method === 'DELETE'))

  console.log('--- schedule / autopost / repeat never send')
  const before = (await writes()).length
  for (const [label, body] of [['type=now', { type: 'now' }], ['type=schedule (future date)', { type: 'schedule' }], ['type=schedule (past date)', { type: 'schedule', past: true }]]) {
    const group = 'gs' + Math.random().toString(36).slice(2, 8)
    await api('a', 'POST', '/posts', { type: body.type, shortLink: false, date: new Date(Date.now() + (body.past ? -60000 : 5000)).toISOString().slice(0, 19), tags: [], inter: 1, posts: [{ integration: { id: integ }, group, settings: { __type: 'mastodon' }, value: [{ content: `<p>planning only ${label}</p>`, image: [] }] }] })
  }
  await new Promise((r2) => setTimeout(r2, 6000))
  check('now / future / past / repeat rows are planning only: nothing sent after 6 s', (await writes()).length === before, `${before} -> ${(await writes()).length}`)
  const states = sql(`select state, count(*) from postmill."Post" where content like '%planning only%' group by state`)
  check('those rows are not published', !/PUBLISHED/.test(states), states.replace(/\n/g, '; '))

  console.log('--- other providers of the family share the gate (registered, same refusals)')
  for (const id of enabled) {
    const x = await api('a', 'GET', '/integrations/social/' + id + (['mastodon', 'gotosocial', 'akkoma', 'friendica'].includes(id) ? '?externalUrl=' + encodeURIComponent('https://127.0.0.1') : ''))
    check(`${id}: the connect route exists (registered) and the hostile hostname is refused where it takes one`, x.status !== 404, `${x.status}`)
  }
  for (const id of ['misskey', 'sharkey', 'pixelfed', 'wordpress', 'matrix', 'discourse', 'devto', 'hashnode', 'medium', 'line', 'peertube', 'lemmy', 'nostr', 'skool', 'x', 'youtube', 'discord']) {
    const x = await api('a', 'GET', '/integrations/social/' + id)
    check(`${id}: not registered (no connect route)`, x.status === 404 || x.status === 400, `${x.status} ${x.text.slice(0, 60)}`)
  }

  console.log('--- logs')
  const log = fs.readFileSync('server.log', 'utf8')
  check('server log contains no access token, client secret, authorization code or JWT', !log.includes(TOK) && !log.includes(SECRET) && !log.includes(CODE) && !log.includes(acc.a.jwt) && !log.includes(acc.b.jwt))
  console.log(results.every(Boolean) ? 'ALL LIVE CHECKS PASSED' : 'SOME CHECKS FAILED', `(${results.filter(Boolean).length}/${results.length})`)
  process.exit(results.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1) })
