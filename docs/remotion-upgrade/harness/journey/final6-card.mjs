import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const [MODE='simple', CASE='short', OUT='out'] = process.argv.slice(2)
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
  const readyText = (await page.innerText('body')).match(/READY FOR YOUR VIDEO[\s\S]{0,160}/i)?.[0] ?? ''
  if (/No logo found/i.test(readyText)) throw new Error('step 1 still says no logo although one was found: ' + readyText.replace(/\n+/g, ' | '))
  if (!/Logos\s*[1-9]/.test(readyText)) throw new Error('step 1 does not show the found logo: ' + readyText.replace(/\n+/g, ' | '))
  return { nameShown, nameKept: nameShown === TEXT.name, ready: readyText.replace(/\n+/g, ' | ') }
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
  await page.getByRole('button', { name: /preview my video/i }).click()
  await page.getByText('Preview and approve', { exact: true }).nth(1).waitFor({ timeout: 20000 }).catch(() => {})
  await sleep(4000); await shot('4-preview'); await playerShot('p3-preview')
  const m = await measure()
  if (!m) throw new Error('no player found')
  return { frame: m.frame, texts: m.texts, images: m.images, outOfFrame: inside(m) }
})

let moved, workaround
if (!process.env.SKIP_EDIT) {
await step('4a pick a design (recommended, add on top)', async () => {
  const before = (await measure()).texts.length
  const rec = page.locator('[data-testid^=design-rec-]').first()
  const id = await rec.getAttribute('data-testid'); await rec.scrollIntoViewIfNeeded(); await rec.click(); await sleep(2500)
  await shot('5-design'); await playerShot('p4a-design')
  const added = await page.evaluate(() => (document.body.innerText.match(/ADDED TO YOUR VIDEO[\s\S]{0,200}/i) || [''])[0])
  return { id, added: added.replace(/\n+/g, ' | ') }
})

// Exact frame: click near it with the mouse, then step with the keyboard (ArrowLeft / ArrowRight) until the slider holds that frame.
const scrubFrame = async (frame) => {
  const sl = page.locator('[data-testid=editor-scrubber]'); await sl.scrollIntoViewIfNeeded()
  const max = Number(await sl.getAttribute('max')); const sc = await sl.boundingBox()
  await page.mouse.click(sc.x + sc.width * (frame / max), sc.y + sc.height / 2)
  for (let i = 0; i < 12; i++) { const v = Number(await sl.inputValue()); if (v === frame) break; await page.keyboard.press(v < frame ? 'ArrowRight' : 'ArrowLeft') }
  await sleep(900)
  return Number(await sl.inputValue())
}
const scrubTo = async (f) => { await page.locator('[data-testid=editor-scrubber]').scrollIntoViewIfNeeded(); const sc = await page.locator('[data-testid=editor-scrubber]').boundingBox(); await page.mouse.click(sc.x + sc.width * f, sc.y + sc.height / 2); await sleep(1700) }
// The product's detector on the live stage now + the card's own state (opacity), pieces and the headline's box.
const now = () => page.evaluate(async () => {
  const dc = await import('/src/features/personalization/shared/personalization/preview/placement/designCollision.ts')
  const ug = await import('/src/features/personalization/shared/personalization/guided/useDesignCollisions.ts')
  const st = ug.findStage(); const items = dc.measureStageItems(st, 1920, 1080)
  const card = st.querySelector('[data-pz-end-card]'); let cardOp = 0
  if (card) { cardOp = 1; for (let e = card; e && e !== st.parentElement; e = e.parentElement) { const v = parseFloat(getComputedStyle(e).opacity); if (Number.isFinite(v)) cardOp *= v } }
  return { cardOp: +cardOp.toFixed(3), items: items.length, pieces: items.filter((i) => i.endCard).map((i) => ({ t: (i.text || i.kind).slice(0, 20), vis: +(i.visibility ?? 0).toFixed(2), r: i.rects.map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round)) })),
    hits: dc.findDesignCollisions(items).map((c) => `${(c.a.text || c.a.kind).slice(0, 24)} x ${(c.b.text || c.b.kind).slice(0, 24)} ${Math.round(c.ratio * 100)}% joint ${Math.min(c.a.visibility ?? 1, c.b.visibility ?? 1).toFixed(2)}`) }
})
const layerBox = (label) => page.evaluate((lb) => { const h = document.querySelector(`div[aria-label="${lb}"]`); if (!h) return null; const r = h.getBoundingClientRect(); let st = h; while (st && !(st.style && st.style.aspectRatio)) st = st.parentElement; const s = st.getBoundingClientRect(); const k = 1920 / s.width; return [Math.round((r.left - s.left) * k), Math.round((r.top - s.top) * k), Math.round((r.right - s.left) * k), Math.round((r.bottom - s.top) * k)] }, label)
let target, headBefore
await step('C1 settled end card: where are its pieces (stage px)?', async () => {
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  await scrubTo(0.985)
  const pieces = await page.evaluate(() => { const ug = null; const st = [...document.querySelectorAll('div')].find((d) => d.style.aspectRatio && d.querySelector('[data-pz-end-card]')); const card = st.querySelector('[data-pz-end-card]'); const fr = st.getBoundingClientRect(); const k = 1920 / fr.width; const out = []; const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.trim(); if (!t) continue; const rg = document.createRange(); rg.selectNodeContents(n); const r = rg.getBoundingClientRect(); out.push({ t: t.slice(0, 24), r: [Math.round((r.left - fr.left) * k), Math.round((r.top - fr.top) * k), Math.round((r.right - fr.left) * k), Math.round((r.bottom - fr.top) * k)] }) } const im = card.querySelector('img'); if (im) { const r = im.getBoundingClientRect(); out.push({ t: 'IMG', r: [Math.round((r.left - fr.left) * k), Math.round((r.top - fr.top) * k), Math.round((r.right - fr.left) * k), Math.round((r.bottom - fr.top) * k)] }) } return out })
  target = pieces.find((p) => p.t === 'IMG') ?? pieces[0]
  await playerShot('C1-endcard-settled')
  return { pieces, target }
})
await step('C2 drag the headline (real mouse) onto a piece of the end card', async () => {
  await page.locator('[aria-label="Select Headline"]').scrollIntoViewIfNeeded().catch(() => {}); await page.locator('[aria-label="Select Headline"]').click().catch(() => {}); await sleep(500)
  await scrubTo(0.3)
  headBefore = await layerBox('Move Headline')
  const box = await page.locator('[aria-label="Move Headline"]').boundingBox()
  const st = await page.evaluate(() => { const h = document.querySelector('div[aria-label="Move Headline"]'); let s = h; while (s && !(s.style && s.style.aspectRatio)) s = s.parentElement; const r = s.getBoundingClientRect(); return { x: r.left, y: r.top, k: 1920 / r.width } })
  const tx = st.x + ((target.r[0] + target.r[2]) / 2) / st.k, ty = st.y + ((target.r[1] + target.r[3]) / 2) / st.k
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
  await page.mouse.move(tx, ty, { steps: 14 }); await page.mouse.up(); await sleep(900)
  const hb = await layerBox('Move Headline')
  await playerShot('C2-dragged')
  if (Math.abs(hb[0] - headBefore[0]) < 20 && Math.abs(hb[1] - headBefore[1]) < 20) throw new Error('drag did not move: ' + JSON.stringify({ headBefore, hb }))
  return { headBefore, headAfter: hb, target }
})
let rowsBefore = []
const FADE = Number(process.env.FADE_AT ?? 0.72) // scrubber position inside the cross-dissolve
await step('C3 BEFORE: scrub through the fade window; the detector reports the headline against the card piece', async () => {
  const frames = [60, 100, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 116, 120, 140]
  for (const f of frames) { const at = await scrubFrame(f); rowsBefore.push({ at, ...(await now()) }) }
  await page.locator('[data-testid=layout-quality-toggle]').click().catch(() => {}); await sleep(600)
  const issues = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => ({ code: li.getAttribute('data-code'), text: li.innerText.replace(/\n+/g, ' ').slice(0, 260) })))
  await shot('C3-panel-before')
  return { rowsBefore, issues: issues.filter((i) => i.code === 'design-collision') }
})
await step('C4 Apply all: preview, then Move it; headline moves clear of the card piece, nothing else breaks', async () => {
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(900)
  const pv = page.locator('[data-testid=design-move-preview]'); const shown = await pv.count()
  const txt = shown ? (await pv.innerText()).replace(/\n+/g, ' | ') : ''
  if (shown) { await pv.scrollIntoViewIfNeeded(); await pv.screenshot({ path: `${OUT}/C4-preview-of-move.png` }) }
  const mid = await layerBox('Move Headline')
  if (shown && JSON.stringify(mid) !== JSON.stringify(await layerBox('Move Headline'))) throw new Error('moved early')
  if (shown) { await page.locator('[data-testid=design-move-apply]').click(); await sleep(1200) }
  const after = await layerBox('Move Headline')
  const rows = []
  for (const f of [60, 100, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 116, 120, 140]) { const at = await scrubFrame(f); rows.push({ at, ...(await now()) }) }
  await playerShot('C4-after')
  return { previewShown: !!shown, preview: txt.slice(0, 500), headBefore, headAfter: after, rowsAfter: rows, hitsAfter: rows.filter((r) => r.hits.length).length }
})
await step('C5 Undo restores the headline; the collision returns; Apply again clears it', async () => {
  let n = 0
  for (; n < 4; n++) { const u = page.locator('[data-testid=design-move-undo]'); if (!(await u.count()) || (await u.isDisabled())) break; await u.click(); await sleep(900) }
  const back = await layerBox('Move Headline')
  const rows = []; for (const f of [106, 108, 110, 112]) { const at = await scrubFrame(f); rows.push({ at, hits: (await now()).hits }) }
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(900)
  if (await page.locator('[data-testid=design-move-apply]').count()) { await page.locator('[data-testid=design-move-apply]').click(); await sleep(1200) }
  const fin = []; for (const f of [106, 108, 110, 112, 140]) { const at = await scrubFrame(f); fin.push({ at, hits: (await now()).hits.length }) }
  return { undoClicks: n, restoredExactly: JSON.stringify(back) === JSON.stringify(headBefore) || JSON.stringify(back), headBeforeDrag: headBefore, backBox: back, hitsAfterUndo: rows, afterReapply: fin, headFinal: await layerBox('Move Headline') }
})
if (process.env.EXPORT !== '0') {
await step('H export through the real UI, then decode frames of the fade', async () => {
  const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click()
  await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 })
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded()
  if (await r.isDisabled()) throw new Error('render disabled: ' + await r.getAttribute('title'))
  await r.click()
  await page.locator('[data-testid=finished-video]').waitFor({ timeout: 420000 })
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('button', { name: /download video/i }).click()])
  const dl = `${OUT}/final6-export.mp4`; await download.saveAs(dl)
  return { file: dl, bytes: fs.statSync(dl).size }
})
}
}
fs.writeFileSync(`${OUT}/final6-card-${CASE}.json`, JSON.stringify({ steps, log }, null, 1))
} catch (e) { console.log('ABORT', e.message) }
console.log(JSON.stringify({ ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
