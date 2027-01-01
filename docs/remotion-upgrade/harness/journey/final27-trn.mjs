import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const [TRN = 'flip-2d', OUT = 'out'] = process.argv.slice(2); const MODE = 'simple', CASE = 'short'
// final27: the real Personalization modal (Simple Mode step 4): opening scene, Scene transition selector (Timing tab), live preview, MP4 render and download. Usage: BASE=http://127.0.0.1:<port> CHROMIUM_PATH=... node final27-trn.mjs <flip-2d|cube-2d> <outDir>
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


const fps = 30
let introLen = 0, D = 15
await step('T1 opening scene: pick the first scene card in "Opening and closing scenes"', async () => {
  const gal = page.locator('[data-testid=scene-designs]'); await gal.scrollIntoViewIfNeeded()
  const cards = gal.locator('button[aria-label][aria-pressed]'); const n = await cards.count()
  const names = []; for (let i = 0; i < Math.min(n, 8); i++) names.push(await cards.nth(i).getAttribute('aria-label'))
  // a card that is not "None": the first one whose label is a design name
  const pick = gal.locator('button[aria-label="Logo Burst"][aria-pressed]').first(); const name = await pick.getAttribute('aria-label'); await pick.click(); await sleep(2500); await shot('t1-scene')
  return { cards: n, names, picked: name }
})
await step('T2 select a layer, Timing tab, Scene transition style = ' + TRN, async () => {
  await page.locator('[data-testid=editor-scrubber]').scrollIntoViewIfNeeded()
  const h = page.locator('div[aria-label="Move Headline"]').first(); await h.scrollIntoViewIfNeeded()
  // the headline is under the opening scene at frame 0: seek to the video first so the layer can be selected
  await page.evaluate(() => window.__pz.seek(0)); await sleep(500)
  const lay = page.locator('[data-testid=layer-row], [data-testid^=layer-row-]').first()
  await h.click({ force: true }).catch(() => {}); await sleep(600)
  let tab = page.locator('[data-testid=inspector-tab-timing]'); if (!(await tab.count())) { await page.locator('[data-testid=editor-layers] button, [data-testid^=layer-]').first().click().catch(() => {}); await sleep(500); tab = page.locator('[data-testid=inspector-tab-timing]') }
  await tab.click(); await sleep(400)
  const sel = page.locator('select[aria-label="Scene transition style"]'); await sel.scrollIntoViewIfNeeded()
  await sel.selectOption(TRN); await sleep(800); await shot('t2-selector')
  const frames = page.locator('input[aria-label="Scene transition frames"]'); D = Number(await frames.inputValue())
  return { style: await sel.inputValue(), frames: D, saved: await page.evaluate(() => document.body.innerText.match(/Scene transition[\s\S]{0,60}/)?.[0].replace(/\n+/g, ' | ')) }
})
const scrubber = () => page.locator('[data-testid=editor-scrubber]')
// Exact frame: click near it with the mouse, then step with the keyboard (ArrowLeft / ArrowRight) until the slider holds that frame.
const scrubFrame = async (frame) => {
  const sl = scrubber(); await sl.scrollIntoViewIfNeeded()
  const max = Number(await sl.getAttribute('max')); const sc = await sl.boundingBox()
  await page.mouse.click(sc.x + sc.width * (frame / max), sc.y + sc.height / 2)
  for (let i = 0; i < 40; i++) { const v = Number(await sl.inputValue()); if (v === frame) break; await page.keyboard.press(v < frame ? 'ArrowRight' : 'ArrowLeft') }
  await sleep(1200)
  return Number(await sl.inputValue())
}
await step('T3 play the preview (real Play button), then pause', async () => {
  await scrubFrame(0)
  const label0 = await page.locator('[data-testid=editor-play]').getAttribute('aria-label')
  await page.locator('[data-testid=editor-play]').click(); await sleep(2500)
  const label1 = await page.locator('[data-testid=editor-play]').getAttribute('aria-label')
  const f1 = Number(await scrubber().inputValue())
  await page.locator('[data-testid=editor-play]').click(); await sleep(400)
  const label2 = await page.locator('[data-testid=editor-play]').getAttribute('aria-label')
  // length of the opening scene: the editor says "your video starts at X s" while the player is inside it
  await scrubFrame(5)
  const txt = await page.innerText('body'); const m = txt.match(/your video starts at ([\d.]+)s/)
  introLen = m ? Math.round(Number(m[1]) * fps) : 0
  return { buttonBefore: label0, buttonWhilePlaying: label1, buttonAfter: label2, scrubberFrameAfter2_5s: f1, advanced: f1 > 20, introLen, transitionFrames: D }
})
const shots = {}
await step('T4 preview frames before / 25% / mid / 75% / after the transition (live Player)', async () => {
  if (!introLen) throw new Error('could not read the opening scene length')
  const at = { before: introLen - 3, q1: introLen + Math.round(D * 0.25), mid: introLen + Math.round(D / 2), q3: introLen + Math.round(D * 0.75), after: introLen + D + 6 }
  // Editor chrome only (drag handles, selection box, safe-area outline) is hidden for the pictures; the composition itself is untouched.
  await page.addStyleTag({ content: 'div[aria-label^="Move "], [data-testid*="handle"], [data-testid*="selection"] { visibility: hidden !important }' })
  for (const [k, f] of Object.entries(at)) {
    const got = await scrubFrame(f); await sleep(1500)
    const h = await page.evaluateHandle(() => [...document.querySelectorAll('div')].filter((d) => d.style.aspectRatio && /1920/.test(d.style.aspectRatio) && d.getBoundingClientRect().width > 300).sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0])
    const el = h.asElement(); await el.scrollIntoViewIfNeeded(); await sleep(300); const box = await el.boundingBox()
    await el.screenshot({ path: `${OUT}/preview-${TRN}-${k}.png` }); shots[k] = { frame: f, scrubberFrame: got, w: Math.round(box.width), h: Math.round(box.height) }
  }
  return shots
})
let dl
await step('T5 export MP4 through the real Render button (Export settings: MP4, 720p) and download', async () => {
  await page.locator('[data-testid=export-format-mp4]').scrollIntoViewIfNeeded().catch(() => {})
  if (await page.locator('[data-testid=export-format-mp4]').count()) await page.locator('[data-testid=export-format-mp4]').click()
  if (await page.locator('[data-testid=export-res-720p]').count()) await page.locator('[data-testid=export-res-720p]').click()
  { const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click(); await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 }) }
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded()
  if (await r.isDisabled()) throw new Error('render disabled: ' + await r.getAttribute('title'))
  await r.click()
  await page.locator('[data-testid=finished-video]').waitFor({ timeout: 480000 })
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /download video/i }).click()])
  dl = `${OUT}/final-${TRN}.mp4`; await download.saveAs(dl)
  return { file: dl, name: download.suggestedFilename(), bytes: fs.statSync(dl).size }
})
fs.writeFileSync(`${OUT}/trn-${TRN}.json`, JSON.stringify({ TRN, introLen, D, fps, shots, steps, log }, null, 1))
} catch (e) { console.log('ABORT', e.message) }
console.log(JSON.stringify({ api: log.api.length, ai: log.ai, external: [...new Set(log.external)], pageErrors: log.pageErrors }))
process.exit(0)
