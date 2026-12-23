import { launch, sleep, BASE, FX } from '../journey/common.mjs'
import fs from 'node:fs'
const MODE='advanced-render'; const [CASE='short', OUT='o-adv-render', OPTS_JSON='{}'] = process.argv.slice(2); const OPTS = JSON.parse(OPTS_JSON) // OPTS: {res:'720p'|'1080p'|'source', fps:24|30|60, format:'auto'|'mp4'|'webm', quality:'low'|...|'default', tag}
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
let advMoved, dl, cancelled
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
await step('A7 Advanced "Render and download (no AI)" panel is present under the overlay editor', async () => {
  const p = page.locator('[data-testid=adv-render]'); await p.scrollIntoViewIfNeeded(); await sleep(800)
  await shot('a7-adv-render-panel')
  return { text: (await p.innerText()).slice(0, 400).replace(/\n+/g, ' | ') }
})
await step('A8 choose export settings in the UI', async () => {
  const out = {}
  if (OPTS.res) { await page.locator(`[data-testid=export-res-${OPTS.res}]`).click(); out.res = OPTS.res }
  if (OPTS.fps) { await page.locator(`[data-testid=export-fps-${OPTS.fps}]`).click(); out.fps = OPTS.fps }
  if (OPTS.format) { const b = page.locator(`[data-testid=export-format-${OPTS.format}]`); out.formatDisabled = await b.isDisabled(); if (!out.formatDisabled) await b.click(); out.format = OPTS.format }
  if (OPTS.quality) { await page.locator('[data-testid=export-quality]').selectOption(OPTS.quality); out.quality = OPTS.quality }
  await sleep(500); out.sizeNote = await page.locator('[data-testid=export-size-note]').innerText(); out.formatNote = await page.locator('[data-testid=export-format-unsupported]').innerText().catch(() => null)
  out.prefs = await page.evaluate(() => localStorage.getItem('smartvideo.exportPrefs.v1'))
  await shot('a8-settings'); return out
})
if (OPTS.cancel) {
  await step('A9 start a render, watch progress, press Cancel', async () => {
    const downloads = []; page.on('download', (d) => downloads.push(d.suggestedFilename()))
    const rights0 = page.locator('[data-testid=adv-rights-confirm] input'); if (await rights0.count()) await rights0.check()
    await page.locator('[data-testid=adv-render-download]').click()
    await page.locator('[data-testid=adv-render-progress]').waitFor({ timeout: 60000 }); await sleep(2500)
    const pct = await page.locator('[role=progressbar]').first().getAttribute('aria-valuenow'); await shot('a9-progress')
    await page.locator('[data-testid=adv-render-cancel]').click(); await sleep(2500)
    await sleep(4000); await shot('a9-after-cancel')
    const finished = ((await page.innerText('body')).includes('Your Personalized Content Is Ready') ? 1 : 0) + downloads.length
    const btnEnabled = await page.locator('[data-testid=adv-render-download]').isEnabled()
    cancelled = { progressAtCancel: pct, finishedVideoShownOrDownloaded: finished, downloads, renderButtonEnabledAgain: btnEnabled }
    if (finished) throw new Error('cancelled render still produced a video'); return cancelled
  })
} else {
  await step('A9 Render and download video (no AI) from Advanced Mode, with progress', async () => {
    const rights = page.locator('[data-testid=adv-rights-confirm] input'); if (await rights.count()) await rights.check()
    const b = page.locator('[data-testid=adv-render-download]'); await b.scrollIntoViewIfNeeded(); if (await b.isDisabled()) throw new Error('render disabled: ' + (await page.locator('[data-testid=adv-render]').innerText()).slice(-300))
    const downloadP = page.waitForEvent('download', { timeout: 420000 })
    await b.click()
    const progress = await page.locator('[data-testid=adv-render-progress]').waitFor({ timeout: 30000 }).then(() => true).catch(() => false)
    let pctSeen = null; if (progress) { await sleep(800); pctSeen = await page.locator('[role=progressbar]').first().getAttribute('aria-valuenow').catch(() => null); await shot('a9-progress') }
    const download = await downloadP
    await page.getByText('Your Personalized Content Is Ready').waitFor({ timeout: 60000 }); await sleep(1500); await shot('a9-finished')
    steps.push({ step: 'A9b progress shown inside the Advanced editor while rendering', ok: progress, pctSeen })
    dl = `${OUT}/final-advanced-render${OPTS.tag ? '-' + OPTS.tag : ''}.${(download.suggestedFilename().split('.').pop())}`; await download.saveAs(dl)
    return { file: dl, name: download.suggestedFilename(), bytes: fs.statSync(dl).size }
  })
}
} catch (e) { console.log('ABORT', e.message) }
fs.writeFileSync(`${OUT}/journey-advrender${OPTS.tag ? '-' + OPTS.tag : ''}.json`, JSON.stringify({ MODE, CASE, OPTS, steps, cancelled, log }, null, 1))
console.log(JSON.stringify({ api: log.api.length, ai: log.ai, external: [...new Set(log.external)], pageErrors: log.pageErrors }))
process.exit(0)
