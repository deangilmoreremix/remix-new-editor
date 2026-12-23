import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const MODE='advanced'; const [CASE='short', OUT='o-adv-short'] = process.argv.slice(2)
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
let advMoved
try {
await step('open production modal (mount.jsx)', async () => {
  await page.addInitScript(() => { localStorage.setItem('smartvideo.bgRemoval.auto', '0') })
  await page.setViewportSize({ width: 1500, height: 2200 })
  await page.goto(`${BASE}/docs/remotion-upgrade/harness/journey.html`, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
  await page.evaluate(() => window.__journeyOpen())
  await page.getByLabel('Business name').waitFor(); return {}
})
await step('A0 switch to Advanced Editing', async () => { await page.getByRole('button', { name: /advanced editing/i }).click(); await sleep(1500); await shot('a0-advanced'); return {} })
await step('A1 Client: find-my-brand (stubbed research + asset discovery)', async () => {
  await page.locator('#find-my-brand-url, [data-testid=find-my-brand-url]').first().fill('https://acme-plumbing.example')
  await page.locator('#find-my-brand-submit, [data-testid=find-my-brand-submit]').first().click(); await sleep(5000); await shot('a1-client')
  return { body: (await page.innerText('body')).match(/WHAT WE FOUND[\s\S]{0,200}/i)?.[0].replace(/\n+/g,' | ') }
})
await step('A2 Assets tab: discovered assets auto-assigned (approve = keep)', async () => {
  await page.locator('#pz-tab-assets, [data-testid=pz-tab-assets]').first().click(); await sleep(1000); await shot('a2-assets')
  const t = await page.innerText('body'); const m = t.match(/(\d+) assets assigned across (\d+) blocks/)
  if (!m) throw new Error('assets not assigned: ' + t.slice(0, 300))
  return { assigned: m[0] }
})
await step('A3 Create > Source video: upload audio-click clip', async () => {
  await page.locator('#pz-tab-create, [data-testid=pz-tab-create]').first().click(); await sleep(1200)
  await page.locator('#pz-pill-create-video, [data-testid=pz-pill-create-video]').first().click(); await sleep(800)
  await page.getByText('Upload', { exact: true }).first().click(); await sleep(400)
  await page.setInputFiles('#guided-video-upload', FX + '/source-click.mp4'); await sleep(4000); await shot('a3-source'); return {}
})
await step('A4 Overlays: live editor appears for the uploaded clip (prompt-only source regression)', async () => {
  await page.locator('#pz-pill-create-overlays, [data-testid=pz-pill-create-overlays]').first().click(); await sleep(4000)
  const gate = /available for video and image demos/i.test(await page.innerText('body'))
  if (gate) throw new Error('overlay editor gated off for prompt-only source with an uploaded clip')
  await shot('a4-overlays'); const m = await measure(); if (!m) throw new Error('no player'); await playerShot('pa4')
  return { frame: m.frame, aspect: m.aspect, handles: m.handles.map((h) => h.label) }
})
await step('A5 Overlays: add a design (editor-add-design)', async () => {
  await page.locator('[data-testid=editor-add-design]').first().scrollIntoViewIfNeeded(); await page.locator('[data-testid=editor-add-design]').first().click(); await sleep(1500)
  await shot('a5-add-design')
  const t = (await page.innerText('body')); return { dialog: t.match(/ADD A DESIGN[\s\S]{0,300}/i)?.[0].replace(/\n+/g, ' | ') }
})

await step('A6 pick a recommended design (add on top)', async () => {
  const rec = page.locator('[data-testid^=design-rec-]').first(); const id = await rec.getAttribute('data-testid'); await rec.scrollIntoViewIfNeeded(); await rec.click(); await sleep(2500)
  await shot('a6-design'); await playerShot('pa6')
  return { id, added: (await page.innerText('body')).match(/ADDED TO YOUR VIDEO[\s\S]{0,120}/i)?.[0].replace(/\n+/g, ' | ') }
})
await step('A7 manual edit: drag Headline in the live editor', async () => {
  const m0 = await measure(); const h0 = m0.handles.find((h) => /Headline/.test(h.label)); if (!h0) throw new Error('no headline handle')
  const top = await page.evaluate(() => { const b = document.querySelector('[aria-label="Move Headline"]').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e.getAttribute('aria-label') })
  const box = await page.locator('[aria-label="Move Headline"]').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 - 60, { steps: 8 }); await page.mouse.up(); await sleep(800)
  const m1 = await measure(); const h1 = m1.handles.find((h) => /Headline/.test(h.label))
  advMoved = { dxFrac: +((h1.left - h0.left) / m1.frame.w).toFixed(4), dyFrac: +((h1.top - h0.top) / m1.frame.h).toFixed(4), leftFrac: +(h1.left / m1.frame.w).toFixed(4), topFrac: +(h1.top / m1.frame.h).toFixed(4), topElementBefore: top }
  await shot('a7-edited'); await playerShot('pa7')
  if (Math.abs(h1.left - h0.left) < 5 && Math.abs(h1.top - h0.top) < 5) throw new Error('drag did not move ' + JSON.stringify(advMoved))
  return advMoved
})
await step('A8 layout quality (one-click fixes panel)', async () => {
  const t = await page.evaluate(() => ({ fixes: (document.body.innerText.match(/ONE-CLICK FIXES[\s\S]{0,500}/i) || [''])[0].replace(/\n+/g, ' | ') }))
  const fa = page.locator('[data-testid=fix-all]').first(); const has = await fa.count()
  if (has) { await fa.scrollIntoViewIfNeeded(); await fa.click(); await sleep(1500) }
  await shot('a8-fixes'); const t2 = (document => 0)(0)
  return { ...t, clickedFixAll: !!has, after: (await page.innerText('body')).match(/ONE-CLICK FIXES[\s\S]{0,400}/i)?.[0].replace(/\n+/g, ' | ') }
})
await step('B1 switch to Simple Mode: state shared (video kept)', async () => {
  await page.getByRole('button', { name: /simple mode/i }).click(); await sleep(2000)
  await page.getByRole('button', { name: /^continue/i }).first().click().catch(() => {}); await sleep(1000); await shot('b1-simple')
  return { body: (await page.innerText('body')).slice(0, 400).replace(/\n+/g, ' | ') }
})

await step('B2 Simple step 3: type details (shared state)', async () => {
  await cont(); await page.locator('#guided-headline').waitFor({ timeout: 20000 })
  await page.locator('#guided-headline').fill(TEXT.headline); await page.locator('#guided-offer').fill(TEXT.offer); await page.locator('#guided-cta').fill(TEXT.cta); await sleep(500); await shot('b2-personalize')
  return {}
})
await step('B3 preview: advanced edits (design + dragged headline) survived the mode switch', async () => {
  await page.getByRole('button', { name: /preview my video/i }).click(); await sleep(5000); await shot('b3-preview'); await playerShot('pb3')
  const m = await measure(); if (!m) throw new Error('no player')
  const h = m.handles.find((x) => /Headline/.test(x.label)); const hasDesign = m.handles.some((x) => /Design/.test(x.label))
  const frac = { leftFrac: +(h.left / m.frame.w).toFixed(4), topFrac: +(h.top / m.frame.h).toFixed(4) }
  return { hasDesign, frac, advancedFrac: { leftFrac: advMoved.leftFrac, topFrac: advMoved.topFrac }, outOfFrame: inside(m), texts: m.texts }
})
await step('B4 layout quality check + apply safe fixes', async () => {
  const read = () => page.evaluate(() => ({ status: document.querySelector('[data-testid=layout-quality-bar-status]')?.textContent, score: document.querySelector('[data-testid=layout-quality-bar-score]')?.textContent }))
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded(); const before = await read()
  await page.locator('[data-testid=layout-quality-toggle]').click(); await sleep(800)
  const apply = page.locator('[data-testid=layout-quality-bar-apply-safe]'); const has = await apply.count(); if (has) { await apply.first().click(); await sleep(1500) }
  await shot('b4-quality'); return { before, appliedSafe: !!has, after: await read() }
})
await step('B5 approve', async () => { const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click(); await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 }); return {} })
let dl
await step('B6 create video WITHOUT AI (Render branded video) + download', async () => {
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded(); if (await r.isDisabled()) throw new Error('render disabled')
  await r.click(); await page.locator('[data-testid=finished-video]').waitFor({ timeout: 420000 }); await shot('b6-finished')
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('button', { name: /download video/i }).click()])
  dl = `${OUT}/final-advanced-${CASE}.mp4`; await download.saveAs(dl); return { file: dl, name: download.suggestedFilename(), bytes: fs.statSync(dl).size }
})
fs.writeFileSync(`${OUT}/live-measure-advanced-${CASE}.json`, JSON.stringify({ moved: null, final: await measure().catch(() => null) }, null, 1))
} catch (e) { console.log('ABORT') }
fs.writeFileSync(`${OUT}/journey-advanced-${CASE}.json`, JSON.stringify({ MODE, CASE, steps, log }, null, 1))
console.log(JSON.stringify({ api: log.api.length, ai: log.ai, external: [...new Set(log.external)], pageErrors: log.pageErrors }))
process.exit(0)
