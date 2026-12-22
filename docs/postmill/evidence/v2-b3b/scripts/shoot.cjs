// RIG ONLY: screenshots of the patched+branded v2.0.0 frontend against the local throwaway backend. Session cookie = JWT signed with the local throwaway secret.
const fs = require('fs'), path = require('path')
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright')
const S = '/tmp/claude-0/s/590833020237/scratchpad/v2b3b'
const OUT = process.env.OUT || S + '/shots'
const acc = JSON.parse(fs.readFileSync(S + '/rt/accounts.json', 'utf8'))
const BASE = 'http://127.0.0.1:4261'
const notes = {}
async function ctxFor(browser, jwt, mode = 'dark', brand) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' })
  const jar = [{ name: 'mode', value: mode, url: BASE }]
  if (jwt) jar.push({ name: 'auth', value: jwt, url: BASE })
  if (brand) jar.push({ name: 'ss_brand', value: brand, url: BASE })
  await ctx.addCookies(jar)
  return ctx
}
const NOANIM = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'
async function shot(page, name, extra = {}) {
  await page.addStyleTag({ content: NOANIM }).catch(() => {})
  await page.waitForTimeout(extra.wait ?? 1500)
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: !!extra.full })
  const text = await page.evaluate(() => document.body.innerText)
  notes[name] = { url: page.url().replace(BASE, ''), title: await page.title(), postmill: text.split('\n').filter((l) => /postmill/i.test(l)).slice(0, 12), text: text.split('\n').filter(Boolean).slice(0, 60) }
}
;(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server'] })
  // 1. login (SSO off, logged out)
  let ctx = await ctxFor(browser, null)
  let page = await ctx.newPage()
  await page.goto(BASE + '/auth/login', { waitUntil: 'networkidle' }); await shot(page, '01-login')
  await page.goto(BASE + '/auth', { waitUntil: 'networkidle' }); await shot(page, '01b-register')
  await ctx.close()
  // 2. setup wizard (organization without setupCompletedAt)
  ctx = await ctxFor(browser, acc.fresh.jwt); page = await ctx.newPage()
  await page.goto(BASE + '/setup', { waitUntil: 'networkidle' }); await shot(page, '02-setup-wizard', { wait: 2500 })
  await ctx.close()
  // 3. dashboard, calendar, composer, settings, agent (completed organization)
  ctx = await ctxFor(browser, acc.done.jwt); page = await ctx.newPage()
  await page.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await shot(page, '03-dashboard', { wait: 2500 })
  await page.goto(BASE + '/posts', { waitUntil: 'networkidle' }); await shot(page, '04-calendar', { wait: 2500 })
  await page.goto(BASE + '/settings', { waitUntil: 'networkidle' }); await shot(page, '06-settings', { wait: 2000 })
  await page.goto(BASE + '/settings/autopost', { waitUntil: 'networkidle' }); await shot(page, '06b-settings-autopost', { wait: 2000 })
  await page.goto(BASE + '/agents/new', { waitUntil: 'networkidle' }); await shot(page, '07-agent-panel', { wait: 2500 })
  await page.goto(BASE + '/posts/post', { waitUntil: 'networkidle' }); await shot(page, '05-composer-empty', { wait: 3000 })
  fs.writeFileSync(S + '/shots/notes.json', JSON.stringify(notes, null, 1))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
