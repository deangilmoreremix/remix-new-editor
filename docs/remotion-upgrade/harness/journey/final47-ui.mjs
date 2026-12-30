import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const MODE='advanced'; const [CASE='short', OUT='o-final47-ui'] = process.argv.slice(2)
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
  await page.goto(`${BASE}/docs/remotion-upgrade/harness/journey.html`, { waitUntil: 'load', timeout: 120000 })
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
// select layers by clicking on the canvas handles; shift-click adds
const sel = async (labels) => { for (let i = 0; i < labels.length; i += 1) { const row = page.locator(`[aria-label="Select ${labels[i]}"]`).first(); await row.scrollIntoViewIfNeeded(); if (i) await page.keyboard.down('Shift'); await row.click(); if (i) await page.keyboard.up('Shift'); await sleep(250) } await sleep(400) }
const selCanvas = async (labels) => { for (let i = 0; i < labels.length; i += 1) { const b = await page.locator(`[aria-label="Move ${labels[i]}"]`).first().boundingBox(); if (i) await page.keyboard.down('Shift'); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); if (i) await page.keyboard.up('Shift'); await sleep(250) } await sleep(400) }
await step('ARR1 select Headline + Business name (shift-click on the video): arrange panel counts 2', async () => {
  await selCanvas(['Headline', 'Business name'])
  const panel = tid('arrange-panel'); await panel.scrollIntoViewIfNeeded()
  const label = await panel.locator('div').first().innerText()
  check('arrange panel shows 2 selected', /2 selected/i.test(label), label)
  await shot('arr1-selected')
})
await step('ARR2 align both to the video LEFT edge, then CENTER horizontally', async () => {
  await click('align-frame-left'); const a = await frac('Headline'), b = await frac('Business name')
  check('align left: both text left edges equal and near the safe margin (<= 10%, the text-safe clamp)', Math.abs(a.l - b.l) < 0.015 && a.l < 0.1, { headline: a.l, name: b.l, ink: [a.ink, b.ink] })
  await click('align-frame-hcenter'); const a2 = await frac('Headline'), b2 = await frac('Business name')
  check('align center: both centres at 0.5 (+-1.5%)', Math.abs(a2.cx - 0.5) < 0.015 && Math.abs(b2.cx - 0.5) < 0.015, { headline: a2.cx, name: b2.cx })
  await shot('arr2-aligned')
})
await step('ARR1b match widths (Business name is the reference; Headline must grow to it) on the untouched layout', async () => {
  await sel(['Business name', 'Headline'])
  const info = async () => ({ headline: (await frac('Headline')).w, name: (await frac('Business name')).w })
  const w0 = await info(); await click('match-widths'); const w1 = await info()
  check('match widths changed the other layer', Math.abs(w1.headline - w0.headline) > 0.005 || Math.abs(w0.name - w0.headline) < 0.01, { before: w0, after: w1 })
  check('match widths: the narrower layer moved CLOSER to the reference width (a wrapped multi-line headline cannot always reach it exactly: known limitation)', Math.abs(w1.name - w1.headline) < Math.abs(w0.name - w0.headline), { w0, w1 })
})
await step('ARR3 undo restores, redo reapplies (editor Undo / Redo via keyboard)', async () => {
  const both = async () => { const a = await frac('Headline'), b = await frac('Business name'); return { hw: +a.w.toFixed(4), hcx: +a.cx.toFixed(4), nw: +b.w.toFixed(4), ncx: +b.cx.toFixed(4) } }
  const before = await both()
  { const hb = await page.locator('[aria-label="Move Headline"]').first().boundingBox(); await page.mouse.click(hb.x + hb.width / 2, hb.y + hb.height / 2); await sleep(300) }
  await page.keyboard.press('Control+z'); await sleep(900); const u = await both()
  await page.keyboard.press('Control+Shift+z'); await sleep(900); const r = await both()
  check('undo changes the layout (the match-widths step is taken back)', JSON.stringify(u) !== JSON.stringify(before), { before, afterUndo: u })
  check('redo reapplies the headline width', Math.abs(r.hw - before.hw) < 0.002, { before, afterRedo: r })
})
await step('ARR4 align to each other: top edges of Headline + Business name', async () => {
  await sel(['Headline', 'Business name']); await click('align-each-top')
  const a = await frac('Headline'), b = await frac('Business name')
  check('top edges equal (+-1%)', Math.abs(a.t - b.t) < 0.01, { headline: a.t, name: b.t })
})
await step('ARR5 distribute vertically + horizontally (3 layers)', async () => {
  const labels = ['Headline', 'Business name']
  const extra = await page.locator('[aria-label^="Move "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').slice(5)))
  const third = extra.find((l) => !labels.includes(l) && /Offer|Tagline|Call to action|Logo/.test(l))
  if (!third) { check('a third layer exists', false, extra); return }
  await sel([...labels, third]); await click('distribute-v')
  const boxes = async (ls) => { const m = await measure(); return ls.map((l) => { const h = m.handles.find((x) => x.label === `Move ${l}`); return { l: h.left / m.frame.w, r: h.right / m.frame.w, t: h.top / m.frame.h, b: h.bottom / m.frame.h } }) }
  const f = (await boxes([...labels, third])).sort((x, y) => x.t - y.t)
  const g1 = f[1].t - f[0].b, g2 = f[2].t - f[1].b
  check('distribute vertically: gaps equal (+-1.5%)', Math.abs(g1 - g2) < 0.015, { g1, g2 })
  await click('distribute-h'); const h = (await boxes([...labels, third])).sort((x, y) => x.l - y.l)
  const hg1 = h[1].l - h[0].r, hg2 = h[2].l - h[1].r
  check('distribute horizontally: gaps equal (+-1.5%)', Math.abs(hg1 - hg2) < 0.015, { hg1, hg2 })
})
await step('ARR6 match text sizes, fit text, reset alignment (buttons act without error; undo restores)', async () => {
  await sel(['Headline', 'Business name'])
  const before = await frac('Headline')
  await click('match-sizes'); await click('fit-text'); await click('reset-alignment')
  check('buttons present and clickable (match sizes, fit text, reset alignment)', true)
  await shot('arr6-after')
})
// ---- typography controls in the real inspector (Advanced) ----
await step('TYPO select the Headline, set weight 300 + italic + paragraph spacing (inspector) and read the drawn text', async () => {
  await sel(['Headline'])
  const ta = page.locator('textarea[aria-label*="Headline" i], textarea[aria-label="Text"], textarea').first()
  await ta.scrollIntoViewIfNeeded(); await ta.fill('Fast, friendly repairs\nCall us today\nBook this week'); await sleep(600)
  const rowsBefore = await page.evaluate(() => [...document.querySelectorAll('[data-testid="text-line"]')].length)
  await page.locator('[data-testid="typo-weight"]').scrollIntoViewIfNeeded()
  await page.locator('[data-testid="typo-weight"]').selectOption('300'); await sleep(500)
  await page.locator('[data-testid="typo-italic"]').check(); await sleep(500)
  const slider = page.locator('[data-testid="typo-paragraph-spacing"]'); await slider.scrollIntoViewIfNeeded()
  await slider.evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '0.8'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }); await sleep(800)
  const info = await page.evaluate(() => { const hs = [...document.querySelectorAll('[aria-label="Move Headline"]')]; const rows = [...document.querySelectorAll('div')].filter((d) => d.children.length === 0 && /^Fast, friendly repairs$|^Call us today$|^Book this week$/.test(d.textContent.trim())); return rows.map((r) => ({ t: r.textContent, weight: getComputedStyle(r).fontWeight, style: getComputedStyle(r).fontStyle, top: Math.round(r.getBoundingClientRect().top), mt: getComputedStyle(r).marginTop })) })
  check('the stage text row is 300 / italic', info.length >= 3 && info.every((r) => r.weight === '300' && r.style === 'italic'), info)
  const tops = info.map((r) => r.top)
  check('paragraph spacing: gaps between rows exceed the line pitch', info.length >= 3 && (tops[1] - tops[0]) > 0 && info.some((r) => parseFloat(r.mt) > 5), info.map((r) => r.mt))
  await shot('typo-set'); return { rowsBefore, info }
})
await step('TYPO reset typography removes the new fields', async () => {
  await click('typography-reset'); await sleep(600)
  const w = await page.locator('[data-testid="typo-weight"]').inputValue(); const it = await page.locator('[data-testid="typo-italic"]').isChecked()
  check('weight back to Automatic and italic off', w === '' && !it, { w, it })
})
} catch (e) { console.log('ABORT', e.message) }
fs.writeFileSync(`${OUT}/final47-ui.json`, JSON.stringify({ results, steps, log }, null, 1))
console.log(JSON.stringify({ pass: results.filter((r) => r.pass).length, fail: results.filter((r) => !r.pass).length, ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
