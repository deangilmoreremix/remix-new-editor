// Live checks against the REAL built backend (main.js) on loopback, local Postgres + Redis. No Bluesky host is reachable or contacted.
const fs = require('fs'); const crypto = require('crypto'); const { execSync } = require('child_process')
const T = '/tmp/claude-0/s/590833020237/scratchpad/v2b2b/tree/'
const acc = JSON.parse(fs.readFileSync('accounts.json', 'utf8'))
const API = 'http://127.0.0.1:3611'
const priv = crypto.createPrivateKey(fs.readFileSync('approval-private.pem'))
const hashMod = require(T + 'apps/backend/dist/libraries/nestjs-libraries/src/smartvideo/hash.js')
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`) }
const api = async (who, method, path, body) => {
  const res = await fetch(API + path, { method, headers: { ...(who ? { auth: acc[who].jwt } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, json, text }
}
const sign = (postId, org, tenant, hash, over = {}) => {
  const doc = { postId, provider: 'bluesky', integrationId: acc.integration, organizationId: org, platforms: ['bluesky'], contentHash: hash, approvedBy: tenant, approvedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString(), action: 'publish_now_native', ...over }
  const { signature: _s, ...rest } = doc
  doc.signature = crypto.sign(null, Buffer.from(`postmill-approval/v1\npublish\n${hashMod.stableStringify(rest)}`, 'utf8'), priv).toString('base64url')
  return doc
}
const sql = (q) => execSync(`psql "postgresql://pm_b2b:throwaway_b2b@127.0.0.1:5432/pm_b2b" -X -At -c ${JSON.stringify(q)}`).toString().trim()
;(async () => {
  console.log('--- registry (live boot: real AppModule)')
  // the registry/tool checks run inside the server process via a debug script (registry.json written by registry.cjs); read it here
  const reg = JSON.parse(fs.readFileSync('registry.json', 'utf8'))
  check('social providers registered = bluesky only', JSON.stringify(reg.social) === JSON.stringify(['social/bluesky@v1']), JSON.stringify(reg.social))
  check('non-social registry is unchanged in kind (media/ai/storage still present)', reg.total > 100, `total ${reg.total}`)
  check('IntegrationManager.getAllowedSocialsIntegrations = [bluesky]', JSON.stringify(reg.allowed) === '["bluesky"]', JSON.stringify(reg.allowed))
  check('integrationSchema tool platform list = bluesky only', /\(bluesky\)/.test(reg.schemaPlatformText) && !/mastodon|telegram|peertube|linkedin|youtube|instagram|x,|threads/i.test(reg.schemaPlatformText), reg.schemaPlatformText)
  check('Inngest registry has no post-publish-*, autopost-process, missing-post-finder, post-import-published', !reg.inngest.some((id) => /^post-publish-|^autopost-process$|^missing-post-finder$|^post-import-published$/.test(id)), `${reg.inngest.length} functions`)

  console.log('--- route authorization')
  let r = await api(null, 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue' })
  check('no session: 401, nothing published', r.status === 401, `status ${r.status}`)
  r = await api(null, 'GET', '/smartvideo/publish/preview?postId=rigpost-queue')
  check('no session: preview 401', r.status === 401, `status ${r.status}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue' })
  check('owner without an approval: 403 approval_missing', r.status === 403 && /approval_missing/.test(r.text), `status ${r.status} ${r.text.slice(0, 120)}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: { garbage: true } })
  check('owner with a malformed approval: 403', r.status === 403, `status ${r.status} ${r.text.slice(0, 120)}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: {}, extra: 1 })
  check('unknown body fields are refused by validation (400)', r.status === 400, `status ${r.status}`)
  r = await api('a', 'GET', '/smartvideo/publish/preview?postId=rigpost-queue')
  check('owner preview: server-built content and hash', r.status === 200 && /^[0-9a-f]{64}$/.test(r.json?.contentHash ?? ''), `status ${r.status} ${r.text.slice(0, 200)}`)
  const hash = r.json?.contentHash
  check('preview does not return tokens or credentials', !/rig-token|rig-refresh|rig-not-an-app-pw|customInstanceDetails|password/i.test(r.text))
  r = await api('b', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: {} })
  check('another organization cannot see/publish the post (404 or 403, never 200)', r.status === 404 || r.status === 403, `status ${r.status} ${r.text.slice(0, 100)}`)

  console.log('--- approval binding (valid signature, wrong binding): refused before any provider call')
  const tenantA = acc.a.providerId.split(':')[1]
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: sign('rigpost-queue', acc.a.org, tenantA, '0'.repeat(64)) })
  check('wrong content hash: 403', r.status === 403 && /approval_content_mismatch/.test(r.text), `${r.status} ${r.text.slice(0, 100)}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: sign('rigpost-queue', acc.b.org, tenantA, hash) })
  check('another organization in the approval: 403', r.status === 403, `${r.status} ${r.text.slice(0, 100)}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: sign('rigpost-queue', acc.a.org, 'someone_else', hash) })
  check('approval granted to another person: 403', r.status === 403, `${r.status} ${r.text.slice(0, 100)}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: sign('rigpost-queue', acc.a.org, tenantA, hash, { expiresAt: new Date(Date.now() - 1000).toISOString(), approvedAt: new Date(Date.now() - 60000).toISOString() }) })
  check('expired approval: 403', r.status === 403, `${r.status} ${r.text.slice(0, 100)}`)
  const fake = sign('rigpost-queue', acc.a.org, tenantA, hash); fake.signature = 'A'.repeat(86)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue', approval: fake })
  check('forged signature: 403', r.status === 403, `${r.status} ${r.text.slice(0, 100)}`)
  check('post is still QUEUE and no release was written', sql(`select state||'|'||coalesce("releaseURL",'') from postmill."Post" where id='rigpost-queue'`) === 'QUEUE|')

  console.log('--- remote delete of a published Bluesky post')
  r = await api('a', 'GET', '/posts/group/g-rigpost-published/deletion-capabilities')
  check('capabilities: canDelete false, Bluesky unsupported', r.status === 200 && r.json?.canDelete === false && r.json?.channels?.[0]?.supported === false, r.text.slice(0, 260))
  r = await api('a', 'DELETE', '/posts/g-rigpost-published/remote')
  check('remote delete is refused (409), nothing deleted', r.status === 409 && /REMOTE_DELETE_UNSUPPORTED/.test(r.text), `${r.status} ${r.text.slice(0, 160)}`)
  check('the published post row still exists and is not deleted', sql(`select count(*) from postmill."Post" where id='rigpost-published' and "deletedAt" is null`) === '1')

  console.log('--- member role')
  r = await api('m', 'GET', '/smartvideo/publish/preview?postId=rigpost-queue')
  check('member role (posts update) can preview but without approval cannot publish', r.status === 200, `preview ${r.status}`)
  r = await api('m', 'POST', '/smartvideo/publish/now', { postId: 'rigpost-queue' })
  check('member without approval: 403 approval_missing', r.status === 403 && /approval_missing/.test(r.text), `${r.status}`)

  console.log('--- planning rows never publish')
  r = await api('a', 'POST', '/posts', { type: 'now', shortLink: false, date: new Date().toISOString().slice(0, 19), tags: [], posts: [{ integration: { id: acc.integration }, group: 'gnow' + Date.now(), settings: { __type: 'bluesky' }, value: [{ content: '<p>plan only</p>', image: [] }] }] })
  await new Promise((r2) => setTimeout(r2, 4000))
  const st = sql(`select state from postmill."Post" where content like '%plan only%' limit 1`)
  check('creating a "now" post only stores a planning row (still QUEUE after 4 s, nothing published)', st === 'QUEUE', `create ${r.status} state ${st}`)

  console.log('--- Redis down => fail closed (503), nothing published')
  const rowCountBefore = sql(`select count(*) from postmill."Post" where state='PUBLISHED'`)
  r = await api('a', 'GET', '/smartvideo/publish/preview?postId=rigpost-queue')
  const h2 = r.json?.contentHash
  execSync(`kill $(cat redis.pid)`)
  await new Promise((r2) => setTimeout(r2, 1500))
  const t0 = Date.now()
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 20000)
  try {
    const res = await fetch(API + '/smartvideo/publish/now', { method: 'POST', signal: ctl.signal, headers: { auth: acc.a.jwt, 'content-type': 'application/json' }, body: JSON.stringify({ postId: 'rigpost-queue', approval: sign('rigpost-queue', acc.a.org, tenantA, h2) }) })
    r = { status: res.status, text: await res.text() }
  } catch (e) { r = { status: 0, text: 'client gave up after 20 s: ' + e.name } } finally { clearTimeout(timer) }
  // Either our bounded store answers 503, or an earlier Redis-backed layer (rate limiter) holds the request: in both cases nothing is published.
  check('Redis down: the request is NOT served as a publish (503 redis_unavailable, or held/failed by an earlier Redis-backed layer)', r.status !== 200, `${r.status} ${r.text.slice(0, 140)} (${Date.now() - t0} ms)`)
  check('nothing published while Redis was down', sql(`select count(*) from postmill."Post" where state='PUBLISHED'`) === rowCountBefore && sql(`select state from postmill."Post" where id='rigpost-queue'`) === 'QUEUE')
  const log = fs.readFileSync('server.log', 'utf8')
  check('server log contains no tokens, no JWT, no stored credentials', !/rig-token|rig-refresh|rig-not-an-app-pw/.test(log) && !log.includes(acc.a.jwt))
  console.log(results.every(Boolean) ? 'ALL LIVE CHECKS PASSED' : 'SOME CHECKS FAILED', `(${results.filter(Boolean).length}/${results.length})`)
  process.exit(results.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1) })
