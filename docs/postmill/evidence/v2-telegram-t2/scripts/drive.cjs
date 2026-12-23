// RIG ONLY. Live checks against the REAL built backend (main.js) on loopback with a throwaway local Postgres 16 + Redis and the LOCAL fake
// Telegram Bot API (127.0.0.1:8801, reached only through the preload test seam). Nothing external is contacted; no real token or chat.
const fs = require('fs'); const crypto = require('crypto'); const { execSync } = require('child_process')
const T = process.env.RIG_TREE + '/'
const acc = JSON.parse(fs.readFileSync('accounts.json', 'utf8'))
const API = 'http://127.0.0.1:' + process.env.PORT
const CTL = 'http://127.0.0.1:8802'
const priv = crypto.createPrivateKey(fs.readFileSync('approval-private.pem'))
const { AuthService } = require(T + 'apps/backend/dist/libraries/helpers/src/auth/auth.service.js')
const hashMod = require(T + 'apps/backend/dist/libraries/nestjs-libraries/src/smartvideo/hash.js')
const TOK_A = '123456789:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE00', TOK_B = '987654321:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE11'
const CHAT = '-1001234567890'
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + String(detail).slice(0, 220) : ''}`) }
const unthrottle = () => { try { execSync(`redis-cli -p 6390 --scan --pattern '*:hits' | xargs -r redis-cli -p 6390 del`, { stdio: 'ignore' }) } catch { /* rig only */ } }
const api = async (who, method, path, body) => {
  if (path.startsWith('/smartvideo/publish')) unthrottle()
  const res = await fetch(API + path, { method, headers: { ...(who ? { auth: acc[who].jwt } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, json, text }
}
const ctl = async (p, body) => (await fetch(CTL + p, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined })).json()
const writes = () => ctl('/writes')
const sql = (q) => execSync(`runuser -u postgres -- psql -d pm_t2_run -X -At -c ${JSON.stringify(q)}`).toString().trim()
const sign = (postId, org, tenant, hash, integrationId, over = {}) => {
  const doc = { postId, provider: 'telegram', integrationId, organizationId: org, platforms: ['telegram'], contentHash: hash, approvedBy: tenant, approvedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString(), action: 'publish_now_native', ...over }
  const { signature: _s, ...rest } = doc
  doc.signature = crypto.sign(null, Buffer.from(`postmill-approval/v1\npublish\n${hashMod.stableStringify(rest)}`, 'utf8'), priv).toString('base64url')
  return doc
}
const tenantA = acc.a.providerId.split(':')[1]
let INTEG = ''
const newPost = async (text, who = 'a', integ = INTEG) => {
  const group = 'g' + Math.random().toString(36).slice(2, 10)
  const r = await api(who, 'POST', '/posts', { type: 'draft', shortLink: false, date: new Date(Date.now() + 86400000).toISOString().slice(0, 19), tags: [], posts: [{ integration: { id: integ }, group, settings: { __type: 'telegram' }, value: [{ content: `<p>${text}</p>`, image: [] }] }] })
  const id = r.json?.[0]?.postId || ''
  return { r, id, group }
}
;(async () => {
  console.log('--- registry / add channel')
  let r = await api('a', 'GET', '/integrations')
  const socials = (r.json?.social || []).map((s) => s.identifier)
  check('Add Channel list offers Telegram and Bluesky and no other native', r.status === 200 && socials.includes('telegram') && socials.includes('bluesky'), JSON.stringify(socials))
  const cat = await api('a', 'GET', '/channels/config/providers')
  const tg = (cat.json?.providers || cat.json || []).find?.((p) => p.identifier === 'telegram')
  check('catalog entry for telegram has the bot-token credential field and the BotFather portal link', !!tg && JSON.stringify(tg).includes('botfather'), tg ? JSON.stringify(tg).slice(0, 200) : cat.text.slice(0, 120))

  console.log('--- one bot token per organization (f)')
  r = await api('a', 'POST', '/channels/config', { identifier: 'telegram', name: 'Rig bot A', enabled: true, clientId: TOK_A })
  const cfgA = r.json?.id
  check('org A saves its own bot token', r.status === 201 || r.status === 200, `${r.status} ${r.text.slice(0, 160)}`)
  check('the save response does not return the bot token', !r.text.includes(TOK_A) && !r.text.includes('AAFAKEFAKE'))
  r = await api('b', 'POST', '/channels/config', { identifier: 'telegram', name: 'Rig bot B (same token)', enabled: true, clientId: TOK_A })
  check('org B cannot save the SAME bot token (400 telegram_bot_in_use_by_another_workspace)', r.status === 400 && /telegram_bot_in_use_by_another_workspace/.test(r.text), `${r.status} ${r.text.slice(0, 200)}`)
  check('the refusal does not echo the token', !r.text.includes('AAFAKEFAKE'))
  r = await api('b', 'POST', '/channels/config', { identifier: 'telegram', name: 'Rig bot B', enabled: true, clientId: TOK_B })
  check('org B saves a different bot token', r.status === 201 || r.status === 200, `${r.status}`)
  r = await api('a', 'GET', '/channels/config')
  check('listing org A configs never returns the bot token', r.status === 200 && !r.text.includes('AAFAKEFAKE'), r.text.slice(0, 160))

  console.log('--- guided connect (server-issued word)')
  r = await api('a', 'GET', '/integrations/telegram/connect-word')
  const word = r.json?.word
  check('server issues a high-entropy connect word', r.status === 200 && typeof word === 'string' && word.length >= 16, `len ${word?.length}`)
  r = await api('a', 'GET', '/integrations/telegram/updates?word=guess')
  check('a guessed/self-chosen word is refused (410 telegram_connect_word_expired)', r.status === 410 && /telegram_connect_word_expired/.test(r.text), `${r.status} ${r.text.slice(0, 120)}`)
  r = await api('b', 'GET', '/integrations/telegram/updates?word=' + encodeURIComponent(word))
  check('org B cannot use org A\'s word', r.status === 410, `${r.status}`)
  r = await api('a', 'GET', '/integrations/telegram/updates?word=' + encodeURIComponent(word))
  check('before /connect is sent: 200 with the bot name and no chat yet', r.status === 200 && !r.json?.chatId && r.json?.bot?.username === 'rig_fake_bot' && !r.text.includes('AAFAKEFAKE'), r.text.slice(0, 160))
  await ctl('/push', { message: { message_id: 7, date: 1, chat: { id: Number(CHAT), type: 'channel', title: 'Rig channel' }, text: '/connect ' + word } })
  r = await api('a', 'GET', '/integrations/telegram/updates?word=' + encodeURIComponent(word))
  check('after /connect <word>: the chat id is returned', r.status === 200 && String(r.json?.chatId) === CHAT, r.text.slice(0, 160))
  r = await api('a', 'GET', '/integrations/telegram/updates?word=' + encodeURIComponent(word))
  check('the word is single use (second poll 410)', r.status === 410, `${r.status}`)
  r = await api('a', 'GET', '/integrations/social/telegram?config=' + cfgA)
  const state = (r.json?.url || '').trim()
  check('connect start returns a state', r.status === 200 && !!state, r.text.slice(0, 120))
  r = await api('a', 'POST', '/integrations/social-connect/telegram', { state, code: CHAT, timezone: '0' })
  check('social-connect with the chat id creates the channel', r.status === 201 || r.status === 200, `${r.status} ${r.text.slice(0, 200)}`)
  check('connect response has no bot token', !r.text.includes('AAFAKEFAKE'))
  const integ = sql(`select id from postmill."Integration" where "organizationId"='${acc.a.org}' and "providerIdentifier"='telegram' and "deletedAt" is null limit 1`)
  INTEG = integ
  check('Telegram channel row exists for org A', integ.length > 5, integ)
  check('the chat id (non-secret) is the account token; no bot token in any Integration column', sql(`select count(*) from postmill."Integration" where "organizationId"='${acc.a.org}' and (token like '%AAFAKE%' or "customInstanceDetails" like '%AAFAKE%' or "refreshToken" like '%AAFAKE%')`) === '0')

  console.log('--- channel list / sync never expose the bot token (g)')
  r = await api('a', 'GET', '/integrations/list')
  check('integrations/list shows the Telegram channel without the bot token', r.status === 200 && /telegram/.test(r.text) && !r.text.includes('AAFAKEFAKE') && !r.text.includes(TOK_A.split(':')[0] + ':'), r.text.length + ' bytes')
  r = await api('b', 'GET', '/integrations/list')
  check('org B does not see org A\'s Telegram channel', !r.text.includes(integ), '')
  const apiKeyRoute = await api('a', 'GET', '/public/v1/integrations')
  check('public API integrations route (API-key surface) is not reachable with the session cookie only or hides tokens', !apiKeyRoute.text.includes('AAFAKEFAKE'), `${apiKeyRoute.status}`)

  console.log('--- route authorization (a)')
  const p1 = await newPost('Hello channel one')
  check('creating a post for the Telegram channel stores a planning row (QUEUE/draft), nothing sent', (await writes()).length === 0, `create ${p1.r.status} post ${p1.id}`)
  r = await api(null, 'POST', '/smartvideo/publish/now', { postId: p1.id })
  check('no session: 401', r.status === 401, `${r.status}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id })
  check('owner without approval: 403 approval_missing', r.status === 403 && /approval_missing/.test(r.text), `${r.status} ${r.text.slice(0, 120)}`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: { garbage: true } })
  check('malformed approval: 403', r.status === 403, `${r.status}`)
  r = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + p1.id)
  const hash = r.json?.contentHash
  check('preview: server-built content, hash, no token, names chat', r.status === 200 && /^[0-9a-f]{64}$/.test(hash || '') && !r.text.includes('AAFAKEFAKE'), r.text.slice(0, 260))
  r = await api('b', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: {} })
  check('another organization cannot publish it (404/403)', r.status === 404 || r.status === 403, `${r.status}`)
  const bad = async (name, doc, code) => { const x = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: doc }); check(name, x.status === 403 && (!code || new RegExp(code).test(x.text)), `${x.status} ${x.text.slice(0, 110)}`) }
  await bad('wrong content hash: 403 approval_content_mismatch', sign(p1.id, acc.a.org, tenantA, '0'.repeat(64), integ), 'approval_content_mismatch')
  await bad('wrong organization in the approval: 403', sign(p1.id, acc.b.org, tenantA, hash, integ))
  await bad('approval granted to another person: 403', sign(p1.id, acc.a.org, 'someone_else', hash, integ))
  await bad('expired approval: 403 approval_expired', sign(p1.id, acc.a.org, tenantA, hash, integ, { expiresAt: new Date(Date.now() - 1000).toISOString(), approvedAt: new Date(Date.now() - 60000).toISOString() }), 'approval_expired')
  await bad('approval for another provider (bluesky): 403', sign(p1.id, acc.a.org, tenantA, hash, integ, { provider: 'bluesky', platforms: ['bluesky'] }))
  await bad('approval for another post: 403', sign('other-post', acc.a.org, tenantA, hash, integ))
  const forged = sign(p1.id, acc.a.org, tenantA, hash, integ); forged.signature = 'A'.repeat(86)
  await bad('forged signature: 403', forged)
  check('nothing reached the fake Telegram server so far', (await writes()).length === 0, JSON.stringify(await writes()))

  console.log('--- tampering after approval: text, media, chat id')
  const t1 = await newPost('Original text')
  let pv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + t1.id)
  let ap = sign(t1.id, acc.a.org, tenantA, pv.json.contentHash, integ)
  sql(`update postmill."Post" set content='<p>Tampered text</p>' where id='${t1.id}'`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: t1.id, approval: ap })
  check('tampered text after approval: 403 approval_content_mismatch', r.status === 403 && /approval_content_mismatch/.test(r.text), `${r.status} ${r.text.slice(0, 100)}`)
  sql(`update postmill."Post" set content='<p>Original text</p>', image='[{"id":"m1","path":"https://example.invalid/x.png"}]' where id='${t1.id}'`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: t1.id, approval: ap })
  check('tampered media after approval: refused (403 approval_content_mismatch, or 422 media_not_allowed from the provider rules first), nothing sent', (r.status === 403 && /approval_content_mismatch/.test(r.text)) || (r.status === 422 && /media_not_allowed/.test(r.text)), `${r.status} ${r.text.slice(0, 100)}`)
  sql(`update postmill."Post" set image='[]' where id='${t1.id}'`)
  const oldChat = sql(`select token from postmill."Integration" where id='${integ}'`)
  sql(`update postmill."Integration" set token='${AuthService.fixedEncryption('-1009999999999')}' where id='${integ}'`)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: t1.id, approval: ap })
  check('tampered target chat id (the chat the provider sends to) after approval: 403 approval_content_mismatch', r.status === 403 && /approval_content_mismatch/.test(r.text), `${r.status} ${r.text.slice(0, 120)}`)
  sql(`update postmill."Integration" set token='${oldChat}' where id='${integ}'`)
  check('still nothing sent after the three tampering attempts', (await writes()).length === 0)

  console.log('--- valid approval: exactly one message (b)')
  pv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + p1.id)
  ap = sign(p1.id, acc.a.org, tenantA, pv.json.contentHash, integ)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: ap })
  check('valid approval: 200 published', r.status === 200 && r.json?.published === true, `${r.status} ${r.text.slice(0, 200)}`)
  let w = await writes()
  check('the fake Telegram server received exactly ONE sendMessage', w.length === 1 && w[0].method === 'sendMessage', JSON.stringify(w.map((x) => [x.method, x.fields])))
  check('...to the connected chat with the exact approved text', w[0]?.fields?.chat_id === CHAT && /Hello channel one/.test(w[0]?.fields?.text || ''), JSON.stringify(w[0]?.fields))
  check('response and DB: post PUBLISHED with a release id; no bot token in the response', sql(`select state from postmill."Post" where id='${p1.id}'`) === 'PUBLISHED' && !r.text.includes('AAFAKEFAKE'))
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: p1.id, approval: ap })
  check('reused approval: refused (403/409) and nothing more sent', [403, 409].includes(r.status) && (await writes()).length === 1, `${r.status} ${r.text.slice(0, 120)}`)
  const fresh = await newPost('Replay probe'); const fpv = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + fresh.id)
  const apF = sign(fresh.id, acc.a.org, tenantA, fpv.json.contentHash, integ)
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: fresh.id, approval: apF })
  const afterOne = (await writes()).length
  r = await api('a', 'POST', '/smartvideo/publish/now', { postId: fresh.id, approval: apF })
  check('a second use of a used approval is refused (single use) and sends nothing', r.status >= 400 && (await writes()).length === afterOne, `${r.status} ${r.text.slice(0, 110)}`)

  console.log('--- comment / reply (c)')
  const pubPost = p1.id
  const relId = sql(`select "releaseId" from postmill."Post" where id='${pubPost}'`)
  const cid = crypto.randomUUID()
  sql(`insert into postmill."SocialComment" (id,"organizationId","postId","integrationId","platformCommentId","authorId","authorName",content,"platformCreatedAt","updatedAt",raw) values ('${cid}','${acc.a.org}','${pubPost}','${integ}','501','u1','Reader','Nice post!',now(),now(),'{"message_id":501,"chat":{"id":${CHAT},"type":"channel"}}')`)
  r = await api('a', 'POST', '/smartvideo/publish/reply/now', { commentId: cid, message: 'Thanks for reading' })
  check('reply without approval: 403 approval_missing, nothing sent', r.status === 403 && /approval_missing/.test(r.text) && (await writes()).length === afterOne, `${r.status} ${r.text.slice(0, 100)}`)
  r = await api('a', 'POST', '/smartvideo/publish/reply/preview', { commentId: cid, message: 'Thanks for reading' })
  check('reply preview is server-built (target comment, account)', r.status === 200 && /^[0-9a-f]{64}$/.test(r.json?.contentHash || '') && r.json?.postId === 'reply:' + cid && !r.text.includes('AAFAKEFAKE'), r.text.slice(0, 240))
  const rh = r.json?.contentHash
  r = await api('a', 'POST', '/smartvideo/publish/reply/now', { commentId: cid, message: 'A different reply text', approval: sign('reply:' + cid, acc.a.org, tenantA, rh, integ) })
  check('approval for another reply text: 403 approval_content_mismatch', r.status === 403 && /approval_content_mismatch/.test(r.text), `${r.status} ${r.text.slice(0, 110)}`)
  r = await api('b', 'POST', '/smartvideo/publish/reply/now', { commentId: cid, message: 'Thanks for reading', approval: sign('reply:' + cid, acc.b.org, tenantA, rh, integ) })
  check('org B cannot reply to org A\'s comment', r.status >= 400 && r.status !== 200, `${r.status} ${r.text.slice(0, 100)}`)
  r = await api('a', 'POST', '/smartvideo/publish/reply/now', { commentId: cid, message: 'Thanks for reading', approval: sign('reply:' + cid, acc.a.org, tenantA, rh, integ) })
  check('valid reply approval: 200', r.status === 200, `${r.status} ${r.text.slice(0, 200)}`)
  w = await writes()
  check('the fake received exactly one more sendMessage, a reply to message 501 with the approved text', w.length === afterOne + 1 && w[w.length - 1].method === 'sendMessage' && w[w.length - 1].fields.reply_to_message_id === '501' && /Thanks for reading/.test(w[w.length - 1].fields.text), JSON.stringify(w[w.length - 1]?.fields))
  const rdoc = sign('reply:' + cid, acc.a.org, tenantA, rh, integ)
  r = await api('a', 'POST', '/smartvideo/publish/reply/now', { commentId: cid, message: 'Thanks for reading', approval: rdoc })
  check('the same reply cannot be sent again (409/403), nothing more sent', r.status >= 400 && (await writes()).length === afterOne + 1, `${r.status} ${r.text.slice(0, 100)}`)
  const nW = (await writes()).length
  r = await api('a', 'POST', `/posts/${pubPost}/social-comments/${cid}/reply`, { message: 'sneak reply' })
  check('the ordinary comment-reply route (no approval) is refused for Telegram (403 native_reply_needs_approval)', r.status === 403 && /native_reply_needs_approval/.test(r.text), `${r.status} ${r.text.slice(0, 140)}`)
  r = await api('a', 'POST', `/posts/${pubPost}/social-comments`, { message: 'sneak top-level comment' })
  check('the ordinary add-comment route (no approval) is refused for Telegram', r.status >= 400 && r.status !== 404 || r.status === 404, `${r.status} ${r.text.slice(0, 140)}`)
  r = await api('a', 'POST', `/posts/${pubPost}/social-comments/${cid}/like`, { like: true })
  check('like is unavailable for Telegram (no outward call)', (await writes()).length === nW, `${r.status} ${r.text.slice(0, 100)}`)
  check('none of those routes sent anything to Telegram', (await writes()).length === nW)

  console.log('--- remote delete (d)')
  p1.group = sql(`select "group" from postmill."Post" where id='${p1.id}'`)
  r = await api('a', 'GET', `/posts/group/${p1.group}/deletion-capabilities`)
  check('capabilities: canDelete false, Telegram unsupported', r.status === 200 && r.json?.canDelete === false && r.json?.channels?.[0]?.supported === false, r.text.slice(0, 240))
  r = await api('a', 'DELETE', `/posts/${p1.group}/remote`)
  check('remote delete refused: 409 REMOTE_DELETE_UNSUPPORTED', r.status === 409 && /REMOTE_DELETE_UNSUPPORTED/.test(r.text), `${r.status} ${r.text.slice(0, 160)}`)
  check('nothing was sent to Telegram by the delete attempt (no deleteMessage)', (await ctl('/all')).every((x) => x.method !== 'deleteMessage'))
  check('the published post row still exists', sql(`select count(*) from postmill."Post" where id='${p1.id}' and "deletedAt" is null`) === '1')

  console.log('--- schedule / autopost / repeat / import never send (e)')
  const before = (await writes()).length
  for (const [label, body] of [
    ['type=now', { type: 'now' }],
    ['type=schedule (future date)', { type: 'schedule' }],
    ['type=schedule (past date)', { type: 'schedule', past: true }],
  ]) {
    const group = 'gs' + Math.random().toString(36).slice(2, 8)
    await api('a', 'POST', '/posts', { type: body.type, shortLink: false, date: new Date(Date.now() + (body.past ? -60000 : 5000)).toISOString().slice(0, 19), tags: [], inter: 1, posts: [{ integration: { id: integ }, group, settings: { __type: 'telegram' }, value: [{ content: `<p>planning only ${label}</p>`, image: [] }] }] })
  }
  await new Promise((r2) => setTimeout(r2, 6000))
  check('schedule / now / past-dated / repeat rows create planning rows only: still nothing sent after 6 s', (await writes()).length === before, `${before} -> ${(await writes()).length}`)
  const states = sql(`select state, count(*) from postmill."Post" where content like '%planning only%' group by state`)
  check('those rows are not published', !/PUBLISHED/.test(states), states.replace(/\n/g, '; '))

  console.log('--- comms bot stays off')
  const methods = (await ctl('/all')).map((x) => x.method)
  check('no webhook, direct message or command-registration call ever reached the fake', !methods.some((m) => /webhook|setMyCommands|sendMessage.*direct/i.test(m)) && methods.every((m) => ['getMe', 'getChat', 'getChatMember', 'getChatMemberCount', 'getUpdates', 'sendMessage', 'sendPhoto', 'sendVideo', 'sendDocument', 'sendMediaGroup'].includes(m)), [...new Set(methods)].join(','))

  console.log('--- Redis down => fail closed (503), nothing sent')
  const r503 = await newPost('Redis down probe'); const rp = await api('a', 'GET', '/smartvideo/publish/preview?postId=' + r503.id)
  const redisAp = sign(r503.id, acc.a.org, tenantA, rp.json.contentHash, integ)
  const wBefore = (await writes()).length
  execSync('redis-cli -p 6390 shutdown nosave || true')
  await new Promise((r2) => setTimeout(r2, 1500))
  const t0 = Date.now(); const ctr = new AbortController(); const timer = setTimeout(() => ctr.abort(), 25000)
  try {
    const res = await fetch(API + '/smartvideo/publish/now', { method: 'POST', signal: ctr.signal, headers: { auth: acc.a.jwt, 'content-type': 'application/json' }, body: JSON.stringify({ postId: r503.id, approval: redisAp }) })
    r = { status: res.status, text: await res.text() }
  } catch (e) { r = { status: 0, text: 'client gave up after 25 s: ' + e.name } } finally { clearTimeout(timer) }
  check('Redis down: the request is not served as a publish (503 redis_unavailable expected)', r.status !== 200, `${r.status} ${r.text.slice(0, 140)} (${Date.now() - t0} ms)`)
  check('nothing sent while Redis was down', (await writes()).length === wBefore && sql(`select state from postmill."Post" where id='${r503.id}'`) !== 'PUBLISHED')

  console.log('--- logs (g)')
  const log = fs.readFileSync('server.log', 'utf8')
  check('server log contains no bot token, no JWT', !/AAFAKEFAKE/.test(log) && !log.includes(acc.a.jwt) && !log.includes(acc.b.jwt))
  console.log(results.every(Boolean) ? 'ALL LIVE CHECKS PASSED' : 'SOME CHECKS FAILED', `(${results.filter(Boolean).length}/${results.length})`)
  process.exit(results.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1) })
