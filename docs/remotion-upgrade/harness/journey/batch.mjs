import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const MODE='simple', CASE='short', OUT=process.argv[2] ?? 'o-batch'
const TEXT = {
  short: { name: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call {{phone}}' },
  long: { name: 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield', headline: 'Reliable comfort for every home and every season of the year, installed by certified local technicians', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' },
  rtl: { name: 'سباكة النور للخدمات المنزلية', headline: 'إصلاحات سريعة وموثوقة لمنزلك', offer: 'خصم ٢٠٪ هذا الأسبوع', cta: 'اتصل بنا اليوم' },
}[CASE]
fs.mkdirSync(OUT, { recursive: true })
const assets = ['logo.png','photo1.jpg','photo2.jpg','product.jpg'].map((f,i)=>({ id:'a'+i, sourceUrl:`${BASE}/__fx/${f}`, previewUrl:`${BASE}/__fx/${f}`, sourceType:'WEBSITE', category: i===0?'logo':i===3?'product':(i===1?'service':'completed_work'), confidence:0.9, qualityScore:0.9, relevanceScore:0.9, selected:true, recommended:true, rejected:false, assignedSection: i===0?'logo':i===3?'products':'brand', autoAssigned:true }))
const research = { canonicalUrl:'https://acme-plumbing.example', finalUrl:'https://acme-plumbing.example/', reachable:true, title:TEXT.name, description:'Plumbing', logoUrl:`${BASE}/__fx/logo.png`, socialLinks:{}, jsonLd:[], openGraph:{}, twitterCard:{}, contactInfo:{phones:['555-0100'],emails:[],addresses:[]} }
const { page, log } = await launch(OUT, { api:(p,req,json,route)=>{
  if (p==='/api/personalization/research-business') return json(route,{ research })
  if (p==='/api/personalization/discover-assets') return json(route,{ discoveredAssets: assets, providerUsed:'FIXTURE', status:'complete' })
}})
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
await page.addInitScript(() => { localStorage.setItem('remix_contact_profiles', JSON.stringify([
  { id: 'c1', name: 'Acme Plumbing', variables: { businessName: 'Acme Plumbing', phone: '555-0101' } },
  { id: 'c2', name: 'سباكة النور', variables: { businessName: 'سباكة النور', phone: '555-0102' } },
  { id: 'c3', name: 'No Phone Bakery', variables: { businessName: 'No Phone Bakery' } },
  { id: 'c4', name: 'Zed Roofing & Gutters Ltd.', variables: { businessName: 'Zed Roofing & Gutters Ltd.', phone: '555-0104' } },
  { id: 'c5', name: 'Müller & Söhne Heizung', variables: { businessName: 'Müller & Söhne Heizung', phone: '555-0105' } },
])) })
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
  await cont(); await sleep(800)
  await page.getByText('Upload', { exact: true }).first().click(); await page.setInputFiles('#guided-video-upload', FX + '/source-click.mp4'); await sleep(3000)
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
await step('3 start: progress visible, cancel mid-run', async () => {
  await bq('batchoverlay-start').click()
  await bq('batchoverlay-progress').waitFor({ timeout: 15000 }); const p0 = await bq('batchoverlay-progress').getAttribute('aria-valuenow')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=batchoverlay-job][data-status=running]').length > 0, null, { timeout: 30000 })
  await shot('b3-running'); const s1 = await summary()
  await bq('batchoverlay-cancel').click(); await sleep(1500)
  return { progressStart: p0, running: s1, afterCancel: await summary(), jobs: await jobs() }
})
await step('4 retry (cancelled/failed jobs re-queued), runs to completion', async () => {
  await bq('batchoverlay-retry').click()
  await page.waitForFunction(() => { const js = [...document.querySelectorAll('[data-testid=batchoverlay-job]')]; return js.length >= 5 && js.every((e) => ['done', 'failed', 'cancelled'].includes(e.getAttribute('data-status'))) && !document.querySelector('[data-testid=batchoverlay-cancel]') }, null, { timeout: 420000 })
  await shot('b4-finished'); return { summary: await summary(), jobs: await jobs() }
})
await step('5 download all (naming pattern applied)', async () => {
  await bq('batchoverlay-download-all').click(); await sleep(4000)
  return { downloads: downloads.map((d) => d.name) }
})
} catch (e) { console.log('ABORT') }
fs.writeFileSync(`${OUT}/batch-journey.json`, JSON.stringify({ steps, downloads, log }, null, 1))
console.log(JSON.stringify({ api: log.api.length, ai: log.ai, external: [...new Set(log.external)], pageErrors: log.pageErrors }))
process.exit(0)
