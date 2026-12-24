// REAL Chromium (system chrome, DSF 1, outbound blocked) vs the built patched frontend/backend: Add Channel and the Mastodon instance dialog in four locales
// (en, de, ar RTL, ja). Checks that only the six enabled providers are offered and that the existing instance form renders in each language. Nothing is sent.
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const acc = require('./accounts.json'); const PM = 'http://localhost:4400'
const WANT = ['Akkoma', 'Bluesky', 'Friendica', 'GoToSocial', 'Mastodon', 'Telegram']
let bad = 0
;(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--no-proxy-server'] })
  for (const loc of ['en', 'de', 'ar', 'ja']) {
    await fetch('http://localhost:3400/user/preferred-language', { method: 'POST', headers: { auth: acc.b.jwt, 'content-type': 'application/json' }, body: JSON.stringify({ preferredLanguage: loc }) })
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })
    await ctx.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/]).*/, (r) => r.abort('blockedbyclient'))
    await ctx.addCookies([{ name: 'i18next', value: loc, url: PM }, ...['auth', 'csrf_token'].map((n) => ({ name: n, value: n === 'auth' ? acc.b.jwt : 'csrf-throwaway-token', url: PM }))])
    await ctx.addInitScript((uid) => { try { localStorage.setItem('guided_tours_v1:' + uid, JSON.stringify({ disabled: true, seen: [] })) } catch {} }, acc.b.user)
    const pop = await ctx.newPage()
    await pop.goto(PM + '/posts'); await pop.waitForTimeout(5500)
    await pop.mouse.click(loc === 'ar' ? 636 : 724, 545); await pop.waitForTimeout(2500)
    await pop.screenshot({ path: `shots/L-${loc}-1-add-channel.png` })
    const tiles = await pop.locator('button[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
    const offered = tiles.filter((t) => WANT.includes(t)).sort()
    const extra = tiles.filter((t) => /^(PeerTube|Lemmy|Misskey|Sharkey|Pixelfed|WordPress|Matrix|Discourse|Nostr|Skool|Discord|Reddit|Slack|Medium|Hashnode|Dev\.to|DEV|Listmonk|Odysee|Moltbook|LINE)$/i.test(t || ''))
    const okTiles = JSON.stringify(offered) === JSON.stringify(WANT) && extra.length === 0
    await pop.locator('button[aria-label="Mastodon"]').click(); await pop.waitForTimeout(3000)
    await pop.screenshot({ path: `shots/L-${loc}-2-mastodon-instance-form.png` })
    const inputs = await pop.locator('input:visible').count()
    const dir = await pop.evaluate(() => document.documentElement.dir || getComputedStyle(document.body).direction)
    const ok = okTiles && inputs >= 1 && (loc !== 'ar' || dir === 'rtl')
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'} ${loc} dir=${dir} tiles=${JSON.stringify(offered)} extra=${JSON.stringify(extra)} instance-form-inputs=${inputs}`)
    await ctx.close()
  }
  await b.close(); console.log(bad ? 'SOME FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('ERR', e); process.exit(2) })
