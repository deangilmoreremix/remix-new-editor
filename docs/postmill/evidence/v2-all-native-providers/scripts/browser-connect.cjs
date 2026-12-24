// REAL headless Chromium (system chrome, outbound blocked) vs the REAL built frontend (:4210) and backend (:3210). SIMULATED and labelled: the session
// (forged cookie, no Clerk) and every provider service (ONE local fake on 127.0.0.1:8820 reached through the rig-only preload). Nothing external.
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const { execSync } = require('child_process')
const acc = require('./accounts.json'); const PM = 'http://localhost:4210'; const FAKE = 'http://127.0.0.1:8820'
const sql = (q) => execSync(`runuser -u postgres -- psql -d pm_pm2_run -X -At -c ${JSON.stringify(q)}`).toString().trim()
const fk = async (p) => (await fetch(FAKE + p)).json()
const results = []; const check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + String(d).slice(0, 240) : ''}`) }
const tok = (id) => `FAKE_${id.toUpperCase()}_SECRET_0123456789abcdefghij`
const WANT = ['Akkoma', 'Bluesky', 'Dev.to', 'Discourse', 'Friendica', 'GoToSocial', 'Hashnode', 'Mastodon', 'Matrix', 'Medium', 'Misskey', 'Pixelfed', 'Sharkey', 'Telegram', 'WordPress']
const NEWTILES = { misskey: 'Misskey', sharkey: 'Sharkey', pixelfed: 'Pixelfed', wordpress: 'WordPress', matrix: 'Matrix', discourse: 'Discourse', devto: 'Dev.to', hashnode: 'Hashnode', medium: 'Medium' }
const FORMS = { // visible inputs in order, and the value typed
  misskey: ['https://mk.rig.test'], sharkey: ['https://sk.rig.test'],
  pixelfed: ['https://px.rig.test', tok('pixelfed')], wordpress: ['https://wp.rig.test', 'editor', 'abcd efgh ijkl mnop qrst uvwx'],
  matrix: ['https://mx.rig.test', tok('matrix'), '!room:mx.rig.test'], discourse: ['https://forum.rig.test', tok('discourse'), 'smartsocial', '7'],
  devto: [tok('devto')], hashnode: [tok('hashnode')], medium: [tok('medium')],
}
const SH = 'shots/'
let bad = 0
const newCtx = async (b, who, loc) => {
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })
  const external = []
  await ctx.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/]).*/, (r) => { external.push(r.request().url()); return r.abort('blockedbyclient') })
  await ctx.addCookies([...(loc ? [{ name: 'i18next', value: loc, url: PM }] : []), ...['auth', 'csrf_token'].map((n) => ({ name: n, value: n === 'auth' ? acc[who].jwt : 'csrf-throwaway-token', url: PM }))])
  await ctx.addInitScript((uid) => { try { localStorage.setItem('guided_tours_v1:' + uid, JSON.stringify({ disabled: true, seen: [] })) } catch {} }, acc[who].user)
  ctx.external = external
  return ctx
}
const openAdd = async (pop) => { await pop.goto(PM + '/posts'); await pop.waitForTimeout(5500); await pop.mouse.click(724, 545).catch(() => {}); }
const tilesOf = (pop) => pop.locator('button[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
;(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--no-proxy-server'] })

  console.log('=== English: Add Channel and every connect form')
  const ctx = await newCtx(b, 'a')
  const pop = await ctx.newPage()
  const seenReq = []; pop.on('request', (r) => { seenReq.push(r.url()) })
  await pop.goto(PM + '/posts'); await pop.waitForTimeout(6000)
  const open = async () => { await pop.mouse.click(1190, 51); await pop.waitForTimeout(700); await pop.getByText('Connect a channel').first().click(); await pop.waitForTimeout(2200) }
  await open()
  const tiles = (await tilesOf(pop)).filter((t) => WANT.includes(t)).sort()
  const dlg = await pop.locator('body').innerText()
  check('Add Channel lists exactly the 15 tile providers (+ the LINE Settings hint), nothing else', JSON.stringify(tiles) === JSON.stringify([...WANT].sort()) && /Configure LINE in Settings/.test(dlg) && !/PeerTube|Lemmy|Nostr|Skool|Listmonk|Odysee|Moltbook|Discord|Reddit|Slack|YouTube|TikTok|Instagram|Facebook|LinkedIn|Pinterest|Threads/.test(dlg.split('Configure LINE')[0]), JSON.stringify(tiles))
  await pop.screenshot({ path: SH + 'A01-add-channel-en.png' })
  for (const [id, label] of Object.entries(NEWTILES)) {
    if (!(await pop.locator(`button[aria-label="${label}"]`).count())) await open()
    await pop.locator(`button[aria-label="${label}"]`).click(); await pop.waitForTimeout(1800)
    const n = await pop.locator('input:visible').count()
    check(`${label}: the upstream connect form renders with ${FORMS[id].length} field(s)`, n === FORMS[id].length, `${n} inputs`)
    await pop.screenshot({ path: SH + `A02-form-${id}.png` })
    await pop.keyboard.press('Escape'); await pop.waitForTimeout(600)
    if (await pop.locator('input:visible').count()) { await pop.reload(); await pop.waitForTimeout(5000); await open() }
  }

  console.log('=== English: connect flow per auth family')
  const rowCount = (id) => sql(`select count(*) from postmill."Integration" where "organizationId"='${acc.a.org}' and "providerIdentifier"='${id}' and "deletedAt" is null`)
  const connectFields = async (id) => {
    await pop.goto(PM + '/posts'); await pop.waitForTimeout(5000); await open()
    await pop.locator(`button[aria-label="${NEWTILES[id]}"]`).click(); await pop.waitForTimeout(1800)
    const inputs = pop.locator('input:visible')
    for (let i = 0; i < FORMS[id].length; i++) { await inputs.nth(i).fill(FORMS[id][i]) }
    await pop.screenshot({ path: SH + `B01-filled-${id}.png` })
    await pop.getByRole('button', { name: 'Connect', exact: true }).click(); await pop.waitForTimeout(6000)
    await pop.screenshot({ path: SH + `B02-after-connect-${id}.png` })
  }
  // MiAuth: the browser is sent to the instance permission page; we answer the callback the instance would send
  for (const id of ['misskey', 'sharkey']) {
    await pop.goto(PM + '/posts'); await pop.waitForTimeout(5000); await open()
    await pop.locator(`button[aria-label="${NEWTILES[id]}"]`).click(); await pop.waitForTimeout(1800)
    await pop.locator('input:visible').first().fill(FORMS[id][0])
    seenReq.length = 0
    await pop.getByRole('button', { name: 'Connect', exact: true }).click(); await pop.waitForTimeout(4000)
    const mi = [...ctx.external, ...seenReq].find((u) => /\/miauth\//.test(u))
    const session = mi && new URL(mi).pathname.split('/').pop()
    check(`${NEWTILES[id]}: Connect sends the browser to the instance's MiAuth permission page (no app registered)`, !!mi && mi.startsWith(FAKE + '/miauth/') && /permission=/.test(mi) && /name=SmartSocial/.test(mi), (mi || '').slice(0, 160))
    check(`${NEWTILES[id]}: the permission list asks for write notes/drive only (no account or admin rights)`, !!mi && /permission=[a-z:,-]*write:notes/.test(mi) && !/admin|write:account|write:blocks|write:following/.test(mi), (mi || '').split('permission=')[1])
    await pop.screenshot({ path: SH + `B01-miauth-redirect-${id}.png` })
    await pop.goto(`${PM}/integrations/social/${id}?session=${session}`); await pop.waitForTimeout(7000)
    await pop.screenshot({ path: SH + `B02-after-callback-${id}.png` })
    check(`${NEWTILES[id]}: the callback completes the existing flow, one channel row`, rowCount(id) === '1', pop.url())
  }
  for (const id of ['pixelfed', 'wordpress', 'matrix', 'discourse', 'devto', 'hashnode', 'medium']) {
    await connectFields(id)
    check(`${NEWTILES[id]}: the form submits and the existing flow connects one channel row`, rowCount(id) === '1', pop.url())
    const body = await pop.locator('body').innerText()
    const secrets = FORMS[id].filter((v, i) => /FAKE_|abcd efgh/.test(v))
    check(`${NEWTILES[id]}: the credential is not shown on the page or any visited URL`, secrets.every((s) => !body.includes(s) && !seenReq.some((u) => u.includes(encodeURIComponent(s)) || u.includes(s))))
  }
  console.log('=== LINE: Settings -> Channels, own channel token')
  await open()
  await pop.getByRole('button', { name: 'Open channel settings' }).click(); await pop.waitForTimeout(4000)
  await pop.screenshot({ path: SH + 'C01-settings-channels.png' })
  console.log('settings url', pop.url())
  const st = await pop.locator('body').innerText()
  console.log('settings text:', st.replace(/\n/g, ' | ').slice(0, 500))
  fs = require('fs'); fs.writeFileSync('browser-connect.results', JSON.stringify(results))
  console.log(results.every(Boolean) ? 'ALL OK' : 'SOME FAILED', `(${results.filter(Boolean).length}/${results.length})`)
  await b.close(); process.exit(0)
})().catch((e) => { console.error('ERR', e); process.exit(2) })
