// Repro for "Render branded video with a source the browser cannot decode shows no error" (err59).
// usage: node repro.mjs <uploadFile> <outDir> <tag> <waitSeconds>
// Real Chromium, journey harness (production modal), every non-local request aborted, no AI call. The corrupt source is a local file
// chosen through the real upload input (nothing in src is edited).
import { launch, sleep, BASE } from '../journey/common.mjs'
import fs from 'node:fs'
const [FILE, OUT = 'out', TAG = 'x', WAIT = '120'] = process.argv.slice(2)
fs.mkdirSync(OUT, { recursive: true })
const FXD = new URL('../journey/fixtures', import.meta.url).pathname
const T = { name: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100' }
const assets = ['logo.png', 'photo1.jpg', 'photo2.jpg', 'product.jpg'].map((f, i) => ({ id: 'a' + i, sourceUrl: `${BASE}/__fx/${f}`, previewUrl: `${BASE}/__fx/${f}`, sourceType: 'WEBSITE', category: i === 0 ? 'logo' : i === 3 ? 'product' : (i === 1 ? 'service' : 'completed_work'), confidence: 0.9, qualityScore: 0.9, relevanceScore: 0.9, selected: true, recommended: true, rejected: false, assignedSection: i === 0 ? 'logo' : i === 3 ? 'products' : 'brand', autoAssigned: true }))
const research = { canonicalUrl: 'https://acme-plumbing.example', finalUrl: 'https://acme-plumbing.example/', reachable: true, title: T.name, description: 'Plumbing', logoUrl: `${BASE}/__fx/logo.png`, socialLinks: {}, jsonLd: [], openGraph: {}, twitterCard: {}, contactInfo: { phones: ['555-0100'], emails: [], addresses: [] } }
const { page, log, ctx } = await launch(OUT, { api: (p, req, json, route) => {
  if (p === '/api/personalization/research-business') return json(route, { research })
  if (p === '/api/personalization/discover-assets') return json(route, { discoveredAssets: assets, providerUsed: 'FIXTURE', status: 'complete' })
} })
const steps = []; const downloads = []
// FILE=url:<name> uses a video URL served by the harness instead of an upload. With STALL=1 that URL stops answering (requests are held open,
// never fulfilled) once the render has been started, which is what a hung source looks like to the renderer.
const URL_SRC = FILE.startsWith('url:') ? FILE.slice(4) : null
let stall = false; const held = []
if (URL_SRC) await ctx.route(`**/__fx/${URL_SRC}*`, async (route) => {
  if (stall) { held.push(route.request().url().slice(-40)); return }
  const f = FXD + '/' + (process.env.SERVE ?? URL_SRC); const buf = fs.readFileSync(f); const range = route.request().headers().range
  if (range) { const m = /bytes=(\d*)-(\d*)/.exec(range); const a = Number(m[1] || 0); const b = Math.min(buf.length - 1, m[2] ? Number(m[2]) : buf.length - 1); return route.fulfill({ status: 206, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${buf.length}`, 'access-control-allow-origin': '*' }, body: buf.subarray(a, b + 1) }) }
  return route.fulfill({ status: 200, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' }, body: buf })
})
page.on('download', (d) => downloads.push(d.suggestedFilename()))
const shot = (n) => page.screenshot({ path: `${OUT}/${TAG}-${n}.png` })
const cont = () => page.getByRole('button', { name: /^continue/i }).click()
async function step(name, fn) { try { const d = await fn(); steps.push({ name, ok: true, d }); console.log('OK', name, JSON.stringify(d ?? '').slice(0, 200)) } catch (e) { steps.push({ name, ok: false, e: String(e.message).slice(0, 300) }); console.log('FAIL', name, String(e.message).slice(0, 300)); await shot('FAIL').catch(() => {}); throw e } }
let result = {}
try {
  await page.addInitScript(() => { localStorage.setItem('smartvideo.bgRemoval.auto', '0') })
  await step('open', async () => { await page.goto(`${BASE}/journey.html`, { waitUntil: 'load', timeout: 120000 }); await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }); await page.evaluate((u) => window.__journeyOpen(u ? { mediaUrl: location.origin + '/__fx/' + u } : {}), URL_SRC); await page.getByLabel('Business name').waitFor() })
  await step('details', async () => {
    await page.getByLabel('Business name').fill(T.name); await page.getByLabel('Website').fill('https://acme-plumbing.example')
    await page.getByRole('button', { name: /find business assets/i }).click()
    await page.getByText('READY FOR YOUR VIDEO', { exact: false }).waitFor({ timeout: 20000 })
    await page.waitForFunction(() => /Photos\s*\d/.test(document.body.innerText), null, { timeout: 20000 })
    await cont(); await sleep(800)
  })
  if (!URL_SRC) await step('upload source', async () => {
    await page.getByRole('button', { name: /^upload$/i }).first().click().catch(() => page.getByText('Upload', { exact: true }).first().click())
    await page.setInputFiles('#guided-video-upload', FILE.startsWith('/') ? FILE : FXD + '/' + FILE)
    await sleep(3000); await shot('1-source'); return { note: (await page.innerText('body')).match(/(Uploaded videos|couldn|cannot|unsupported)[^\n]*/i)?.[0] }
  })
  await step('personalize', async () => {
    await cont(); await page.locator('#guided-headline').waitFor({ timeout: 20000 })
    await page.locator('#guided-headline').fill(T.headline); await page.locator('#guided-offer').fill(T.offer); await page.locator('#guided-cta').fill(T.cta)
    await page.getByRole('button', { name: /preview my video/i }).click(); await sleep(4000)
  })
  await step('approve', async () => { const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click(); await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 }) })
  await step('render', async () => {
    const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
    const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded(); if (process.env.STALL === '1') stall = true; const t0 = Date.now(); await r.click()
    let seen = null; const end = Date.now() + Number(WAIT) * 1000; const timeline = []
    while (Date.now() < end) {
      await sleep(2000)
      const s = await page.evaluate(() => ({ alert: [...document.querySelectorAll('[role=alert]')].map((e) => e.innerText.trim().slice(0, 300)), prog: document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') ?? null, finished: !!document.querySelector('[data-testid=finished-video]'), err: document.querySelector('[data-testid=render-error]')?.innerText?.slice(0, 300) ?? null, msg: (document.body.innerText.match(/(Preparing|Rendering|Adding)[^\n]*|We couldn[^\n]*|The render[^\n]*|Input has[^\n]*|did not[^\n]*/g) || []).join(' | ').slice(0, 200) }))
      timeline.push([Math.round((Date.now() - t0) / 1000), s.prog, s.alert.length, s.finished, s.msg])
      if (s.finished || s.err || s.alert.length || (/Input has|We couldn|did not|stalled|failed/i.test(s.msg) && !/Rendering|Preparing/.test(s.msg))) { seen = { at: Math.round((Date.now() - t0) / 1000), ...s }; break }
    }
    await shot('2-end'); result = { seen, timeline: timeline.filter((_, i, a) => i < 4 || i % 10 === 0 || i === a.length - 1 || a[i][4] !== a[i - 1][4]), waitedS: Math.round((Date.now() - t0) / 1000) }
    const body = await page.innerText('body'); result.bodyTail = body.slice(-700); result.held = held.length; return { seen, waitedS: result.waitedS }
  })
} catch (e) { console.log('ABORT', String(e.message).slice(0, 200)) }
fs.writeFileSync(`${OUT}/${TAG}-result.json`, JSON.stringify({ file: FILE, steps, result, downloads, pageErrors: log.pageErrors, consoleErrors: log.consoleErrors.slice(0, 8), ai: log.ai, external: [...new Set(log.external)] }, null, 1))
console.log(JSON.stringify({ result, pageErrors: log.pageErrors.slice(0, 5), ai: log.ai, downloads }, null, 1).slice(0, 2500))
process.exit(0)
