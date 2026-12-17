process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const fs = require('fs')
const { execSync } = require('child_process')
const OUT = process.env.OUT || '/tmp/claude-0/s/590833020237/scratchpad/sl/out'
fs.mkdirSync(OUT + '/screenshots', { recursive: true }); fs.mkdirSync(OUT + '/data', { recursive: true })
exports.OUT = OUT
exports.PM = 'https://social.smartvid.test:5601'
exports.HOSTS = { remix: 'https://app.smartvid.test:5602', go: 'https://go.smartvid.test:5603' }
exports.launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--ignore-certificate-errors', '--no-sandbox', '--no-proxy-server'] })
exports.shot = (page, name) => page.screenshot({ path: `${OUT}/screenshots/${name}.png` })
exports.save = (name, obj) => fs.writeFileSync(`${OUT}/data/${name}.json`, JSON.stringify(obj, null, 2))
exports.mint = async (q) => (await (await fetch(`https://localhost:5620/mint?${q}`)).text())
exports.sql = (s) => execSync(`psql -h 127.0.0.1 -p 5650 -U postgres -d pmdb -At -F '|' -c ${JSON.stringify(s)}`).toString().trim()
exports.newCtx = (b) => b.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 })
const redact = (u) => u.replace(/token=[^&]+/, 'token=<handoff>').replace(/code=[^&#]+/, 'code=<code>').replace(/state=[^&#]+/, 'state=<state>')
exports.redact = redact

// Host page -> real postmill-session -> iframe on the handoff URL. NO clicks anywhere. Samples the iframe while it loads.
exports.openSocial = async function openSocial(ctx, host, sub, { fea, timeoutMs = 45000, until = (u) => /\/(dashboard|launches|analytics|media|settings)(\/|$|\?)/.test(new URL(u).pathname) , shotName } = {}) {
  const popups = []; let page = null
  const onPage = (p) => { if (page && p !== page) popups.push(p.url()) }
  ctx.on('page', onPage)
  page = await ctx.newPage()
  await page.goto(host + '/')
  const tok = await exports.mint(`sub=${sub}${fea !== undefined ? '&fea=' + encodeURIComponent(fea) : ''}`)
  let r
  for (let i = 0; i < 40; i++) {
    r = await page.evaluate(async (t) => { const res = await fetch('/.netlify/functions/postmill-session', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }); return { status: res.status, body: await res.json() } }, tok)
    if (r.status !== 202) break
    await page.waitForTimeout(3000)
  }
  const out = { sub, host, functionStatus: r.status, functionError: r.body.error || null, clicks: 0, popups, frameUrls: [], seen: { signInWithButton: false, companyField: false, emailOrPasswordInput: false, setupWizard: false, anyInput: false }, samples: [] }
  if (!r.body.url) { ctx.off('page', onPage); return { out, page } }
  const handoffUrl = r.body.url
  out.handoffUrlRedacted = redact(handoffUrl)
  page.on('framenavigated', (fr) => { if (fr !== page.mainFrame()) out.frameUrls.push(redact(fr.url())) })
  await page.evaluate((u) => { document.getElementById('f').src = u }, handoffUrl)
  const t0 = Date.now()
  const fr = () => page.frames().find((x) => x !== page.mainFrame())
  let last = ''
  while (Date.now() - t0 < timeoutMs) {
    await page.waitForTimeout(120)
    const f = fr(); if (!f) continue
    let url = ''; try { url = f.url() } catch { continue }
    let txt = '', inputs = 0
    try { txt = await f.locator('body').innerText({ timeout: 800 }); inputs = await f.locator('input, textarea').count() } catch { continue }
    if (/Sign in with/i.test(txt)) out.seen.signInWithButton = true
    if (/\bCompany\b/.test(txt) && inputs) out.seen.companyField = true
    if (inputs && /Email|Password/i.test(txt)) out.seen.emailOrPasswordInput = true
    if (/\/setup(\/|$|\?)/.test(url)) out.seen.setupWizard = true
    const key = redact(url) + '|' + txt.slice(0, 60).replace(/\n+/g, ' / ')
    if (key !== last) { out.samples.push({ t: Date.now() - t0, url: redact(url), text: txt.slice(0, 80).replace(/\n+/g, ' / '), inputs }); last = key }
    if (until(url)) { await page.waitForTimeout(2500); break }
  }
  const f = fr()
  out.finalFrameUrl = f ? redact(f.url()) : null
  try { out.finalFrameText = (await f.locator('body').innerText()).slice(0, 300).replace(/\n+/g, ' / ') } catch {}
  out.elapsedMs = Date.now() - t0
  ctx.off('page', onPage)
  if (shotName) await exports.shot(page, shotName)
  return { out, page, handoffUrl }
}
