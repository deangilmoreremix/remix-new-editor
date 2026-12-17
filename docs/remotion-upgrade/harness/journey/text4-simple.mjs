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

// ── 4c: design collision after a manual drag: detect, preview, apply, verify, undo ──
// Overlap of the dragged headline with the design's text, measured from the live stage DOM (the same thing the detector reads, thresholds the same).
const overlap = () => page.evaluate(() => {
  const handle = [...document.querySelectorAll('[aria-label^="Move "]')].find((h) => h.tagName !== 'BUTTON')
  let stage = handle; while (stage && !(stage.style && stage.style.aspectRatio)) stage = stage.parentElement
  if (!stage) return null
  const fr = stage.getBoundingClientRect(); const k = 1920 / fr.width
  const op = (n) => { let o = 1; for (let e = n.parentElement; e && e !== stage.parentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; o *= parseFloat(cs.opacity) } return o }
  const design = [], mine = []
  const w = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent.trim(); const p = n.parentElement
    if (!t || p.closest('[aria-label^="Move "]') || op(n) < 0.4) continue
    const rg = document.createRange(); rg.selectNodeContents(n)
    const rects = [...rg.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map((r) => { const h = r.height; return { l: (r.left - fr.left) * k, r: (r.right - fr.left) * k, t: (r.top - fr.top + h * 0.14) * k, b: (r.bottom - fr.top - h * 0.14) * k } })
    if (!rects.length) continue
    if (p.closest('[data-remotion-design-id]')) design.push({ t, rects }); else if (/Fast|friendly|repairs/.test(t)) mine.push({ t, rects })
  }
  let worst = 0; const hits = []
  for (const a of mine) for (const b of design) for (const ra of a.rects) for (const rb of b.rects) {
    const ow = Math.min(ra.r, rb.r) - Math.max(ra.l, rb.l), oh = Math.min(ra.b, rb.b) - Math.max(ra.t, rb.t)
    if (ow > 2 && oh > 2) { const sm = Math.min((ra.r - ra.l) * (ra.b - ra.t), (rb.r - rb.l) * (rb.b - rb.t)); const ratio = (ow * oh) / sm; if (ratio > worst) worst = ratio; if (ratio >= 0.12) hits.push(a.t + ' x ' + b.t + ' ' + Math.round(ratio * 100) + '%') }
  }
  return { mine: mine.length, design: design.length, worstRatio: +worst.toFixed(3), hits }
})
const scrubTo = async (f) => { const sc = await page.locator('[data-testid=editor-scrubber]').boundingBox(); await page.mouse.click(sc.x + sc.width * f, sc.y + sc.height / 2); await sleep(1700) }
// Stage-relative (scrolling the modal must not change the number).
const headlineBox = () => page.evaluate(() => {
  const h = document.querySelector('[aria-label="Move Headline"]'); const r = h.getBoundingClientRect()
  let st = h; while (st && !(st.style && st.style.aspectRatio)) st = st.parentElement
  const s = (st || h.parentElement).getBoundingClientRect()
  return { x: r.left - s.left, y: r.top - s.top, width: r.width, height: r.height }
})
const TIMES = [0.55, 0.65, 0.75, 0.85]
let before, boxBefore, boxAfter
await step('4c1 before: scrub the preview, measure headline vs design, read the quality panel', async () => {
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  const rows = []
  for (const f of TIMES) { await scrubTo(f); rows.push({ f, ...(await overlap()) }) }
  before = rows; boxBefore = await headlineBox()
  await page.locator('[data-testid=layout-quality-toggle]').click(); await sleep(800)
  const issues = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => ({ code: li.getAttribute('data-code'), text: li.innerText.replace(/\n+/g, ' ').slice(0, 260), fix: !!li.querySelector('[data-testid=layout-quality-fix-issue]') })))
  await shot('7-before-panel'); await playerShot('p7-before')
  const dc = issues.filter((i) => i.code === 'design-collision')
  if (!rows.some((r) => r.hits && r.hits.length)) throw new Error('no overlap reproduced before: ' + JSON.stringify(rows))
  if (!dc.length) throw new Error('design-collision not reported: ' + JSON.stringify(issues.map((i) => i.code)))
  return { overlapBefore: rows, designCollisionIssues: dc, status: await page.locator('[data-testid=layout-quality-bar-status]').innerText() }
})
await step('4c2 Apply all safe corrections (real click) shows the preview of the move, nothing moves yet', async () => {
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(800)
  const pv = page.locator('[data-testid=design-move-preview]'); await pv.waitFor({ timeout: 5000 })
  const txt = (await pv.innerText()).replace(/\n+/g, ' | ')
  const thumbs = await page.locator('[data-testid=design-move-thumb]').count()
  const unchanged = await headlineBox()
  await pv.scrollIntoViewIfNeeded(); await pv.screenshot({ path: `${OUT}/8-preview-of-move.png` })
  if (Math.abs(unchanged.x - boxBefore.x) > 1 || Math.abs(unchanged.y - boxBefore.y) > 1) throw new Error('headline moved before confirmation')
  return { text: txt, thumbs, headlineMovedBeforeConfirm: false }
})
await step('4c3 confirm ("Move it"): overlap gone at every sampled time, headline still inside the frame', async () => {
  await page.locator('[data-testid=design-move-apply]').click(); await sleep(1200)
  boxAfter = await headlineBox()
  const rows = []
  for (const f of TIMES) { await scrubTo(f); rows.push({ f, ...(await overlap()) }) }
  await playerShot('p7-after')
  const m = await measure()
  const moved = { dx: +(boxAfter.x - boxBefore.x).toFixed(1), dy: +(boxAfter.y - boxBefore.y).toFixed(1) }
  if (rows.some((r) => r.hits && r.hits.length)) throw new Error('overlap remains: ' + JSON.stringify(rows))
  if (Math.abs(moved.dx) < 2 && Math.abs(moved.dy) < 2) throw new Error('headline did not move')
  const done = await page.locator('[data-testid=design-move-done]').innerText().catch(() => '')
  await page.locator('[data-testid=layout-quality-toggle]').scrollIntoViewIfNeeded()
  return { moved, overlapAfter: rows, outOfFrame: inside(m), done }
})
await step('4c4 the quality panel no longer reports the collision', async () => {
  await sleep(1500)
  for (const f of TIMES) { await scrubTo(f) }
  const issues = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => li.getAttribute('data-code')))
  const dcText = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li[data-code="design-collision"]')].map((li) => li.innerText.slice(0, 160)))
  const hasDc = dcText.some((t) => /friendly|repairs|Fast/.test(t))
  if (hasDc) throw new Error('the headline collision is still reported: ' + JSON.stringify(dcText))
  await shot('9-after-panel')
  return { issues, remainingDesignCollisions_otherLayers: dcText, headlineCollisionStillReported: hasDc }
})
await step('4c5 Undo restores the headline exactly (and the overlap), then redo by applying again', async () => {
  const undo = page.locator('[data-testid=design-move-undo]')
  if (!(await undo.count())) throw new Error('no Undo shown')
  await undo.click(); await sleep(1200)
  const back = await headlineBox()
  await scrubTo(0.65); const ov = await overlap()
  const same = Math.abs(back.x - boxBefore.x) < 1.5 && Math.abs(back.y - boxBefore.y) < 1.5
  if (!same) throw new Error('undo did not restore: ' + JSON.stringify({ back, boxBefore }))
  if (!(ov.hits && ov.hits.length)) throw new Error('overlap not restored after undo: ' + JSON.stringify(ov))
  await playerShot('p7-undone')
  return { restored: same, back: { x: +back.x.toFixed(1), y: +back.y.toFixed(1) }, boxBefore: { x: +boxBefore.x.toFixed(1), y: +boxBefore.y.toFixed(1) }, overlapAfterUndo: ov }
})
await step('4c6 cancel path: "Keep my placement" leaves the headline where the customer put it', async () => {
  await page.locator('[data-testid=layout-quality-bar-apply-safe]').click(); await sleep(600)
  await page.locator('[data-testid=design-move-cancel]').click(); await sleep(600)
  const b = await headlineBox()
  if (Math.abs(b.x - boxBefore.x) > 1.5 || Math.abs(b.y - boxBefore.y) > 1.5) throw new Error('cancel moved the headline')
  return { kept: true }
})
}
fs.writeFileSync(`${OUT}/text4-simple-${CASE}.json`, JSON.stringify({ steps, log }, null, 1))
} catch (e) { console.log('ABORT', e.message) }
console.log(JSON.stringify({ ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
