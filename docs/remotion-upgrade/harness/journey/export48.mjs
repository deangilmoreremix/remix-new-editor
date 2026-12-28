import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const [MODE='simple', CASE='short', OUT='out', OPTS_JSON='{}'] = process.argv.slice(2); const OPTS = JSON.parse(OPTS_JSON); const TAG = OPTS.tag ?? 'x'
const TEXT = {
  short: { name: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100' },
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
const downloads = []; const dlFiles = []; let window_dl = 0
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

try {
await step('open production modal (mount.jsx)', async () => {
  await page.addInitScript(() => { localStorage.setItem('smartvideo.bgRemoval.auto', '0') })
  await page.goto(`${BASE}/docs/remotion-upgrade/harness/journey.html`, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
  await page.evaluate(() => window.__journeyOpen())
  await page.getByLabel('Business name').waitFor()
  return { heading: await page.getByText('Find your business', { exact: true }).first().innerText() }
})
if (MODE === 'advanced') await step('switch to Advanced Editing', async () => {
  await page.getByRole('button', { name: /advanced editing/i }).click(); await sleep(1500); await shot('adv-open')
  return { buttons: await page.evaluate(() => [...document.querySelectorAll('button')].filter(e=>e.offsetParent).map(e=>e.innerText.trim().replace(/\s+/g,' ').slice(0,30)).filter(Boolean).slice(0,40)) }
})
if (MODE === 'advanced' && process.env.EXPLORE) { await page.setViewportSize({width:1500,height:2600}); await sleep(800); console.log((await page.innerText('body')).slice(0,3500)); console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('button,input,select,textarea')].filter(e=>e.offsetParent).map(e=>(e.getAttribute('data-testid')||e.id||e.getAttribute('aria-label')||e.innerText||e.placeholder||'').trim().replace(/\s+/g,' ').slice(0,40))))); await shot('adv-full'); process.exit(0) }

await step('1 business details (name + website) and asset discovery (stubbed)', async () => {
  await page.getByLabel('Business name').fill(TEXT.name)
  await page.getByLabel('Website').fill('https://acme-plumbing.example')
  await page.getByRole('button', { name: /find business assets/i }).click()
  await page.getByText('READY FOR YOUR VIDEO', { exact: false }).waitFor({ timeout: 20000 })
  await page.waitForFunction(() => /Photos\s*\d/.test(document.body.innerText), null, { timeout: 20000 })
  await page.waitForFunction(() => !/No logo found yet/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {})
  await shot('1-found')
  const nameShown = await page.getByLabel('Business name').inputValue()
  return { nameShown, nameKept: nameShown === TEXT.name, text: (await page.innerText('body')).match(/READY FOR YOUR VIDEO[\s\S]{0,160}/i)?.[0] }
})
await step('1b approve assets (import found logo/photos)', async () => {
  await cont(); await sleep(800)
  return {}
})
await step('2 choose source video (upload, audio click clip)', async () => {
  await page.getByRole('button', { name: /^upload$/i }).first().click().catch(() => page.getByText('Upload', { exact: true }).first().click())
  await page.setInputFiles('#guided-video-upload', FX + '/source-click.mp4')
  await sleep(2500); await shot('2-source')
  const v = await page.evaluate(() => ({ videos: [...document.querySelectorAll('video')].map((e) => ({ src: e.src.slice(0, 30), w: e.videoWidth, h: e.videoHeight, d: e.duration })), note: (document.body.innerText.match(/Uploaded videos[^\n]*/)||[''])[0] }))
  return v
})
await step('3 personalize: details, automatic layout, short/long/RTL text', async () => {
  await cont(); await page.locator('#guided-headline').waitFor({ timeout: 20000 })
  await page.locator('#guided-headline').fill(TEXT.headline)
  await page.locator('#guided-offer').fill(TEXT.offer)
  await page.locator('#guided-cta').fill(TEXT.cta)
  await sleep(500); await shot('3-personalize')
  const layouts = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=layout-thumb-]')].map((e) => e.getAttribute('data-testid')))
  const used = await page.evaluate(() => (document.body.innerText.match(/IN THE VIDEO[^\n]*/i) || [''])[0])
  return { layouts, used }
})
await step('3b preview', async () => {
  await page.getByRole('button', { name: /preview my video/i }).click(); await sleep(5000); return {}
})

page.on('download', async (d) => { window_dl++; page.evaluate((n) => { window.__dlCount = n }, window_dl).catch(() => {}); const p = `${OUT}/${TAG}-${downloads.length}-${d.suggestedFilename()}`; downloads.push(d.suggestedFilename()); dlFiles.push(p); await d.saveAs(p) })
let result = {}
await step('S1 choose export options in the real UI', async () => {
  const out = {}
  if (OPTS.aspect) { await page.locator('#guided-aspect').scrollIntoViewIfNeeded(); await page.locator('#guided-aspect').selectOption(OPTS.aspect); out.aspect = OPTS.aspect; await sleep(1500) }
  if (OPTS.res) { await page.locator(`[data-testid=export-res-${OPTS.res}]`).click(); out.res = OPTS.res }
  if (OPTS.fps) { await page.locator(`[data-testid=export-fps-${OPTS.fps}]`).click(); out.fps = OPTS.fps }
  if (OPTS.format) { const b = page.locator(`[data-testid=export-format-${OPTS.format}]`); out.formatDisabled = await b.isDisabled(); if (!out.formatDisabled) await b.click(); out.format = OPTS.format }
  if (OPTS.transparent) { const c = page.locator('[data-testid=export-transparent]'); out.transparentDisabled = await c.isDisabled(); if (!out.transparentDisabled) await c.check(); out.transparentNote = await page.locator('[data-testid=export-transparent-note]').innerText() }
  if (OPTS.quality) { await page.locator('[data-testid=export-quality]').selectOption(OPTS.quality); out.quality = OPTS.quality }
  await sleep(500)
  out.sizeNote = await page.locator('[data-testid=export-size-note]').innerText().catch(() => null)
  out.formatMsg = await page.locator('[data-testid=export-format-unsupported],[data-testid=export-format-missing],[data-testid=export-gif-unavailable],[data-testid=export-gif-note]').allInnerTexts().catch(() => [])
  out.formats = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=export-format-]')].filter((e) => e.tagName === 'BUTTON').map((e) => e.getAttribute('data-testid').slice(14) + (e.disabled ? ':disabled' : '')))
  out.aspectOptions = await page.evaluate(() => [...(document.querySelector('#guided-aspect')?.options ?? [])].map((o) => o.value))
  await shot('s1-options-' + TAG); return out
})
await step('4d approve', async () => {
  const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click()
  await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 }); return {}
})
if (OPTS.mode === 'still') await step('S2 still picture', async () => {
  await page.locator(`[data-testid=export-still-${OPTS.still ?? 'png'}]`).click()
  await page.locator('[data-testid=export-still-make]').click()
  await page.locator('[data-testid=export-still-thumb]').waitFor({ timeout: 120000 })
  const info = await page.locator('[data-testid=export-still-thumb]').innerText()
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('[data-testid=export-still-save]').click()]); await sleep(1500)
  return { info, name: d.suggestedFilename() }
})
else if (OPTS.mode === 'shapes') await step('S2 extra shapes', async () => {
  for (const s of OPTS.shapes) await page.locator(`[data-testid=extra-format-${s.replace(':', 'x')}]`).click()
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  await page.locator('[data-testid=extra-formats-run]').click()
  await page.waitForFunction(() => /saved to your downloads|saved\./i.test(document.querySelector('[data-testid=extra-formats-note]')?.textContent ?? ''), null, { timeout: 900000 })
  await sleep(2500); return { note: await page.locator('[data-testid=extra-formats-note]').innerText() }
})
else if (OPTS.mode === 'cancel') await step('S2 render then cancel', async () => {
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded(); await r.click()
  await sleep(Number(OPTS.cancelAfterMs ?? 6000)); const pct = await page.locator('[role=progressbar]').first().getAttribute('aria-valuenow').catch(() => null); await shot('s2-progress')
  const c = page.getByRole('button', { name: /^cancel/i }).first(); const cancelVisible = await c.count(); const btns = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && /cancel|stop/i.test(b.innerText)).map((b) => b.innerText.trim())); let clicked = false; if (cancelVisible) { try { await c.click({ timeout: 4000 }); clicked = true } catch {} } await sleep(5000); await shot('s2-after-cancel')
  return { pct, cancelVisible, clicked, btns, finished: await page.locator('[data-testid=finished-video]').count(), downloads: downloads.length, body: (await page.innerText('body')).match(/cancel[^\n]{0,80}/i)?.[0] }
})
else await step('S2 render + download', async () => {
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded()
  if (await r.isDisabled()) throw new Error('render disabled: ' + await r.getAttribute('title'))
  const t = Date.now(); await r.click()
  // A video result shows "finished-video"; an animated GIF/WebP result is an image: the provider saves the file itself, so wait for either.
  await page.waitForFunction((n) => !!document.querySelector('[data-testid=finished-video]') || window.__dlCount > n, downloads.length, { timeout: 900000 }).catch(() => {})
  const renderS = (Date.now() - t) / 1000; await sleep(2500); await shot('s2-finished-' + TAG)
  const video = await page.locator('[data-testid=finished-video]').count()
  let manual = null
  if (video) { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /download video/i }).click()]); manual = d.suggestedFilename(); await sleep(1500) }
  const anim = page.locator('[data-testid=finished-animated-image]'); if (await anim.count()) { await anim.scrollIntoViewIfNeeded(); await anim.screenshot({ path: `${OUT}/animated-image-result-${TAG}.png` }) }
  const body = await page.innerText('body')
  return { animResult: await anim.count(), renderS, video, manual, autoDownloads: downloads.slice(), imgs: await page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => i.src.startsWith('blob:')).length), readyText: body.match(/(ready|finished|saved|download)[^\n]{0,100}/gi)?.slice(0, 6) }
})
} catch (e) { console.log('ABORT', String(e.message).slice(0, 300)) }
fs.writeFileSync(`${OUT}/export48-${TAG}.json`, JSON.stringify({ OPTS, steps, downloads, dlFiles, log: { ai: log.ai, external: [...new Set(log.external)], pageErrors: log.pageErrors, api: log.api.length } }, null, 1))
console.log(JSON.stringify({ tag: TAG, downloads, ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
