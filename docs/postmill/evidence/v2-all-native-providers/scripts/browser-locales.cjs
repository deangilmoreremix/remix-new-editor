// REAL Chromium vs the built frontend/backend: Add Channel and one connect form per auth family in four locales (en, ar RTL, de, ja). Nothing is sent.
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const acc = require('./accounts.json'); const PM = 'http://localhost:4210'
const WANT = ['Akkoma', 'Bluesky', 'Dev.to', 'Discourse', 'Friendica', 'GoToSocial', 'Hashnode', 'Mastodon', 'Matrix', 'Medium', 'Misskey', 'Pixelfed', 'Sharkey', 'Telegram', 'WordPress']
const FORM = { Misskey: 1, Pixelfed: 2, WordPress: 3, Matrix: 3, Discourse: 4, 'Dev.to': 1, Hashnode: 1, Medium: 1, Sharkey: 1 }
let bad = 0
;(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--no-proxy-server'] })
  for (const loc of ['en', 'ar', 'de', 'ja']) {
    await fetch('http://localhost:3210/user/preferred-language', { method: 'POST', headers: { auth: acc.b.jwt, 'content-type': 'application/json' }, body: JSON.stringify({ preferredLanguage: loc }) })
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })
    await ctx.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/]).*/, (r) => r.abort('blockedbyclient'))
    await ctx.addCookies([{ name: 'i18next', value: loc, url: PM }, ...['auth', 'csrf_token'].map((n) => ({ name: n, value: n === 'auth' ? acc.b.jwt : 'csrf-throwaway-token', url: PM }))])
    await ctx.addInitScript((uid) => { try { localStorage.setItem('guided_tours_v1:' + uid, JSON.stringify({ disabled: true, seen: [] })) } catch {} }, acc.b.user)
    const pop = await ctx.newPage()
    const sent = []; pop.on('request', (r) => { const u = new URL(r.url()); if (u.port === '3210' && r.method() !== 'GET') sent.push(r.method() + ' ' + u.pathname) })
    await pop.goto(PM + '/posts'); await pop.waitForTimeout(6000)
    await pop.mouse.click(loc === 'ar' ? 636 : 724, 545); await pop.waitForTimeout(2500)
    await pop.screenshot({ path: `shots/L-${loc}-1-add-channel.png` })
    const tiles = await pop.locator('button[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    const offered = tiles.filter((t) => WANT.includes(t)).sort()
    const extra = tiles.filter((t) => /^(PeerTube|Lemmy|Nostr|Skool|Discord|Reddit|Slack|Listmonk|Odysee|Moltbook|YouTube|TikTok|Instagram|Facebook|LinkedIn|X)$/i.test(t || ''))
    const dir = await pop.evaluate(() => document.documentElement.dir || getComputedStyle(document.body).direction)
    let ok = JSON.stringify(offered) === JSON.stringify([...WANT].sort()) && extra.length === 0 && (loc !== 'ar' || dir === 'rtl')
    console.log(`${ok ? 'PASS' : 'FAIL'} ${loc} dir=${dir} tiles=${offered.length}/15 extra=${JSON.stringify(extra)}`)
    if (!ok) bad++
    for (const name of Object.keys(FORM)) {
      if (!(await pop.locator(`button[aria-label="${name}"]`).count())) { await pop.reload(); await pop.waitForTimeout(5500); await pop.mouse.click(loc === 'ar' ? 636 : 724, 545); await pop.waitForTimeout(2200) }
      await pop.locator(`button[aria-label="${name}"]`).click(); await pop.waitForTimeout(1500)
      const n = await pop.locator('input:visible').count()
      if (['Misskey', 'Pixelfed', 'WordPress', 'Dev.to'].includes(name)) await pop.screenshot({ path: `shots/L-${loc}-2-${name.replace(/\W/g, '')}.png` })
      const okf = n === FORM[name]
      if (!okf) bad++
      console.log(`${okf ? 'PASS' : 'FAIL'} ${loc} ${name}: form fields ${n}/${FORM[name]}`)
      await pop.keyboard.press('Escape'); await pop.waitForTimeout(500)
    }
    console.log(`${sent.length === 0 ? 'PASS' : 'FAIL'} ${loc}: no write request was sent while browsing the dialogs (${sent.join(',') || 'none'})`)
    if (sent.length) bad++
    await ctx.close()
  }
  await b.close(); console.log(bad ? 'SOME FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('ERR', e); process.exit(2) })
