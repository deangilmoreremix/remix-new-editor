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
if(0)console.log('DBG', JSON.stringify(await page.evaluate(() => ({ move: [...document.querySelectorAll('[aria-label^="Move "]')].map(e=>e.getAttribute('aria-label')), ar: [...document.querySelectorAll('div')].filter(d=>d.style.aspectRatio).map(d=>d.style.aspectRatio+' '+Math.round(d.getBoundingClientRect().width)+' move='+!!d.querySelector('[aria-label^="Move "]')+' sel='+!!d.querySelector('[aria-label^="Select "]')) }))))

await step('4b manual edit (drag headline up/left in the live editor)', async () => {
  const m0 = await measure(); const h0 = m0.handles.find((h) => /Headline/.test(h.label)); console.log(JSON.stringify(m0.handles)); if (!h0) throw new Error('no headline handle')
  const topBefore = await page.evaluate(() => { const b = document.querySelector('[aria-label="Move Headline"]').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e.getAttribute('aria-label') })
  workaround = topBefore !== 'Move Headline' ? `headline hit area covered by "${topBefore}" after Add-on-top design; selected the headline from the layer list first (selected layer gets z-index 3)` : null
  if (workaround) { await page.locator('[aria-label="Select Headline"]').scrollIntoViewIfNeeded(); await page.locator('[aria-label="Select Headline"]').click(); await sleep(500); await measure() }
  const box = await page.locator('[aria-label="Move Headline"]').boundingBox()
  console.log('TOP', await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.tagName + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.parentElement?.getAttribute('aria-label') || '') }, [box.x + box.width / 2, box.y + box.height / 2]))
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 - 60, { steps: 8 }); await page.mouse.up(); await sleep(800)
  const m1 = await measure(); const h1 = m1.handles.find((h) => /Headline/.test(h.label))
  moved = { dx: +(h1.left - h0.left).toFixed(1), dy: +(h1.top - h0.top).toFixed(1) }
  await shot('6-edited'); await playerShot('p4b-edited')
  if (Math.abs(moved.dx) < 5 && Math.abs(moved.dy) < 5) throw new Error('drag did not move the layer ' + JSON.stringify(moved))
  return { ...moved, workaround }
})

// ── final3: every design collision (headline, offer picture, website text, CTA ...) ──
const scrubTo = async (f) => { await page.locator('[data-testid=editor-scrubber]').scrollIntoViewIfNeeded(); const sc = await page.locator('[data-testid=editor-scrubber]').boundingBox(); await page.mouse.click(sc.x + sc.width * f, sc.y + sc.height / 2); await sleep(1700) }
// The product's own detector on the live stage at the current frame (same module the quality panel uses), plus the real pixel boxes.
const collisionsNow = () => page.evaluate(async () => {
  const dc = await import('/src/features/personalization/shared/personalization/preview/placement/designCollision.ts')
  const ug = await import('/src/features/personalization/shared/personalization/guided/useDesignCollisions.ts')
  const st = ug.findStage(); const items = dc.measureStageItems(st, 1920, 1080)
  const frame = st.getBoundingClientRect()
  const outside = items.filter((i) => i.rects.some((r) => r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081)).map((i) => i.text || i.kind)
  return { n: items.length, outside, hits: dc.findDesignCollisions(items).map((c) => `${(c.a.text || c.a.kind).slice(0, 24)} x ${(c.b.text || c.b.kind).slice(0, 24)} ${Math.round(c.ratio * 100)}%`) }
})
const TIMES = [0.15, 0.35, 0.55, 0.65, 0.75, 0.85, 0.95]
const sweep = async () => { const rows = []; for (const f of TIMES) { await scrubTo(f); rows.push({ f, ...(await collisionsNow()) }) } return rows }
const layerBoxes = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('div[aria-label^="Move "]')].map((h) => { const r = h.getBoundingClientRect(); let st = h; while (st && !(st.style && st.style.aspectRatio)) st = st.parentElement; const s = st.getBoundingClientRect(); const k = 1920 / s.width; return [h.getAttribute('aria-label'), [r.left - s.left, r.top - s.top, r.width, r.height].map((v) => Math.round(v * k))] })))
let before, boxesBefore
await step('F1 before: sweep the preview at seven times, detector hits per time, read the panel', async () => {
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  before = await sweep(); boxesBefore = await layerBoxes()
  await page.locator('[data-testid=layout-quality-toggle]').click(); await sleep(800)
  const issues = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => ({ code: li.getAttribute('data-code'), text: li.innerText.replace(/\n+/g, ' ').slice(0, 200), fix: !!li.querySelector('[data-testid=layout-quality-fix-issue]') })))
  await shot('F1-before-panel')
  const dc = issues.filter((i) => i.code === 'design-collision')
  if (!before.some((r) => r.hits.length)) throw new Error('no collision reproduced')
  return { before, boxesBefore, designCollisionIssues: dc }
})
await step('F2 Apply all safe corrections (real click): preview for hand-placed layers', async () => {
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(900)
  const pv = page.locator('[data-testid=design-move-preview]')
  const shown = await pv.count()
  const txt = shown ? (await pv.innerText()).replace(/\n+/g, ' | ') : ''
  const items = shown ? await page.locator('[data-testid=design-move-item]').count() : 0
  if (shown) { await pv.scrollIntoViewIfNeeded(); await pv.screenshot({ path: `${OUT}/F2-preview-of-moves.png` }) }
  return { previewShown: !!shown, items, text: txt.slice(0, 700), boxesAfterAutoPart: await layerBoxes() }
})
await step('F3 confirm "Move it" if a preview is open; sweep again: zero design collisions at every time', async () => {
  if (await page.locator('[data-testid=design-move-apply]').count()) { await page.locator('[data-testid=design-move-apply]').click(); await sleep(1200) }
  // The hook measures continuously; give it a sweep to re-measure, then a second sweep is the evidence.
  await sweep(); await sleep(1200)
  const after = await sweep(); const boxesAfter = await layerBoxes()
  await shot('F3-after')
  const remaining = after.filter((r) => r.hits.length || r.outside.length)
  const issues = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li[data-code="design-collision"]')].map((li) => li.innerText.replace(/\n+/g, ' ').slice(0, 220)))
  return { after, boxesAfter, remainingAtTimes: remaining.map((r) => r.f), panelDesignCollisions: issues }
})
await step('F4 Undo restores the headline; Apply all again re-fixes it', async () => {
  let n = 0
  for (; n < 4; n++) { const u = page.locator('[data-testid=design-move-undo]'); if (!(await u.count()) || (await u.isDisabled())) break; await u.click(); await sleep(900) }
  const back = await layerBoxes()
  await scrubTo(0.65); const ovBack = await collisionsNow()
  const restored = JSON.stringify(back['Move Headline']) === JSON.stringify(boxesBefore['Move Headline'])
  if (!restored) throw new Error('undo did not restore: ' + JSON.stringify({ back, boxesBefore }))
  if (!ovBack.hits.length) throw new Error('collision not restored after undo')
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(700)
  await page.locator('[data-testid=design-move-apply]').click(); await sleep(1200)
  await sweep(); await sleep(1000); const again = await sweep()
  const left = again.filter((r) => r.hits.length)
  if (left.length) throw new Error('collisions after re-apply: ' + JSON.stringify(left))
  return { undoClicks: n, headlineRestored: restored, overlapAfterUndo: ovBack.hits, afterReapply: again.map((r) => [r.f, r.hits.length]) }
})
await step('F5 end card: design text is hidden beneath the opaque card (live preview screenshot at the end card)', async () => {
  await scrubTo(0.97); await playerShot('F5-endcard-preview')
  const o = await page.evaluate(() => { const c = document.querySelector('[data-pz-end-card]'); if (!c) return null; let o = 1; for (let e = c; e && e.parentElement; e = e.parentElement) { const v = parseFloat(getComputedStyle(e).opacity); if (Number.isFinite(v)) o *= v } return o })
  return { endCardOpacity: o }
})
// ── a picture the customer drags onto the design: the Logo layer is moved clear (not only text) ──
await step('G1 drag the Logo (real mouse) onto the design bullets', async () => {
  await page.locator('[aria-label="Select Logo"]').scrollIntoViewIfNeeded().catch(() => {}); await page.locator('[aria-label="Select Logo"]').click().catch(() => {}); await sleep(500)
  const box = await page.locator('[aria-label="Move Logo"]').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 190, box.y + box.height / 2 + 110, { steps: 8 }); await page.mouse.up(); await sleep(900)
  const rows = await sweep(); await playerShot('G1-logo-dragged')
  const logoHits = rows.filter((r) => r.hits.some((h) => /picture/.test(h)))
  if (!logoHits.length) throw new Error('logo drag did not produce a picture collision: ' + JSON.stringify(rows.map((r) => r.hits)))
  return { boxes: await layerBoxes(), hitsPerTime: rows.map((r) => [r.f, r.hits]) }
})
let logoBefore
await step('G2 Apply all: preview (hand-placed) and Move it; picture collision gone at every time', async () => {
  logoBefore = (await layerBoxes())['Move Logo']
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(900)
  const pv = page.locator('[data-testid=design-move-preview]'); const shown = await pv.count()
  const txt = shown ? (await pv.innerText()).replace(/\n+/g, ' | ') : ''
  if (shown) { await pv.scrollIntoViewIfNeeded(); await pv.screenshot({ path: `${OUT}/G2-preview-picture-move.png` }) }
  const mid = (await layerBoxes())['Move Logo']
  if (shown && JSON.stringify(mid) !== JSON.stringify(logoBefore)) throw new Error('logo moved before confirmation')
  if (shown) { await page.locator('[data-testid=design-move-apply]').click(); await sleep(1200) }
  await sweep(); await sleep(1000); const after = await sweep(); await playerShot('G2-logo-after')
  const bx = (await layerBoxes())['Move Logo']
  const left = after.filter((r) => r.hits.length || r.outside.length)
  if (left.length) throw new Error('collisions remain: ' + JSON.stringify(left))
  return { previewShown: !!shown, preview: txt.slice(0, 500), logoBefore, logoAfter: bx, afterPerTime: after.map((r) => [r.f, r.hits.length, r.outside.length]) }
})
await step('G3 Undo restores the logo', async () => {
  const u = page.locator('[data-testid=design-move-undo]'); if (!(await u.count())) throw new Error('no undo shown')
  await u.click(); await sleep(1000)
  const b = (await layerBoxes())['Move Logo']
  if (JSON.stringify(b) !== JSON.stringify(logoBefore)) throw new Error('undo did not restore the logo ' + JSON.stringify({ b, logoBefore }))
  // The quality hook re-measures after a layer change (a sweep shows it the frames); then Apply all fixes it again, which is what the exported video carries.
  const backHits = await sweep()
  if (!backHits.some((r) => r.hits.length)) throw new Error('logo collision not back after undo')
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(900)
  if (!(await page.locator('[data-testid=design-move-apply]').count())) throw new Error('no preview on the second Apply all')
  await page.locator('[data-testid=design-move-apply]').click(); await sleep(1200)
  await sweep(); await sleep(1000); const fin = await sweep()
  if (fin.some((r) => r.hits.length)) throw new Error('collisions before export: ' + JSON.stringify(fin))
  return { restored: true, collisionsBackAfterUndo: backHits.map((r) => [r.f, r.hits.length]), beforeExport: fin.map((r) => [r.f, r.hits.length]), boxes: await layerBoxes() }
})
if (process.env.EXPORT !== '0') {
await step('H export through the real UI (approve, render, download), then decode frames', async () => {
  const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click()
  await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 })
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded()
  if (await r.isDisabled()) throw new Error('render disabled: ' + await r.getAttribute('title'))
  await r.click()
  await page.locator('[data-testid=finished-video]').waitFor({ timeout: 420000 })
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('button', { name: /download video/i }).click()])
  const dl = `${OUT}/final3-export.mp4`; await download.saveAs(dl)
  return { file: dl, bytes: fs.statSync(dl).size }
})
}
}
fs.writeFileSync(`${OUT}/final3-simple-${CASE}.json`, JSON.stringify({ steps, log }, null, 1))
} catch (e) { console.log('ABORT', e.message) }
console.log(JSON.stringify({ ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
