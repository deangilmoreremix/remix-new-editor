// RIG ONLY. Live checks against the REAL built backend (main.js) on loopback: throwaway local Postgres 16 + Redis, forged session JWTs, a throwaway
// Ed25519 host key, and ONE local fake server (127.0.0.1:8820) reached only through preload.cjs. Nothing external is contacted; no real token.
// Covers the ten providers of patch 0024 over every auth family, plus the registry for the whole enabled set.
const fs = require('fs'); const crypto = require('crypto'); const { execSync } = require('child_process')
const T = process.env.RIG_TREE + '/'
const acc = JSON.parse(fs.readFileSync('accounts.json', 'utf8'))
const API = 'http://127.0.0.1:' + process.env.PORT
const FAKE = process.env.RIG_FAKE_ORIGIN
const priv = crypto.createPrivateKey(fs.readFileSync('approval-private.pem'))
const hashMod = require(T + 'apps/backend/dist/libraries/nestjs-libraries/src/smartvideo/hash.js')
const results = []
const check = (name, ok, detail = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + String(detail).slice(0, 200) : ''}`) }
const unthrottle = () => { try { execSync(`redis-cli -p 6390 -n 6 --scan --pattern '*:hits' | xargs -r redis-cli -p 6390 -n 6 del`, { stdio: 'ignore' }) } catch { /* rig only */ } }
const api = async (who, method, path, body) => {
  unthrottle()
  const res = await fetch(API + path, { method, headers: { ...(who ? { auth: acc[who].jwt } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, json, text }
}
const fake = async (p, post) => (await fetch(FAKE + p, { method: post ? 'POST' : 'GET' })).json()
const sql = (q) => execSync(`runuser -u postgres -- psql -d pm_pm2_run -X -At -c ${JSON.stringify(q)}`).toString().trim()
const sign = (provider, postId, org, tenant, hash, integrationId, over = {}) => {
  const doc = { postId, provider, integrationId, organizationId: org, platforms: [provider], contentHash: hash, approvedBy: tenant, approvedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString(), action: 'publish_now_native', ...over }
  const { signature: _s, ...rest } = doc
  doc.signature = crypto.sign(null, Buffer.from(`postmill-approval/v1\npublish\n${hashMod.stableStringify(rest)}`, 'utf8'), priv).toString('base64url')
  return doc
}
const tenantA = acc.a.providerId.split(':')[1]
const tok = (id) => `FAKE_${id.toUpperCase()}_SECRET_0123456789abcdefghij`
const WPPW = 'abcd efgh ijkl mnop qrst uvwx'
// How each provider connects, what a publish looks like, and which request on the fake is "the write".
const SPEC = {
  misskey: { kind: 'miauth', ext: 'https://mk.rig.test', settings: {}, write: (r) => r.method === 'POST' && r.url.split('?')[0] === '/api/notes/create', cred: () => 'FAKE_MISSKEY_TOKEN_0123456789abcdef', family: 'MiAuth permission page' },
  sharkey: { kind: 'miauth', ext: 'https://sk.rig.test', settings: {}, write: (r) => r.method === 'POST' && r.url.split('?')[0] === '/api/notes/create', cred: () => 'FAKE_MISSKEY_TOKEN_0123456789abcdef', family: 'MiAuth permission page' },
  pixelfed: { kind: 'fields', creds: () => ({ instance: 'https://px.rig.test', token: tok('pixelfed') }), settings: {}, image: true, write: (r) => r.method === 'POST' && r.url.split('?')[0] === '/api/v1/statuses', cred: () => tok('pixelfed'), family: 'instance URL + token' },
  wordpress: { kind: 'fields', creds: () => ({ domain: 'https://wp.rig.test', username: 'editor', password: WPPW }), settings: { title: 'Hello WordPress', type: 'posts' }, write: (r) => r.method === 'POST' && r.url.split('?')[0] === '/wp-json/wp/v2/posts', cred: () => WPPW, family: 'site URL + application password' },
  matrix: { kind: 'fields', creds: () => ({ homeserverUrl: 'https://mx.rig.test', accessToken: tok('matrix'), roomId: '!room:mx.rig.test' }), settings: {}, write: (r) => r.method === 'PUT' && r.url.startsWith('/_matrix/client/v3/rooms/'), cred: () => tok('matrix'), family: 'homeserver + token + room' },
  discourse: { kind: 'fields', creds: () => ({ baseUrl: 'https://forum.rig.test', apiKey: tok('discourse'), apiUsername: 'smartsocial', defaultCategory: '7' }), settings: {}, write: (r) => r.method === 'POST' && r.url.split('?')[0] === '/posts.json', cred: () => tok('discourse'), family: 'forum URL + API key' },
  devto: { kind: 'fields', creds: () => ({ apiKey: tok('devto') }), settings: { title: 'My DEV article', tags: [] }, write: (r) => r.method === 'POST' && r.url.split('?')[0] === '/api/articles', cred: () => tok('devto'), family: 'token only' },
  medium: { kind: 'fields', creds: () => ({ apiKey: tok('medium') }), settings: { title: 'Medium story title', subtitle: 'A subtitle here', tags: [] }, write: (r) => r.method === 'POST' && /\/posts$/.test(r.url.split('?')[0]), cred: () => tok('medium'), family: 'token only' },
  hashnode: { kind: 'fields', creds: () => ({ apiKey: tok('hashnode') }), settings: { title: 'Hashnode article', publication: 'pub1', tags: [{ value: 'tag1', label: 'Tag' }] }, write: (r) => r.method === 'POST' && r.url === '/' && /publishPost/.test(r.body), cred: () => tok('hashnode'), family: 'token only' },
  line: { kind: 'config', token: () => tok('line'), settings: {}, write: (r) => r.method === 'POST' && r.url.split('?')[0] === '/v2/bot/message/broadcast', cred: () => tok('line'), family: 'own channel token (Settings)' },
}
const mentions = (id) => (r) => new RegExp('\\b' + id + '\\b').test(r.body || '')
const writesFor = async (id) => (await fake('/__rig/all')).filter((r) => SPEC[id].write(r) && mentions(id)(r))
const allReq = () => fake('/__rig/all')
const newPost = async (id, text, who, integ, withImage) => {
  const group = 'g' + Math.random().toString(36).slice(2, 10)
  const image = withImage ? [{ id: 'img-' + group, path: 'https://cdn.rig.test/files/a.png' }] : []
  const r = await api(who, 'POST', '/posts', { type: 'draft', shortLink: false, date: new Date(Date.now() + 86400000).toISOString().slice(0, 19), tags: [], posts: [{ integration: { id: integ }, group, settings: { __type: id, ...SPEC[id].settings }, value: [{ content: `<p>${text}</p>`, image }] }] })
  return { r, id: r.json?.[0]?.postId || '', group }
}
const stateOf = (url) => new URL(url).searchParams.get('state')
const connect = async (id, who) => {
  const s = SPEC[id]
  const secrets = []
  if (s.kind === 'miauth') {
    const a = await api(who, 'GET', `/integrations/social/${id}?externalUrl=` + encodeURIComponent(s.ext))
    if (a.status !== 200 || !a.json?.url) return { a }
    const session = new URL(a.json.url).pathname.split('/').pop()
    const c = await api(who, 'POST', `/integrations/social-connect/${id}`, { state: session, code: session, timezone: '0' })
    return { a, c, text: a.text + c.text }
  }
  let config
  if (s.kind === 'config') {
    const cfg = await api(who, 'POST', '/channels/config', { identifier: id, name: 'rig ' + id, enabled: true, clientId: s.token() })
    config = cfg.json?.id
    if (!config) return { a: cfg }
  }
  const a = await api(who, 'GET', `/integrations/social/${id}` + (config ? `?config=${config}` : ''))
  if (a.status !== 200 || !a.json?.url) return { a }
  const state = a.json.url
  let prep = { text: '' }
  if (s.kind === 'fields') {
    prep = await api(who, 'POST', `/integrations/social/${id}/credentials`, { state, credentials: s.creds() })
    if (prep.status >= 300) return { a, prep }
  }
  const c = await api(who, 'POST', `/integrations/social-connect/${id}`, { state, code: s.kind === 'config' ? 'connect' : 'x', timezone: '0' })
  return { a, prep, c, text: a.text + prep.text + c.text }
}
const rowOf = (id, who) => sql(`select id from postmill."Integration" where "organizationId"='${acc[who].org}' and "providerIdentifier"='${id}' and "deletedAt" is null limit 1`)

;(async () => {
  const pc = require(T + 'apps/backend/dist/libraries/nestjs-libraries/src/smartvideo/providerClassification.js')
  const enabled = [...pc.enabledNativeProviderIds()]
  const NEW = Object.keys(SPEC)
  console.log('--- registry and Add Channel catalogue')
  let r = await api('a', 'GET', '/integrations')
  const socials = (r.json?.social || []).map((s) => s.identifier).sort()
  check('Add Channel API returns exactly the table\'s enabled native providers (16)', r.status === 200 && enabled.length === 16 && JSON.stringify(socials) === JSON.stringify([...enabled].sort()), JSON.stringify(socials))
  check('no MuAPI platform and no blocked/unsupported provider is offered', !socials.some((x) => ['x', 'youtube', 'instagram', 'facebook', 'linkedin', 'tiktok', 'peertube', 'lemmy', 'nostr', 'skool', 'listmonk', 'odysee', 'moltbook', 'discord', 'reddit'].includes(x)), socials.join(','))
  for (const id of NEW) {
    const e = (r.json?.social || []).find((s) => s.identifier === id)
    const sv = e?.smartvideo || {}
    check(`${id}: catalogue entry is native-approved, enabled, connectable`, sv.publishRoute === 'native-approved' && sv.verdict === 'enabled' && sv.connectable === true, JSON.stringify(sv).slice(0, 200))
  }
  const media = Object.fromEntries(NEW.map((id) => [id, (r.json.social.find((s) => s.identifier === id).smartvideo || {})]))
  const keys = Object.keys(media.devto)
  console.log('capability keys:', keys.join(','))
  for (const id of ['devto', 'hashnode', 'medium']) check(`${id}: text only, offers no media in the shared capability`, JSON.stringify(media[id]).match(/"maxMedia":0|"media":\{[^}]*"max":0|"maxMedia":0/) !== null || (media[id].media?.maxCount === 0) || (media[id].maxMedia === 0), JSON.stringify(media[id]).slice(0, 240))
  check('pixelfed is image only (no video), up to 10', /10/.test(JSON.stringify(media.pixelfed)) && !/"video":true/.test(JSON.stringify(media.pixelfed)), JSON.stringify(media.pixelfed).slice(0, 240))

  console.log('--- hostile instance addresses are refused by the shipped validators before any request')
  const n0 = (await allReq()).length
  const hostile = ['https://127.0.0.1', 'https://localhost', 'https://user:pw@mx.example', 'https://[::1]', 'https://0x7f.1', 'https://2130706433', 'https://[::ffff:7f00:1]', 'https://mx.example:8443', 'http://mx.example', 'https://169.254.169.254', 'https://intranet.local']
  for (const bad of hostile) {
    const x = await api('a', 'GET', '/integrations/social/misskey?externalUrl=' + encodeURIComponent(bad))
    check('misskey refuses ' + bad, x.status >= 400 && x.status < 500, `${x.status} ${x.text.slice(0, 80)}`)
  }
  const hostileCreds = { pixelfed: (h) => ({ instance: h, token: tok('pixelfed') }), wordpress: (h) => ({ domain: h, username: 'u', password: WPPW }), matrix: (h) => ({ homeserverUrl: h, accessToken: tok('matrix'), roomId: '!r:x.y' }), discourse: (h) => ({ baseUrl: h, apiKey: tok('discourse'), apiUsername: 'u', defaultCategory: '1' }) }
  for (const [id, mk] of Object.entries(hostileCreds)) {
    for (const bad of ['https://127.0.0.1', 'http://px.example.com', 'https://[::1]/', 'https://u:p@h.example.com', 'https://h.example.com:8443', 'https://localhost.']) {
      const a = await api('a', 'GET', `/integrations/social/${id}`)
      const prep = a.json?.url ? await api('a', 'POST', `/integrations/social/${id}/credentials`, { state: a.json.url, credentials: mk(bad) }) : { status: 0 }
      let refused = prep.status >= 400
      if (!refused && a.json?.url) { const c = await api('a', 'POST', `/integrations/social-connect/${id}`, { state: a.json.url, code: 'x', timezone: '0' }); refused = c.status >= 400 || /error|invalid|denied|not/i.test(c.text) && !rowOf(id, 'a') }
      check(`${id} refuses ${bad}`, refused && !rowOf(id, 'a'), '')
    }
  }
  check('the fake server saw none of those', (await allReq()).length === n0, `${n0} -> ${(await allReq()).length}`)

  console.log('--- connect through the existing flow, per auth family')
  const rows = {}, rowsB = {}
  for (const id of NEW) {
    const c = await connect(id, 'a')
    const ok = c.c && (c.c.status === 200 || c.c.status === 201)
    check(`${id} (${SPEC[id].family}): org A connects`, ok, c.c ? `${c.c.status} ${c.c.text.slice(0, 120)}` : JSON.stringify(c).slice(0, 200))
    rows[id] = rowOf(id, 'a')
    check(`${id}: channel row exists for org A`, rows[id].length > 5, rows[id])
    check(`${id}: no connect response contains the credential`, !String(c.text || '').includes(SPEC[id].cred()))
    check(`${id}: credential is not stored in plaintext in any column`, sql(`select count(*) from postmill."Integration" where id='${rows[id]}' and (token like '%${SPEC[id].cred().slice(0, 12)}%' or coalesce("customInstanceDetails",'') like '%${SPEC[id].cred().slice(0, 12)}%' or coalesce("refreshToken",'') like '%${SPEC[id].cred().slice(0, 12)}%')`) === '0')
    const cb = await connect(id, 'b'); rowsB[id] = rowOf(id, 'b')
    check(`${id}: org B connects as its OWN row (org-scoped credentials)`, rowsB[id].length > 5 && rowsB[id] !== rows[id], `${cb.c?.status}`)
  }
  r = await api('a', 'GET', '/integrations/list')
  check('integrations/list shows every new channel with no credential', r.status === 200 && NEW.every((id) => r.text.includes(rows[id])) && !NEW.some((id) => r.text.includes(SPEC[id].cred())), `${r.text.length} bytes`)
  const rb = await api('b', 'GET', '/integrations/list')
  check('org B does not see org A\'s channels', NEW.every((id) => !rb.text.includes(rows[id])))
  const sync = await api('a', 'POST', '/smartvideo/channels/sync', { channels: [] })
  check('channels/sync never returns a credential', !NEW.some((id) => sync.text.includes(SPEC[id].cred())), `${sync.status}`)

  for (const id of NEW) {
    console.log(`--- ${id}: approval gate, one write, isolation`)
    const S = SPEC[id], integ = rows[id], integB = rowsB[id]
    const p1 = await newPost(id, `Hello from ${id} one`, 'a', integ, S.image)
    check(`${id}: draft created, nothing sent`, p1.id && (await writesFor(id)).length === 0, `create ${p1.r.status} ${p1.r.text.slice(0, 120)}`)
    let x = await api(null, 'POST', '/smartvideo/publish/now', { postId: p1.id })
    check(`${id}: no session: 401`, x.status === 401, `${x.status}`)
    x = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id })
    check(`${id}: owner without approval: 403 approval_missing`, x.status === 403 && /approval_missing/.test(x.text), `${x.status} ${x.text.slice(0, 80)}`)
    x = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + p1.id)
    const hash = x.json?.contentHash
    check(`${id}: preview has a server-built hash and no credential`, x.status === 200 && /^[0-9a-f]{64}$/.test(hash || '') && !x.text.includes(S.cred()), x.text.slice(0, 160))
    x = await api('b', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: {} })
    check(`${id}: another organization cannot publish it`, x.status === 404 || x.status === 403, `${x.status}`)
    const bad = async (name, doc, code) => { const y = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: doc }); check(`${id}: ${name}`, y.status === 403 && (!code || new RegExp(code).test(y.text)), `${y.status} ${y.text.slice(0, 90)}`) }
    await bad('wrong content hash refused', sign(id, p1.id, acc.a.org, tenantA, '0'.repeat(64), integ), 'approval_content_mismatch')
    await bad('wrong organization refused', sign(id, p1.id, acc.b.org, tenantA, hash, integ))
    await bad('approval for another person refused', sign(id, p1.id, acc.a.org, 'someone_else', hash, integ))
    await bad('expired approval refused', sign(id, p1.id, acc.a.org, tenantA, hash, integ, { expiresAt: new Date(Date.now() - 1000).toISOString(), approvedAt: new Date(Date.now() - 60000).toISOString() }), 'approval_expired')
    await bad('approval for another provider refused', sign(id === 'devto' ? 'medium' : 'devto', p1.id, acc.a.org, tenantA, hash, integ))
    await bad('approval for another channel (org B row) refused', sign(id, p1.id, acc.a.org, tenantA, hash, integB))
    await bad('approval for another post refused', sign(id, 'other-post', acc.a.org, tenantA, hash, integ))
    const forged = sign(id, p1.id, acc.a.org, tenantA, hash, integ); forged.signature = 'A'.repeat(86)
    await bad('forged signature refused', forged)
    check(`${id}: nothing reached the fake so far`, (await writesFor(id)).length === 0)
    // changed text after approval
    const t1 = await newPost(id, `Original ${id}`, 'a', integ, S.image)
    const pv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + t1.id)
    const ap0 = sign(id, t1.id, acc.a.org, tenantA, pv.json.contentHash, integ)
    sql(`update postmill."Post" set content='<p>Tampered ${id}</p>' where id='${t1.id}'`)
    x = await api('a', 'POST', '/smartvideo/publish/now', { postId: t1.id, approval: ap0 })
    check(`${id}: text changed after approval: 403 approval_content_mismatch`, x.status === 403 && /approval_content_mismatch/.test(x.text), `${x.status} ${x.text.slice(0, 90)}`)
    check(`${id}: still nothing sent`, (await writesFor(id)).length === 0)
    // the valid approval: exactly one write
    const reqsBefore = (await allReq()).length
    const pv1 = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + p1.id)
    const ap = sign(id, p1.id, acc.a.org, tenantA, pv1.json.contentHash, integ)
    x = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: ap })
    check(`${id}: valid approval: 200 published`, x.status === 200 && x.json?.published === true, `${x.status} ${x.text.slice(0, 200)}`)
    const w = await writesFor(id)
    check(`${id}: the fake received exactly ONE write`, w.length === 1, JSON.stringify(w.map((q) => q.method + ' ' + q.url)))
    check(`${id}: ...carrying the approved text`, new RegExp(`Hello from ${id} one`).test(w[0]?.body || '') || id === 'line', (w[0]?.body || '').slice(0, 160))
    const credOk = (q) => id === 'misskey' || id === 'sharkey' ? (q.body || '').includes('FAKE_MISSKEY_TOKEN') : id === 'wordpress' ? q.auth.startsWith('Basic ') : (q.auth.includes(S.cred().slice(0, 12)) || (q.auth.startsWith('Bearer ') && S.cred().startsWith(q.auth.slice(7, 19))))
    check(`${id}: ...with this channel's own credential`, w.length === 1 && credOk(w[0]), (w[0]?.auth || '') + ' ' + (w[0]?.body || '').slice(0, 60))
    check(`${id}: post PUBLISHED, no credential in the response`, sql(`select state from postmill."Post" where id='${p1.id}'`) === 'PUBLISHED' && !x.text.includes(S.cred()))
    x = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: ap })
    check(`${id}: reused approval refused, nothing more sent`, [403, 409].includes(x.status) && (await writesFor(id)).length === 1, `${x.status} ${x.text.slice(0, 90)}`)
    const f2 = await newPost(id, `Replay ${id}`, 'a', integ, S.image); const fpv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + f2.id)
    const apF = sign(id, f2.id, acc.a.org, tenantA, fpv.json.contentHash, integ)
    await api('a', 'POST', '/smartvideo/publish/now', { postId: f2.id, approval: apF })
    const afterOne = (await writesFor(id)).length
    x = await api('a', 'POST', '/smartvideo/publish/now', { postId: f2.id, approval: apF })
    check(`${id}: second use of a used approval refused (4xx), no extra write`, x.status >= 400 && x.status < 500 && (await writesFor(id)).length === afterOne, `${x.status}`)
    const pb = await newPost(id, `Org B ${id}`, 'b', integB, S.image); const bpv = await api('b', 'GET', '/smartvideo/publish/preview?postId=' + pb.id)
    x = await api('b', 'POST', '/smartvideo/publish/now', { postId: pb.id, approval: sign(id, pb.id, acc.b.org, acc.b.providerId.split(':')[1], bpv.json.contentHash, integB) })
    check(`${id}: org B publishes through its own row with its own approval`, x.status === 200 && (await writesFor(id)).length === afterOne + 1, `${x.status} ${x.text.slice(0, 120)}`)
    x = await api('a', 'POST', '/smartvideo/publish/now', { postId: pb.id, approval: sign(id, pb.id, acc.a.org, tenantA, bpv.json.contentHash, integB) })
    check(`${id}: org A cannot publish org B's post with org B's channel`, x.status >= 400, `${x.status}`)

    // comment / reply / like / delete closed
    const nW = (await writesFor(id)).length; const nAll = (await allReq()).length
    const cid = crypto.randomUUID()
    sql(`insert into postmill."SocialComment" (id,"organizationId","postId","integrationId","platformCommentId","authorId","authorName",content,"platformCreatedAt","updatedAt",raw) values ('${cid}','${acc.a.org}','${p1.id}','${integ}','900','u1','Reader','Nice post!',now(),now(),'{}')`)
    x = await api('a', 'POST', `/posts/${p1.id}/social-comments/${cid}/reply`, { message: 'sneak reply' })
    check(`${id}: ordinary reply route refused`, x.status >= 400, `${x.status} ${x.text.slice(0, 90)}`)
    x = await api('a', 'POST', `/posts/${p1.id}/social-comments`, { message: 'sneak top-level comment' })
    check(`${id}: ordinary add-comment route refused`, x.status >= 400, `${x.status} ${x.text.slice(0, 90)}`)
    x = await api('a', 'POST', `/posts/${p1.id}/social-comments/${cid}/like`, { like: true })
    check(`${id}: like refused (4xx: not supported or native_like_unavailable)`, x.status >= 400 && x.status < 500, `${x.status} ${x.text.slice(0, 90)}`)
    const g = sql(`select "group" from postmill."Post" where id='${p1.id}'`)
    x = await api('a', 'GET', `/posts/group/${g}/deletion-capabilities`)
    check(`${id}: capabilities say remote delete unsupported`, x.status === 200 && x.json?.canDelete === false, x.text.slice(0, 160))
    x = await api('a', 'DELETE', `/posts/${g}/remote`)
    check(`${id}: remote delete refused 409 REMOTE_DELETE_UNSUPPORTED`, x.status === 409 && /REMOTE_DELETE_UNSUPPORTED/.test(x.text), `${x.status} ${x.text.slice(0, 100)}`)
    check(`${id}: none of those sent anything to the fake`, (await writesFor(id)).length === nW && (await allReq()).length === nAll && !(await allReq()).some((q) => q.method === 'DELETE'), `${nAll} -> ${(await allReq()).length}`)
  }

  console.log('--- schedule / autopost / repeat never send')
  const before = (await allReq()).filter((q) => NEW.some((id) => SPEC[id].write(q))).length // all writes, any provider
  for (const id of ['misskey', 'wordpress', 'line']) {
    for (const [label, past] of [['type=now', false], ['type=schedule future', false], ['type=schedule past', true]]) {
      const group = 'gs' + Math.random().toString(36).slice(2, 8)
      await api('a', 'POST', '/posts', { type: label.includes('now') ? 'now' : 'schedule', shortLink: false, date: new Date(Date.now() + (past ? -60000 : 5000)).toISOString().slice(0, 19), tags: [], inter: 1, posts: [{ integration: { id: rows[id] }, group, settings: { __type: id, ...SPEC[id].settings }, value: [{ content: `<p>planning only ${label}</p>`, image: [] }] }] })
    }
  }
  await new Promise((r2) => setTimeout(r2, 6000))
  const after = (await allReq()).filter((q) => NEW.some((id) => SPEC[id].write(q))).length
  check('now / future / past rows are planning only: no write after 6 s', after === before, `${before} -> ${after}`)
  check('those rows are not published', !/PUBLISHED/.test(sql(`select state from postmill."Post" where content like '%planning only%'`)))

  console.log('--- not-enabled providers have no connect route')
  for (const id of ['peertube', 'lemmy', 'nostr', 'skool', 'listmonk', 'odysee', 'moltbook', 'x', 'youtube', 'discord']) {
    const x = await api('a', 'GET', '/integrations/social/' + id)
    check(`${id}: not registered`, x.status === 404 || x.status === 400, `${x.status} ${x.text.slice(0, 60)}`)
  }

  console.log('--- logs')
  const log = fs.readFileSync('server.log', 'utf8')
  const secrets = NEW.map((id) => SPEC[id].cred()).concat([WPPW, acc.a.jwt, acc.b.jwt])
  check('server log contains no credential, application password or JWT', !secrets.some((s) => log.includes(s)))
  console.log(results.every(Boolean) ? 'ALL LIVE CHECKS PASSED' : 'SOME CHECKS FAILED', `(${results.filter(Boolean).length}/${results.length})`)
  process.exit(results.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1) })
