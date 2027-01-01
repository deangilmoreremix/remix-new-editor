// REAL Chromium (system chrome, DSF 1): the Add Channel dialog and the Telegram connect dialog in three locales, including Arabic (RTL).
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const acc = require('./accounts.json'); const PM = 'http://localhost:4400'
const TOK_B = '987654321:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE11'
;(async () => {
  const api = async (m, p, body) => { const r = await fetch('http://localhost:3400' + p, { method: m, headers: { auth: acc.b.jwt, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})) }
  const cfg0 = await api('POST', '/channels/config', { identifier: 'telegram', name: 'rig bot B', enabled: true, clientId: TOK_B })
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--no-proxy-server'] })
  for (const loc of ['en', 'de', 'ar', 'ja']) {
    await fetch('http://localhost:3400/user/preferred-language', { method: 'POST', headers: { auth: acc.b.jwt, 'content-type': 'application/json' }, body: JSON.stringify({ preferredLanguage: loc }) }).then(async (r) => console.log('pref', loc, r.status))
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })
    await ctx.route(/^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/]).*/, (r) => r.abort('blockedbyclient'))
    await ctx.addCookies([{ name: 'i18next', value: loc, url: PM }, ...['auth', 'csrf_token'].map((n) => ({ name: n, value: n === 'auth' ? acc.b.jwt : 'csrf-throwaway-token', url: PM }))])
    await ctx.addInitScript((uid) => { try { localStorage.setItem('guided_tours_v1:' + uid, JSON.stringify({ disabled: true, seen: [] })) } catch {} }, acc.b.user)
    const pop = await ctx.newPage()
    await pop.goto(PM + '/posts'); await pop.waitForTimeout(5500)
    await pop.mouse.click(loc === 'ar' ? 636 : 724, 545); await pop.waitForTimeout(2500)
    await pop.screenshot({ path: `shots/L-${loc}-1-add-channel.png` })
    const t1 = (await pop.locator('body').innerText()).split('\n').slice(0, 6).join(' | ')
    await pop.screenshot({ path: `shots/dbg-${loc}.png` }); await pop.locator('button[aria-label="Telegram"]').click(); await pop.waitForTimeout(5500)
    await pop.screenshot({ path: `shots/L-${loc}-2-telegram-connect.png` })
    const t2 = (await pop.locator('body').innerText()).split('\n').slice(0, 10).join(' | ')
    const dir = await pop.evaluate(() => document.documentElement.dir || getComputedStyle(document.body).direction)
    console.log(loc, 'dir=' + dir, '\n  add channel:', t1, '\n  connect dialog:', t2)
    await ctx.close()
  }
  await b.close()
})().catch((e) => { console.error('ERR', e); process.exit(2) })
