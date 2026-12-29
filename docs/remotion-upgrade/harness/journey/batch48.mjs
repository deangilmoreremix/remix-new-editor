import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const MODE='simple', CASE='short', OUT=process.argv[2] ?? 'o-batch'
const N = Number(process.argv[3] ?? 10), DO_CANCEL = process.argv[4] === 'cancel', DL = Number(process.argv[5] ?? 4), RES = process.env.RES ?? '720p'
const TEXT = {
  short: { name: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call {{phone}}' },
  long: { name: 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield', headline: 'Reliable comfort for every home and every season of the year, installed by certified local technicians', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' },
  rtl: { name: 'سباكة النور للخدمات المنزلية', headline: 'إصلاحات سريعة وموثوقة لمنزلك', offer: 'خصم ٢٠٪ هذا الأسبوع', cta: 'اتصل بنا اليوم' },
}[CASE]
fs.mkdirSync(OUT, { recursive: true })
const assets = ['logo.png','photo1.jpg','photo2.jpg','product.jpg'].map((f,i)=>({ id:'a'+i, sourceUrl:`${BASE}/__fx/${f}`, previewUrl:`${BASE}/__fx/${f}`, sourceType:'WEBSITE', category: i===0?'logo':i===3?'product':(i===1?'service':'completed_work'), confidence:0.9, qualityScore:0.9, relevanceScore:0.9, selected:true, recommended:true, rejected:false, assignedSection: i===0?'logo':i===3?'products':'brand', autoAssigned:true }))
const research = { canonicalUrl:'https://acme-plumbing.example', finalUrl:'https://acme-plumbing.example/', reachable:true, title:TEXT.name, description:'Plumbing', logoUrl:`${BASE}/__fx/logo.png`, socialLinks:{}, jsonLd:[], openGraph:{}, twitterCard:{}, contactInfo:{phones:['555-0100'],emails:[],addresses:[]} }
const { browser, page, log } = await launch(OUT, { api:(p,req,json,route)=>{
  if (p==='/api/personalization/research-business') return json(route,{ research })
  if (p==='/api/personalization/discover-assets') return json(route,{ discoveredAssets: assets, providerUsed:'FIXTURE', status:'complete' })
}})
import { execSync } from 'node:child_process'
let finalRows = [], batchStart = 0, batchEnd = 0, batchRetry = 0, cancelInfo = null
const browserPid = process.pid
function rssNow() { try { const rows = execSync('ps -eo pid=,ppid=,rss=').toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number)); const kids = new Map(); for (const [p, pp, r] of rows) { if (!kids.has(pp)) kids.set(pp, []); kids.get(pp).push([p, r]) } let sum = 0; const walk = (pid, r) => { sum += r; for (const [c, cr] of kids.get(pid) ?? []) walk(c, cr) }; const me = rows.find((r) => r[0] === browserPid); if (me) walk(browserPid, me[2]); return Math.round(sum / 1024) } catch { return null } }
let rssPeak = 0; const rssSamples = []; const rssTimer = setInterval(() => { const v = rssNow(); if (v) { rssPeak = Math.max(rssPeak, v); rssSamples.push([Math.round((Date.now() - T0) / 1000), v]) } }, 1000); const T0 = Date.now()
const fontReqs = []; page.on('request', (r) => { if (r.resourceType() === 'font' || /\.(woff2?|ttf|otf)(\?|$)|fonts\.(googleapis|gstatic)/i.test(r.url())) fontReqs.push(r.url().slice(0, 120)) })
const steps = []
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` })
async function step(name, fn) {
  const t = Date.now()
  try { const detail = await fn(); steps.push({ step: name, ok: true, ms: Date.now()-t, detail }); console.log('OK  ', name, JSON.stringify(detail ?? '').slice(0,300)) }
  catch (e) { steps.push({ step: name, ok: false, error: String(e.message).slice(0,500) }); console.log('FAIL', name, String(e.message).slice(0,400)); await shot('FAIL-'+name.replace(/\W+/g,'_')).catch(()=>{}); throw e }
}
// Measures real text + picture geometry of the live preview (Remotion Player) inside the modal.
const measure = () => page.evaluate(() => {
  const cands = [...document.querySelectorAll('div')].filter((d) => d.style.aspectRatio && /1920|1080|\//.test(d.style.aspectRatio) && d.querySelector('div[aria-label="Move Headline"],div[aria-label="Move Logo"],div[aria-label="Move Business name"]'))
  const player = cands.sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width).pop()
  if (!player) return null
  player.scrollIntoView({ block: 'center' })
  const fr = player.getBoundingClientRect()
  const rel = (r) => ({ left: +(r.left - fr.left).toFixed(1), right: +(r.right - fr.left).toFixed(1), top: +(r.top - fr.top).toFixed(1), bottom: +(r.bottom - fr.top).toFixed(1) })
  const texts = []
  const walker = document.createTreeWalker(player, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim(); if (!t) continue
    const range = document.createRange(); range.selectNodeContents(n)
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
    if (!rects.length) continue
    texts.push({ text: t.slice(0, 60), ...rel({ left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) }), dir: getComputedStyle(n.parentElement).direction })
  }
  const images = [...player.querySelectorAll('img')].map((e) => ({ src: (e.currentSrc || e.src).slice(-24), ...rel(e.getBoundingClientRect()) })).filter((r) => r.right - r.left > 2)
  const k = 1920 / fr.width, ar = player.style.aspectRatio
  return { frame: { w: +fr.width.toFixed(1), h: +fr.height.toFixed(1) }, aspect: ar, compScale: +k.toFixed(4), texts, images, handles: [...player.querySelectorAll('div[aria-label^="Move "]')].map((h) => ({ label: h.getAttribute('aria-label'), ...rel(h.getBoundingClientRect()) })) }
})
const playerShot = async (n) => { const h = await page.evaluateHandle(() => { let e = document.querySelector('div[aria-label="Move Headline"]'); while (e && !(e.style && e.style.aspectRatio)) e = e.parentElement; return e }); const el = h.asElement(); if (el) { try { await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: `${OUT}/${n}.png` }) } catch { /* re-rendered while shooting: evidence only */ } } }
const inside = (m) => m.texts.filter((t) => t.left < -0.5 || t.top < -0.5 || t.right > m.frame.w + 0.5 || t.bottom > m.frame.h + 0.5)
const cont = () => page.getByRole('button', { name: /^continue/i }).click()

if (process.env.EXPORT_FORMAT) await page.addInitScript((f) => { localStorage.setItem('smartvideo.exportPrefs.v1', JSON.stringify({ resolution: 'source', format: f })) }, process.env.EXPORT_FORMAT)
const BASES = ['Acme Plumbing','سباكة النور للخدمات المنزلية','No Phone Bakery','Zed Roofing & Gutters Ltd.','Müller & Söhne Heizung','東京ベーカリー株式会社','北京烤鸭店','The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield','Café Zoë','Ресторан Берёзка','A','שרברב ישראלי']
const contacts = Array.from({ length: N }, (_, i) => { const base = BASES[i % BASES.length]; const name = i < BASES.length ? base : `${base} ${i + 1}`; const noPhone = base === 'No Phone Bakery'; return { id: 'c' + (i + 1), name, variables: { businessName: name, ...(noPhone ? {} : { phone: '555-' + String(1000 + i) }) } } })
await page.addInitScript(([cs, res]) => { localStorage.setItem('remix_contact_profiles', JSON.stringify(cs)); localStorage.setItem('smartvideo.exportPrefs.v1', JSON.stringify({ resolution: res, format: 'auto', quality: 'default' }))
  const made = new Set(); let created = 0, revoked = 0; const oc = URL.createObjectURL.bind(URL), or = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = (b) => { const u = oc(b); made.add(u); created++; return u }; URL.revokeObjectURL = (u) => { if (made.delete(u)) revoked++; or(u) }
  window.__urls = () => ({ created, revoked, live: made.size })
  window.__maxRunning = 0; setInterval(() => { const n = document.querySelectorAll('[data-testid=batchoverlay-job][data-status=running]').length; if (n > window.__maxRunning) window.__maxRunning = n }, 100)
}, [contacts, RES])
const downloads = []
page.on('download', async (d) => { const p = `${OUT}/dl-${downloads.length}-${d.suggestedFilename()}`; downloads.push({ name: d.suggestedFilename(), path: p }); await d.saveAs(p) })
const bq = (id) => page.locator(`[data-testid=${id}]`)
const jobs = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=batchoverlay-job]')].map((e) => ({ status: e.getAttribute('data-status'), text: e.innerText.replace(/\s+/g, ' ').slice(0, 160) })))
const summary = () => page.evaluate(() => document.querySelector('[data-testid=batchoverlay-summary]')?.innerText.replace(/\s+/g, ' ') ?? null)
try {
await page.setViewportSize({ width: 1500, height: 2200 })
await step('open + steps 1-3, then Advanced > Create > Overlays', async () => {
  await page.addInitScript(() => { localStorage.setItem('smartvideo.bgRemoval.auto', '0') })
  await page.goto(`${BASE}/docs/remotion-upgrade/harness/journey.html`, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
  await page.evaluate(() => window.__journeyOpen())
  await page.getByLabel('Business name').fill(TEXT.name); await page.getByLabel('Website').fill('https://acme-plumbing.example')
  await page.getByRole('button', { name: /find business assets/i }).click(); await page.getByText('READY FOR YOUR VIDEO').waitFor({ timeout: 20000 }); await sleep(1500)
  if (process.env.FONTS) { const t = page.locator('[data-testid="tick-brand.fonts"]'); const n = await t.count(); console.log('brand.fonts tick present:', n); if (n) { if (!(await t.isChecked())) await t.check(); await page.locator('[data-testid=apply-plan]').click(); await sleep(3000); console.log('plan applied') } }
  await cont(); await sleep(800)
  await page.getByText('Upload', { exact: true }).first().click(); await page.setInputFiles('#guided-video-upload', process.env.SRC ?? FX + '/source-click.mp4'); await sleep(3000)
  await cont(); await page.locator('#guided-headline').waitFor({ timeout: 20000 })
  await page.locator('#guided-headline').fill(TEXT.headline); await page.locator('#guided-offer').fill(TEXT.offer); await page.locator('#guided-cta').fill(TEXT.cta); await sleep(400)
  await page.getByRole('button', { name: /advanced editing/i }).click(); await sleep(1500)
  await page.locator('#pz-tab-create, [data-testid=pz-tab-create]').first().click(); await sleep(1200)
  await page.locator('#pz-pill-create-overlays, [data-testid=pz-pill-create-overlays]').first().click(); await sleep(4000); return {}
})
await step('1 open "What to personalize", pick "Batch branded videos"', async () => {
  await bq('ptype-toggle').scrollIntoViewIfNeeded(); await bq('ptype-toggle').click(); await sleep(400)
  await page.locator('#ptype-search').fill('batch'); await sleep(400)
  const cb = bq('ptype-cb-batch-overlay-video'); await cb.scrollIntoViewIfNeeded(); await cb.check(); await sleep(600)
  await bq('batchoverlay-panel').scrollIntoViewIfNeeded(); await shot('b1-picked'); return { panel: await bq('batchoverlay-panel').count() }
})
await step('2 expand panel: contacts counted, naming pattern, pre-start warning', async () => {
  await bq('batchoverlay-toggle').click(); await sleep(500)
  await bq('batchoverlay-pattern').fill('{{business_name}}-promo'); await sleep(300)
  await shot('b2-panel'); return { count: await bq('batchoverlay-count').innerText() }
})
await step('3 start batch', async () => {
  await bq('batchoverlay-start').click(); batchStart = Date.now()
  await bq('batchoverlay-progress').waitFor({ timeout: 15000 })
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=batchoverlay-job][data-status=running]').length > 0, null, { timeout: 60000 })
  await shot('b3-running')
  if (DO_CANCEL) {
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=batchoverlay-job][data-status=done],[data-testid=batchoverlay-job][data-status=failed]').length >= 2, null, { timeout: 120000 })
    const before = rssNow(); await bq('batchoverlay-cancel').click(); const tc = Date.now(); await sleep(300)
    await page.waitForFunction(() => !document.querySelector('[data-testid=batchoverlay-job][data-status=running]'), null, { timeout: 30000 })
    const stopMs = Date.now() - tc; await sleep(3000)
    cancelInfo = { stopMs, afterCancel: await summary(), running: await page.evaluate(() => document.querySelectorAll('[data-testid=batchoverlay-job][data-status=running]').length), rssBeforeMB: before, rssAfterMB: rssNow(), urls: await page.evaluate(() => window.__urls()) }
    await shot('b3-cancelled')
    await bq('batchoverlay-retry').click(); batchRetry = Date.now()
  }
  return cancelInfo ?? {}
})
await step('4 run to completion', async () => {
  const logger = setInterval(async () => { try { const j = await jobs(); console.log('   t+' + Math.round((Date.now() - T0) / 1000) + 's', j.map((x) => x.status[0]).join(''), (j.find((x) => x.status === 'running')?.text ?? '').slice(0, 90)) } catch {} }, 20000)
  try {
  await page.waitForFunction((n) => { const js = [...document.querySelectorAll('[data-testid=batchoverlay-job]')]; return js.length >= n && js.every((e) => ['done', 'failed', 'cancelled'].includes(e.getAttribute('data-status'))) && !document.querySelector('[data-testid=batchoverlay-cancel]') }, N, { timeout: Number(process.env.STEP4_MS ?? 3000000), polling: 1000 })
  batchEnd = Date.now(); await shot('b4-finished'); const j = await jobs(); finalRows = j; return { summary: await summary(), failed: j.filter((x) => x.status === 'failed').map((x) => x.text) , n: j.length }
  } finally { clearInterval(logger) }
})
await step('5 download (naming pattern applied)', async () => {
  const saves = bq('batchoverlay-save'); const k = Math.min(DL, await saves.count())
  if (DL >= N) { await bq('batchoverlay-download-all').click(); await sleep(1500 + N * 400) } else for (let i = 0; i < k; i++) { await saves.nth(i).click(); await sleep(600) }
  await sleep(2000)
  return { downloads: downloads.map((d) => d.name) }
})
await step('6 clear: blobs and urls released', async () => {
  const before = rssNow(); await bq('batchoverlay-clear').click(); await sleep(6000)
  await page.evaluate(() => window.gc?.())
  return { urls: await page.evaluate(() => window.__urls()), maxRunning: await page.evaluate(() => window.__maxRunning), rssBeforeClearMB: before, rssAfterClearMB: rssNow(), heap: await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null) }
})
} catch (e) { console.log('ABORT') }
clearInterval(rssTimer)
const jobRows = finalRows
const perVideo = jobRows.map((j) => { const m = /· (\d+) KB · ([\d.]+)s/.exec(j.text); return m ? { kb: +m[1], s: +m[2] } : null }).filter(Boolean)
const secs = perVideo.map((p) => p.s).sort((a, b) => a - b)
const stats = { N, res: RES, wallTotalS: batchEnd ? +((batchEnd - batchStart) / 1000).toFixed(1) : null, done: jobRows.filter((j) => j.status === 'done').length, failed: jobRows.filter((j) => j.status === 'failed').length, perVideoS: secs.length ? { min: secs[0], median: secs[secs.length >> 1], max: secs[secs.length - 1], mean: +(secs.reduce((a, b) => a + b, 0) / secs.length).toFixed(2) } : null, rssPeakMB: rssPeak, rssEndMB: rssNow(), fontRequests: fontReqs.length, fontUrls: [...new Set(fontReqs)].slice(0, 6), kbSample: perVideo.slice(0, 5), failedTexts: jobRows.filter((j) => j.status === 'failed').map((j) => j.text.slice(0, 140)) }
fs.writeFileSync(`${OUT}/batch-journey.json`, JSON.stringify({ stats, steps, downloads: downloads.map((d) => d.name), rssSamples: rssSamples.filter((_, i) => i % 5 === 0), log: { ai: log.ai, external: [...new Set(log.external)], pageErrors: log.pageErrors, apiCount: log.api.length } }, null, 1))
console.log(JSON.stringify(stats))
console.log(JSON.stringify({ api: log.api.length, ai: log.ai, external: [...new Set(log.external)], pageErrors: log.pageErrors }))
process.exit(0)
