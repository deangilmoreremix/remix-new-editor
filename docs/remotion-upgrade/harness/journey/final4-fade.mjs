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

// ── final4: the cross-dissolve while the end card fades in ──
const fadeSample = () => page.evaluate(async () => {
  const dc = await import('/src/features/personalization/shared/personalization/preview/placement/designCollision.ts')
  const ug = await import('/src/features/personalization/shared/personalization/guided/useDesignCollisions.ts')
  const st = ug.findStage(); const card = st.querySelector('[data-pz-end-card]')
  const eff = (n) => { let o = 1; for (let e = n; e && e !== st.parentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden') return 0; const v = parseFloat(c.opacity); if (Number.isFinite(v)) o *= v } return o }
  const cardOp = card ? eff(card) : 0
  const fr = st.getBoundingClientRect(); const k = 1920 / fr.width
  const rel = (r) => ({ left: (r.left - fr.left) * k, right: (r.right - fr.left) * k, top: (r.top - fr.top) * k, bottom: (r.bottom - fr.top) * k })
  // raw items with their own effective opacity (the card's own opacity is part of a card piece's; for a beneath item it is divided out below)
  const raw = []
  const w = document.createTreeWalker(st, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.trim(); const p = n.parentElement; if (!t || !p || p.closest('[aria-label^="Move "]')) continue; const rg = document.createRange(); rg.selectNodeContents(n); const rs = [...rg.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map(rel); if (!rs.length) continue; raw.push({ kind: 'text', text: t.slice(0, 30), own: eff(p), inCard: !!(card && card.contains(p)), owner: p.closest('[data-remotion-design-id]')?.getAttribute('data-remotion-design-id') ?? '', rects: rs }) }
  for (const im of st.querySelectorAll('img')) { if (im.closest('[aria-label^="Move "]')) continue; const r = rel(im.getBoundingClientRect()); const ww = r.right - r.left, hh = r.bottom - r.top; if (ww < 8 || hh < 8 || (ww * hh) / (1920 * 1080) > 0.6) continue; raw.push({ kind: 'picture', text: im.getAttribute('alt') ?? '', own: eff(im), inCard: !!(card && card.contains(im)), owner: '', rects: [r] }) }
  // new rule: the product's detector as shipped now
  const items = dc.measureStageItems(st, 1920, 1080)
  const hitsNew = dc.findDesignCollisions(items)
  // old rule (final3): beneath items counted at full while the card is below 90%, card pieces skipped
  const old = cardOp >= 0.9 ? [] : raw.filter((r) => !r.inCard && r.own >= 0.4).map((r, i) => ({ kind: r.kind === 'picture' ? 'picture' : (r.owner ? 'design-text' : 'overlay-text'), owner: r.owner, nodeId: i, text: r.text, rects: r.rects }))
  const hitsOld = dc.findDesignCollisions(old)
  // what a viewer actually sees: a beneath item at own*(1-cardOp), a card piece at its own effective opacity; joint visibility of an overlapping pair = min of the two
  const ov = (a, b) => { const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w <= 2 || h <= 2) return 0; const sm = Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)); return (w * h) / sm }
  let joint = 0, jointPair = ''
  const beneath = raw.filter((r) => !r.inCard).map((r) => ({ ...r, vis: r.own * (1 - cardOp) })); const pieces = raw.filter((r) => r.inCard).map((r) => ({ ...r, vis: r.own }))
  for (const a of beneath) for (const b of pieces) { const m = Math.min(a.vis, b.vis); if (m <= joint) continue; let best = 0; for (const ra of a.rects) for (const rb of b.rects) best = Math.max(best, ov(ra, rb)); if (best >= 0.12) { joint = m; jointPair = `${a.text} x ${b.text}` } }
  return { cardOp: +cardOp.toFixed(3), nBeneath: beneath.length, nPieces: pieces.length, itemsNew: items.length, hitsNew: hitsNew.length, hitsOld: hitsOld.length, jointVisible: +joint.toFixed(3), jointPair }
})
let fadeRows = []
await step('K fade window: scrub frame by frame through the end-card fade-in, old vs new detector, joint visibility of beneath vs card pieces', async () => {
  const total = Number(process.env.FRAMES ?? 150); const from = Number(process.env.F0 ?? 90), to = Number(process.env.F1 ?? 125)
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  for (let f = from; f <= to; f++) {
    await page.locator('[data-testid=editor-scrubber]').scrollIntoViewIfNeeded(); const sc = await page.locator('[data-testid=editor-scrubber]').boundingBox()
    await page.mouse.click(sc.x + sc.width * ((f + 0.5) / total), sc.y + sc.height / 2); await sleep(650)
    fadeRows.push({ f, ...(await fadeSample()) })
  }
  const inFade = fadeRows.filter((r) => r.cardOp > 0.001 && r.cardOp < 0.999)
  return { rows: fadeRows, nInFade: inFade.length, maxJointVisible: Math.max(0, ...fadeRows.map((r) => r.jointVisible)), framesOldHits: fadeRows.filter((r) => r.hitsOld).length, framesNewHits: fadeRows.filter((r) => r.hitsNew).length }
})
}
fs.writeFileSync(`${OUT}/final4-fade-${CASE}.json`, JSON.stringify({ steps, log }, null, 1))
} catch (e) { console.log('ABORT', e.message) }
console.log(JSON.stringify({ ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
