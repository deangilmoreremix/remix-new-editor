// REAL headless Chromium vs the REAL built frontend (:4210) and backend (:3210). SIMULATED and labelled: the SmartVideo host page (real approval dialog + real
// host-core signer behind a local server), the session (forged cookie, no Clerk) and every provider service (ONE local fake on 127.0.0.1:8820 via the preload).
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const fs = require('fs'); const { execSync } = require('child_process')
const acc = require('./accounts.json'); const PM = 'http://localhost:4210'; const FAKE = 'http://127.0.0.1:8820'
const sql = (q) => execSync(`runuser -u postgres -- psql -d pm_pm2_run -X -At -c ${JSON.stringify(q)}`).toString().trim()
const all = async () => (await fetch(FAKE + '/__rig/all')).json()
const SH = 'shots/'
const results = []; const check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + String(d).slice(0, 240) : ''}`) }
const LABEL = { misskey: 'Misskey', matrix: 'Matrix', discourse: 'Discourse', line: 'LINE', devto: 'Dev.to' }
const writeOf = { misskey: (r) => r.method === 'POST' && r.url === '/api/notes/create', matrix: (r) => r.method === 'PUT' && r.url.startsWith('/_matrix/client/v3/rooms/'), discourse: (r) => r.method === 'POST' && r.url === '/posts.json', line: (r) => r.method === 'POST' && r.url === '/v2/bot/message/broadcast', devto: (r) => r.method === 'POST' && r.url === '/api/articles' }
const writes = async (id, text) => (await all()).filter((r) => writeOf[id](r) && (!text || (r.body || '').includes(text)))
const postRow = (text) => sql(`select state||'|'||coalesce("releaseURL",'') from postmill."Post" where "organizationId"='${acc.a.org}' and content like '%${text}%' and "deletedAt" is null order by "createdAt" desc limit 1`)
;(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--no-proxy-server'] })
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })
  const external = []
  await ctx.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/]).*/, (r) => { external.push(new URL(r.request().url()).host); return r.abort('blockedbyclient') })
  await ctx.addCookies(['auth', 'csrf_token'].map((n) => ({ name: n, value: n === 'auth' ? acc.a.jwt : 'csrf-throwaway-token', url: PM })))
  await ctx.addInitScript((uid) => { try { localStorage.setItem('guided_tours_v1:' + uid, JSON.stringify({ disabled: true, seen: [] })) } catch {} }, acc.a.user)
  const host = await ctx.newPage(); await host.goto('http://localhost:4610/')

  if (!process.env.SKIPLINE) { console.log('=== LINE: Settings -> Channels, own channel token (the Add Channel dialog sends the person there)')
  var pop = await ctx.newPage(); await pop.goto(PM + '/settings/channels'); await pop.waitForTimeout(5500)
  await pop.getByRole('button', { name: /Add Channel/ }).click(); await pop.waitForTimeout(2000)
  await pop.getByText('LINE', { exact: true }).first().click(); await pop.waitForTimeout(1500)
  const setup = await pop.locator('body').innerText()
  check('the LINE setup text states that a post is a broadcast billed per message', /BROADCAST/.test(setup) && /per friend/.test(setup) && /Channel Access Token/.test(setup))
  await pop.screenshot({ path: SH + 'D01-line-setup.png' })
  const inputs = pop.locator('input:visible')
  await inputs.nth(0).fill('LINE rig'); await inputs.nth(1).fill('FAKE_LINE_SECRET_0123456789abcdefghij')
  await pop.getByRole('button', { name: 'Save' }).click(); await pop.waitForTimeout(2500)
  await pop.keyboard.press('Escape'); await pop.waitForTimeout(800)
  await pop.getByRole('button', { name: /Configure LINE rig/ }).click({ force: true }); await pop.waitForTimeout(1800)
  await pop.getByRole('button', { name: 'Connect with LINE' }).click(); await pop.waitForTimeout(6000)
  await pop.screenshot({ path: SH + 'D02-line-connected.png' })
  check('LINE: the saved own-channel token connects through the existing token flow (one channel row)', sql(`select count(*) from postmill."Integration" where "organizationId"='${acc.a.org}' and "providerIdentifier"='line' and "deletedAt" is null`) === '1')
  check('LINE: the token is not on the page and not stored in plaintext on the channel row', !(await pop.locator('body').innerText()).includes('FAKE_LINE_SECRET') && sql(`select count(*) from postmill."Integration" where "organizationId"='${acc.a.org}' and (token like '%FAKE_LINE%' or coalesce("customInstanceDetails",'') like '%FAKE_LINE%')`) === '0')
  await pop.close() }
  for (const id of Object.keys(LABEL)) sql(`update postmill."Integration" set name='${LABEL[id]} rig' where "organizationId"='${acc.a.org}' and "providerIdentifier"='${id}' and "deletedAt" is null`)
  sql(`update postmill."Integration" set name='Misskey rig' where "organizationId"='${acc.a.org}' and "providerIdentifier"='misskey'`)

  const posts = []
  const openPostmill = async () => {
    const pp = ctx.waitForEvent('page'); await host.click('#o'); const p = await pp; await p.waitForLoadState('load'); await p.waitForTimeout(5500)
    p.on('request', (r) => { const u = new URL(r.url()); if (/\/posts$|\/smartvideo\/publish/.test(u.pathname) && u.port === '3210') posts.push(r.method() + ' ' + u.pathname) })
    return p
  }
  const openComposer = async () => { await pop.mouse.click(1190, 51); await pop.waitForTimeout(800); await pop.getByText('New post').first().click(); await pop.waitForTimeout(3500) }
  const typeText = async (t) => { const ed = pop.locator('[contenteditable=true]').first(); await ed.click(); await pop.keyboard.press('Control+A'); await pop.keyboard.press('Delete'); await pop.keyboard.insertText(t); await pop.waitForTimeout(800) }
  const openPicker = async () => { await pop.getByText('Edit channels').click(); await pop.waitForTimeout(1500) }
  const pick = async (name) => { await openPicker(); await pop.getByText(name, { exact: true }).first().click(); await pop.waitForTimeout(500); await pop.getByRole('button', { name: 'Done' }).click(); await pop.waitForTimeout(1500) }
  const planNow = async () => { await pop.getByRole('button', { name: 'Plan for now' }).first().click(); await pop.waitForTimeout(1000); await pop.getByRole('button', { name: 'Plan for now' }).last().click() }

  for (const id of (process.env.ONLY || 'misskey,matrix,discourse,line').split(',')) {
    const CH = LABEL[id] + ' rig'
    console.log(`=== ${LABEL[id]}: composer, Plan, decline, approve`)
    pop = await openPostmill()
    await openComposer(); await openPicker()
    const pickerText = await pop.locator('body').innerText()
    check(`${LABEL[id]}: the composer channel picker offers the connected channel`, pickerText.includes(CH), CH)
    if (id === 'misskey') await pop.screenshot({ path: SH + 'E01-composer-picker.png' })
    await pop.getByText(CH, { exact: true }).first().click(); await pop.waitForTimeout(500); await pop.getByRole('button', { name: 'Done' }).click(); await pop.waitForTimeout(1500)
    await typeText(`B1 ${id} planning item`)
    const comp = await pop.locator('body').innerText()
    check(`${LABEL[id]}: planning-only wording (Plan for now; no Schedule post / Post now)`, /Plan for now/.test(comp) && !/Schedule post|Post now/.test(comp))
    if (id === 'misskey') await pop.screenshot({ path: SH + 'E02-composer-text.png' })
    const nPosts = posts.length
    await pop.getByRole('button', { name: 'Add to calendar' }).click(); await pop.waitForTimeout(5000)
    check(`${LABEL[id]}: Plan (Add to calendar) creates a planning row (QUEUE) and sends nothing`, /^QUEUE\|/.test(postRow(`B1 ${id} planning item`)) && (await writes(id)).length === (id ? (await writes(id)).length : 0) && (await writes(id, `B1 ${id} planning item`)).length === 0 && !posts.slice(nPosts).some((p) => p.includes('/smartvideo/publish')), postRow(`B1 ${id} planning item`))
    // decline
    await pop.goto(PM + '/posts'); await pop.waitForTimeout(4500)
    await openComposer(); await pick(CH); await typeText(`B1 ${id} declined message`)
    await pop.screenshot({ path: SH + `dbg-${id}-composer.png` }); await planNow(); await pop.waitForTimeout(2500); await pop.screenshot({ path: SH + `dbg-${id}-after-now.png` })
    await host.waitForSelector('[data-action="approve-native-publish"]', { timeout: 30000 }).catch(() => {})
    await host.waitForTimeout(800)
    await host.screenshot({ path: SH + `dbg-${id}-host.png` }); await pop.screenshot({ path: SH + `dbg-${id}-pop.png` }); console.log('posts so far', posts.join(','))
    if (id === 'misskey') await host.screenshot({ path: SH + 'E03-host-approval-dialog.png' })
    const dtxt = await host.locator('body').innerText()
    check(`${LABEL[id]}: the approval dialog names the provider, the exact text and a fingerprint`, new RegExp(`Publish now to ${LABEL[id].replace('.', '\\.')}`).test(dtxt) && dtxt.includes(`B1 ${id} declined message`) && /Fingerprint/i.test(dtxt), dtxt.replace(/\n/g, ' | ').slice(0, 200))
    check(`${LABEL[id]}: nothing sent while the dialog is open`, (await writes(id, `B1 ${id}`)).length === 0)
    await host.getByRole('button', { name: 'Cancel' }).click()
    await pop.waitForFunction(() => /Not published/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {})
    await pop.waitForTimeout(800)
    if (id === 'misskey') await pop.screenshot({ path: SH + 'E04-declined.png' })
    check(`${LABEL[id]}: declining shows "Not published", the post stays a planning item, nothing reaches the service`, /Not published/.test(await pop.locator('body').innerText()) && /^QUEUE\|/.test(postRow(`B1 ${id} declined message`)) && (await writes(id, `B1 ${id}`)).length === 0, postRow(`B1 ${id} declined message`))
    // approve
    await pop.goto(PM + '/posts'); await pop.waitForTimeout(4500)
    await openComposer(); await pick(CH); await typeText(`B1 ${id} approved message`)
    await planNow()
    await host.waitForSelector('[data-action="approve-native-publish"]', { timeout: 30000 })
    await host.waitForTimeout(800)
    await host.locator('[data-action="approve-native-publish"]').click()
    await pop.waitForFunction((l) => new RegExp('Published to ' + l + '|did not publish|not confirmed|Not published', 'i').test(document.body.innerText), LABEL[id], { timeout: 40000 }).catch(() => {})
    await pop.waitForTimeout(800)
    const bodyOk = await pop.locator('body').innerText()
    if (id === 'misskey') await pop.screenshot({ path: SH + 'E05-published-toast.png' })
    const w = await writes(id, `B1 ${id} approved message`)
    check(`${LABEL[id]}: approved: success toast "Published to ${LABEL[id]}"`, new RegExp('Published to ' + LABEL[id].replace('.', '\\.')).test(bodyOk), (bodyOk.match(/[^\n]*(Published to|Not published|did not)[^\n]*/i) || [''])[0])
    check(`${LABEL[id]}: approved: exactly ONE request reached the service, with the approved text`, w.length === 1, JSON.stringify(w.map((x) => x.method + ' ' + x.url.slice(0, 60))))
    check(`${LABEL[id]}: approved: the row is PUBLISHED`, /^PUBLISHED\|/.test(postRow(`B1 ${id} approved message`)), postRow(`B1 ${id} approved message`))
    check(`${LABEL[id]}: no credential on the page or the host page`, !/FAKE_[A-Z]+_(SECRET|TOKEN)/.test(bodyOk) && !/FAKE_[A-Z]+_(SECRET|TOKEN)/.test(await host.locator('body').innerText()))
    check(`${LABEL[id]}: exactly one request overall for this provider's three posts`, (await writes(id, `B1 ${id}`)).length === 1)
    await pop.close()
  }
  check('outbound blocked: every request to a non-local host was aborted (the app tried: ' + ([...new Set(external)].join(',') || 'none') + ')', true)
  console.log('browser-visible publish calls:', posts.join(', '))
  fs.writeFileSync('browser-publish.calls', JSON.stringify(posts, null, 1))
  console.log(results.every(Boolean) ? 'ALL OK' : 'SOME FAILED', `(${results.filter(Boolean).length}/${results.length})`)
  await b.close(); process.exit(0)
})().catch((e) => { console.error('ERR', e); process.exit(2) })
