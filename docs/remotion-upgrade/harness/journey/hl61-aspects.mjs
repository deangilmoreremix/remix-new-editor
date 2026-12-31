import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const VARIANT = process.env.VARIANT ?? 'typo-fix'
const ASPECT = process.env.ASPECT ?? '16:9'
const LAYER = process.env.LAYER ?? 'headline' // headline | cta | tagline
const LABEL = { headline: 'Headline', cta: 'Call to action', tagline: 'Tagline' }[LAYER]
const TOKEN = { headline: 'Fast,', cta: 'Zeta', tagline: 'Omega' }[LAYER]
const DRAGTO = process.env.DRAGTO ? Number(process.env.DRAGTO) : null // centre of the layer box as a fraction of the stage height
const MODE='advanced'; const [CASE='short', OUT='o-hl61'] = process.argv.slice(2)
const TEXT = {
  tidy: { name: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100' },
  short: { name: 'The International Association of Certified Heating, Ventilation, and Air Conditioning Contractors of Greater Metro Springfield.', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100' },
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
  const k = parseFloat(player.style.aspectRatio) / fr.width, ar = player.style.aspectRatio
  return { frame: { w: +fr.width.toFixed(1), h: +fr.height.toFixed(1) }, aspect: ar, compScale: +k.toFixed(4), texts, images, handles: [...player.querySelectorAll('div[aria-label^="Move "]')].map((h) => ({ label: h.getAttribute('aria-label'), ...rel(h.getBoundingClientRect()) })) }
})
const playerShot = async (n) => { const h = await page.evaluateHandle(() => { const c = [...document.querySelectorAll('div')].filter((d) => d.style.aspectRatio && d.querySelector('div[aria-label="Move Headline"]')); return c.sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width).pop() }); const el = h.asElement(); if (el) { try { await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: `${OUT}/${n}.png` }) } catch { /* re-rendered while shooting: evidence only */ } } }
const inside = (m) => m.texts.filter((t) => t.left < -0.5 || t.top < -0.5 || t.right > m.frame.w + 0.5 || t.bottom > m.frame.h + 0.5)
const cont = () => page.getByRole('button', { name: /^continue/i }).click()
let advMoved
const results = []
const check = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail !== undefined ? JSON.stringify(detail).slice(0, 300) : '') }
const pos = async (label) => { const b = await page.locator(`[aria-label="Move ${label}"]`).first().boundingBox(); const m = await measure(); return { box: b, frame: m.frame, h: m.handles.find((x) => x.label === `Move ${label}`) } }
const frac = async (label) => {
  const m = await measure(); const h = m.handles.find((x) => x.label === `Move ${label}`); if (!h) return null
  // the ink: the union of the player's text rects whose centre lies inside the layer's box (falls back to the box)
  const inside = m.texts.filter((t) => { const cx = (t.left + t.right) / 2, cy = (t.top + t.bottom) / 2; return cx >= h.left - 2 && cx <= h.right + 2 && cy >= h.top - 2 && cy <= h.bottom + 2 })
  const l = inside.length ? Math.min(...inside.map((t) => t.left)) : h.left, r = inside.length ? Math.max(...inside.map((t) => t.right)) : h.right
  const t = inside.length ? Math.min(...inside.map((x) => x.top)) : h.top, b = inside.length ? Math.max(...inside.map((x) => x.bottom)) : h.bottom
  return { l: l / m.frame.w, r: r / m.frame.w, t: t / m.frame.h, b: b / m.frame.h, cx: (l + r) / 2 / m.frame.w, cy: (t + b) / 2 / m.frame.h, w: (r - l) / m.frame.w, ink: inside.length }
}
const tid = (id) => page.locator(`[data-testid="${id}"]`).first()
const click = async (id) => { const l = tid(id); await l.scrollIntoViewIfNeeded(); await l.click(); await sleep(500) }
try {
await step('open production modal + Advanced Editing', async () => {
  await page.addInitScript(() => { localStorage.setItem('smartvideo.bgRemoval.auto', '0') })
  await page.goto(`${BASE}/journey.html`, { waitUntil: 'load', timeout: 120000 })
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
  await page.evaluate(() => window.__journeyOpen()); await page.getByLabel('Business name').waitFor()
  await page.getByRole('button', { name: /advanced editing/i }).click(); await sleep(1500)
})
await step('client + assets + source video + Overlays editor', async () => {
  await page.locator('#find-my-brand-url, [data-testid=find-my-brand-url]').first().fill('https://acme-plumbing.example')
  await page.locator('#find-my-brand-submit, [data-testid=find-my-brand-submit]').first().click(); await sleep(5000)
  await page.locator('#pz-tab-assets, [data-testid=pz-tab-assets]').first().click(); await sleep(1000)
  await page.locator('#pz-tab-create, [data-testid=pz-tab-create]').first().click(); await sleep(1200)
  await page.locator('#pz-pill-create-video, [data-testid=pz-pill-create-video]').first().click(); await sleep(800)
  await page.getByText('Upload', { exact: true }).first().click(); await sleep(400)
  await page.setInputFiles('#guided-video-upload', FX + '/source-click.mp4'); await sleep(4000)
  await page.locator('#pz-pill-create-overlays, [data-testid=pz-pill-create-overlays]').first().click(); await sleep(4000)
  const m = await measure(); if (!m) throw new Error('no player'); await shot('0-overlays'); return { frame: m.frame, handles: m.handles.map((h) => h.label) }
})

const sel = async (labels) => { for (let i = 0; i < labels.length; i += 1) { const row = page.locator(`[aria-label="Select ${labels[i]}"]`).first(); await row.scrollIntoViewIfNeeded(); await row.click(); await sleep(250) } await sleep(400) }
const SIMPLE_TEXT = 'Zeta one now, Zeta two today, Zeta three here, Zeta four tonight and Zeta five for a long, long line of words that wraps onto several lines'
const HEAD3 = process.env.HEAD3 ?? { headline: 'Fast, friendly repairs\nCall us today\nBook this week', cta: SIMPLE_TEXT, tagline: SIMPLE_TEXT.replace(/Zeta/g, 'Omega') }[LAYER]
// every drawn text row inside the player: comp-px rect + computed font
const rows = () => page.evaluate(() => {
  const cands = [...document.querySelectorAll('div')].filter((d) => d.style.aspectRatio && d.querySelector('div[aria-label="Move Headline"]'))
  const player = cands.sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width).pop(); const fr = player.getBoundingClientRect(); const k = parseFloat(player.style.aspectRatio) / fr.width
  const out = []; const walker = document.createTreeWalker(player, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim(); if (!t || /^Your video|add your text/.test(t)) continue
    const range = document.createRange(); range.selectNodeContents(n); const rs = [...range.getClientRects()].filter((r) => r.width > 0)
    if (!rs.length) continue; const cs = getComputedStyle(n.parentElement)
    out.push({ text: t.slice(0, 40), l: +((Math.min(...rs.map((r) => r.left)) - fr.left) * k).toFixed(1), r: +((Math.max(...rs.map((r) => r.right)) - fr.left) * k).toFixed(1), t: +((Math.min(...rs.map((r) => r.top)) - fr.top) * k).toFixed(1), b: +((Math.max(...rs.map((r) => r.bottom)) - fr.top) * k).toFixed(1), fs: parseFloat(cs.fontSize) , fw: cs.fontWeight, st: cs.fontStyle, mt: cs.marginTop })
  }
  return { frameW: fr.width, k, out }
})
const setTypo = async (weight, italic, para) => {
  await page.locator('[data-testid="typo-weight"]').scrollIntoViewIfNeeded()
  await page.locator('[data-testid="typo-weight"]').selectOption(weight === null ? '' : String(weight)); await sleep(400)
  const it = page.locator('[data-testid="typo-italic"]'); if ((await it.isChecked()) !== italic) { italic ? await it.check() : await it.uncheck() } await sleep(400)
  const slider = page.locator('[data-testid="typo-paragraph-spacing"]'); await slider.scrollIntoViewIfNeeded()
  await slider.evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }, para); await sleep(900)
}
const chain = () => page.evaluate((TOKEN) => {
  const cands = [...document.querySelectorAll('div')].filter((d) => d.style.aspectRatio && d.querySelector('div[aria-label="Move Headline"]'))
  const player = cands.sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width).pop(); const fr = player.getBoundingClientRect(); const k = parseFloat(player.style.aspectRatio) / fr.width
  const w = document.createTreeWalker(player, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.textContent.trim().startsWith(TOKEN.replace(',',''))) break
  const out = []; for (let e = n && n.parentElement; e && e !== player.parentElement; e = e.parentElement) { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); out.push({ tag: e.tagName, al: e.getAttribute('aria-label'), top: +((r.top - fr.top) * k).toFixed(1), h: +(r.height * k).toFixed(1), fs: cs.fontSize, lh: cs.lineHeight, ff: cs.fontFamily.slice(0, 30), tr: cs.transform.slice(0, 40), mt: cs.marginTop, pt: cs.paddingTop }) }
  return out
}, TOKEN)
const R = globalThis.__R = {}; const R0 = R
const LAYER_WORDS = new Set(HEAD3.split(/\s+/))
const readGate = () => page.evaluate(() => ({ status: document.querySelector('[data-testid=layout-quality-bar-status]')?.textContent, score: document.querySelector('[data-testid=layout-quality-bar-score]')?.textContent, issues: [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => ({ code: li.getAttribute('data-code'), sev: li.getAttribute('data-severity'), text: li.innerText.replace(/\n+/g, ' / ').slice(0, 140) })) }))
if (LAYER === 'headline') await step('headline 3 paragraphs (+ typography when VARIANT=typo) in the Overlays editor', async () => {
  { const show = page.locator(`[aria-label="Show ${LABEL}"]`); if (await show.count()) { await show.first().click(); await sleep(500) } }
  await sel([LABEL])
  const ta = page.locator('textarea').first(); await ta.scrollIntoViewIfNeeded(); await ta.fill(HEAD3); await sleep(900)
  if (VARIANT !== 'base') await setTypo(900, true, 0.8)
  if (DRAGTO !== null) { const st = await page.locator('[aria-label="Video overlay stage"]').boundingBox(); const box = await page.locator(`[aria-label="Move ${LABEL}"]`).boundingBox(); const cx = box.x + box.width / 2, cy = box.y + box.height / 2; await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, st.y + st.height * DRAGTO, { steps: 12 }); await page.mouse.up(); await sleep(900); R.dragged = (await measure()).handles.filter((h) => h.label === `Move ${LABEL}`) }
  R.editor = await rows(); R.editorChain = await chain(); R.editorStageW = await page.evaluate(() => { const e = document.querySelector('[aria-label="Video overlay stage"]'); const r = e.getBoundingClientRect(); const t = [...document.querySelectorAll('div[aria-label="Move Headline"]')][0].getBoundingClientRect(); return { stageW: r.width, stageH: r.height, headlineBoxTop: t.top - r.top, headlineBoxH: t.height, headlineBoxLeft: t.left - r.left } }); await shot('editor')
  return R.editor.out.map((o) => [o.text.slice(0, 12), o.l, o.r, o.fs])
})
await step('Simple Mode, Step 3, Step 4 preview', async () => {
  await page.getByRole('button', { name: /simple mode/i }).click(); await sleep(2000)
  for (let i = 0; i < 5; i += 1) { if (await page.getByRole('button', { name: /preview my video/i }).count()) break; const c = page.getByRole('button', { name: /^continue/i }); if (await c.count()) { await c.first().click(); await sleep(1500) } else await sleep(1000) }
  if (LAYER !== 'headline') {
    const layoutId = LAYER === 'cta' ? 'special-offer' : 'service-promotion'; const field = LAYER === 'cta' ? '#guided-cta' : '#guided-tagline'
    const thumb = page.locator(`[data-testid="layout-thumb-${layoutId}"]`); await thumb.scrollIntoViewIfNeeded(); await thumb.click(); await sleep(1500)
    const f = page.locator(field); await f.scrollIntoViewIfNeeded(); await f.fill(HEAD3); await sleep(800)
  }
  R.step3Headline = await page.locator('#guided-headline').inputValue().catch(() => '')
  await page.getByRole('button', { name: /preview my video/i }).click(); await sleep(6000)
  if (ASPECT !== '16:9') { await page.locator('#guided-aspect').scrollIntoViewIfNeeded(); await page.locator('#guided-aspect').selectOption(ASPECT); await sleep(3500) }
  R.step4 = await rows(); R.step4Chain = await chain(); R.step4Handles = (await measure()).handles; await shot('step4'); await playerShot('step4-player')
  R.gateBefore = await readGate(); return { step3Headline: R.step3Headline, gate: R.gateBefore, rows: R.step4.out.map((o) => [o.text.slice(0, 12), o.l, o.r, o.t, o.b, o.fs]) }
})
await step('open the layout-quality panel', async () => {
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  if (!(await page.locator('[data-testid=layout-quality-panel]').count())) { await page.locator('[data-testid=layout-quality-toggle]').click(); await sleep(800) }
  R.gatePanel = await readGate(); R.gatePanelText = (await page.locator('[data-testid=layout-quality-panel]').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(0, 1800)
  await shot('gate'); return R.gatePanel
})
if (VARIANT === 'typo-fix') await step('Apply all safe corrections, then read the drawn text again', async () => {
  const apply = page.locator('[data-testid=layout-quality-bar-apply-safe], [data-testid=layout-quality-apply-safe]').first(); R.applyCount = await apply.count()
  if (R.applyCount) { await apply.scrollIntoViewIfNeeded(); await apply.click(); await sleep(2500) }
  R.step4After = await rows(); R.step4AfterHandles = (await measure()).handles; R.gateAfter = await readGate(); await shot('step4-after-fix'); await playerShot('step4-after-fix-player')
  return { applyCount: R.applyCount, gate: R.gateAfter, rows: R.step4After.out.filter((o) => LAYER_WORDS.has(o.text)).map((o) => [o.text, o.l, o.r, o.t, o.b, o.fs]) }
})
if (process.env.STOP) { fs.writeFileSync(`${OUT}/rows.json`, JSON.stringify(R, null, 1)); console.log('STOPPED'); process.exit(0) }
await step('approve and render (Render anyway when the gate stops it)', async () => {
  const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click(); await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 })
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded(); await r.click(); await sleep(2500)
  const any = page.getByRole('button', { name: /render anyway/i }); R.gateStopped = (await any.count()) > 0
  if (R.gateStopped) { R.gateStopText = (await page.innerText('body')).match(/layout problem[\s\S]{0,300}/i)?.[0].replace(/\n+/g, ' | '); await shot('gate-stop'); await any.first().click() }
  await page.locator('[data-testid=finished-video]').waitFor({ timeout: 420000 })
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /download video/i }).click()])
  const dl = `${OUT}/export.mp4`; await download.saveAs(dl); R.file = dl; return { gateStopped: R.gateStopped, bytes: fs.statSync(dl).size }
})
fs.writeFileSync(`${OUT}/rows.json`, JSON.stringify(R, null, 1))
} catch (e) { console.log('ABORT', e.message); fs.writeFileSync(`${OUT}/rows.json`, JSON.stringify(globalThis.__R, null, 1)) }
console.log(JSON.stringify({ ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
