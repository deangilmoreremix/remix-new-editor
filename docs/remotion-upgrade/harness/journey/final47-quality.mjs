import { launch, sleep, BASE, FX } from './common.mjs'
import fs from 'node:fs'
const [MODE='simple', CASE='short', OUT='out'] = process.argv.slice(2)
const TEXT = {
  short: { name: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100' },
  long: { name: 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield', headline: 'Reliable comfort for every home and every season of the year, installed by certified local technicians', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' },
  rtl: { name: 'سباكة النور للخدمات المنزلية', headline: 'إصلاحات سريعة وموثوقة لمنزلك', offer: 'خصم ٢٠٪ هذا الأسبوع', cta: 'اتصل بنا اليوم' },
}[CASE]
if (process.env.HEADLINE) TEXT.headline = process.env.HEADLINE.repeat(Number(process.env.REPEAT ?? 1))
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

const scrubTo = async (f) => { await page.locator('[data-testid=editor-scrubber]').scrollIntoViewIfNeeded(); const sc = await page.locator('[data-testid=editor-scrubber]').boundingBox(); await page.mouse.click(sc.x + sc.width * f, sc.y + sc.height / 2); await sleep(1500) }
const panel = async () => {
  await page.locator('[data-testid=layout-quality-bar]').scrollIntoViewIfNeeded()
  if (!(await page.locator('[data-testid=layout-quality-panel]').count())) { await page.locator('[data-testid=layout-quality-toggle]').click(); await sleep(700) }
  return page.evaluate(() => ({
    score: document.querySelector('[data-testid=layout-quality-score]')?.getAttribute('data-score'), band: document.querySelector('[data-testid=layout-quality-score]')?.getAttribute('data-band'),
    status: document.querySelector('[data-testid=layout-quality-status]')?.getAttribute('data-status'), blocks: !!document.querySelector('[data-testid=layout-quality-blocks]'),
    applyAll: !!document.querySelector('[data-testid=layout-quality-apply-safe]'),
    issues: [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => ({ code: li.getAttribute('data-code'), severity: li.getAttribute('data-severity'), badge: li.querySelector('span')?.innerText, help: !!li.querySelector('[data-testid=layout-quality-help]'), applyBtn: !!li.querySelector('[data-testid=layout-quality-fix-issue],[data-testid=layout-quality-fix]'), msg: li.innerText.replace(/\n+/g, ' ').slice(0, 110) })),
  }))
}
await step('S1 panel on the untouched preview', async () => panel())
await step('S2 panel after the long headline', async () => { await sleep(1500); const p = await panel(); await shot('S2-panel'); return p })
await step('S2b score, per-issue Apply correction, Apply all safe corrections, REVIEW of the automatic changes, Undo', async () => {
  const p0 = await panel()
  const scoreOf = () => page.evaluate(() => Number(document.querySelector('[data-testid=layout-quality-score]')?.getAttribute('data-score') ?? NaN))
  const s0 = await scoreOf()
  const issueRows = await page.evaluate(() => [...document.querySelectorAll('[data-testid=layout-quality-issues] li')].map((li) => ({ code: li.getAttribute('data-code'), severity: li.getAttribute('data-severity'), layerHint: li.innerText.slice(0, 90).replace(/\n+/g, ' / '), why: !!li.querySelector('[data-testid=layout-quality-help]'), apply: !!li.querySelector('[data-testid=layout-quality-fix-issue],[data-testid=layout-quality-fix]') })))
  await shot('S2b-before')
  const applyBtn = page.locator('[data-testid=layout-quality-apply-safe]').first()
  const hasApply = await applyBtn.count()
  let review = null, s1 = null, undone = null
  if (hasApply) {
    await applyBtn.scrollIntoViewIfNeeded(); await applyBtn.click(); await sleep(2500)
    s1 = await scoreOf()
    const rv = page.locator('[data-testid=layout-change-review]')
    const n = await rv.count()
    review = { shown: n > 0, items: n ? await page.locator('[data-testid=layout-change-item]').allInnerTexts() : [] }
    if (n) { await rv.scrollIntoViewIfNeeded(); await rv.screenshot({ path: `${OUT}/S2b-review.png` }) }
    await shot('S2b-after')
    if (n) { await page.locator('[data-testid=layout-change-undo]').click(); await sleep(1500); undone = { score: await scoreOf(), reviewGone: (await page.locator('[data-testid=layout-change-review]').count()) === 0 } }
  }
  return { scoreBefore: s0, scoreAfterApplyAll: s1, hasApplyAll: !!hasApply, issueRows, review, afterUndo: undone }
})
await step('S3 render is held by the pre-export warning (nothing starts)', async () => {
  const b = page.getByRole('button', { name: /approve this personalization/i }); await b.scrollIntoViewIfNeeded(); await b.click()
  await page.getByRole('button', { name: /approved/i }).waitFor({ timeout: 10000 })
  const rights = page.locator('[data-testid=guided-rights-confirm] input'); if (await rights.count()) await rights.check()
  const r = page.getByRole('button', { name: /render branded video/i }); await r.scrollIntoViewIfNeeded()
  await r.click(); await sleep(2500)
  const warn = await page.locator('[data-testid=guided-severe-warning]').count()
  const started = await page.locator('[data-testid=finished-video]').count()
  const rendering = await page.evaluate(() => /rendering|exporting|creating your video/i.test(document.body.innerText))
  const txt = warn ? (await page.locator('[data-testid=guided-severe-warning]').innerText()).replace(/\n+/g, ' | ') : ''
  await page.locator('[data-testid=guided-severe-warning]').scrollIntoViewIfNeeded().catch(() => {}); await shot('S3-warning')
  return { warningShown: !!warn, finishedVideo: started, rendering, text: txt.slice(0, 400), buttons: await page.evaluate(() => [...document.querySelectorAll('[data-testid=guided-severe-warning] button')].map((b) => b.innerText)) }
})
await step('S4 click "Apply all safe corrections" in the real warning: it stays open and names what it could not fix', async () => {
  const sevBefore = await page.locator('[data-testid=guided-severe-issue]').allInnerTexts()
  await page.locator('[data-testid=guided-severe-fix]').click(); await sleep(2500)
  const warn = page.locator('[data-testid=guided-severe-warning]')
  const stillOpen = (await warn.count()) > 0
  const sevAfter = stillOpen ? await page.locator('[data-testid=guided-severe-issue]').allInnerTexts() : []
  const note = (await page.locator('[data-testid=guided-severe-unfixable]').count()) ? (await page.locator('[data-testid=guided-severe-unfixable]').innerText()) : ''
  if (stillOpen) { await warn.scrollIntoViewIfNeeded(); await warn.screenshot({ path: `${OUT}/S4-warning-after-apply-all.png` }) }
  await shot('S4-page-after-apply-all')
  const finished = await page.locator('[data-testid=finished-video]').count()
  const unfixableFlags = await page.locator('[data-testid=guided-severe-issue][data-unfixable=true]').count()
  if (!stillOpen) throw new Error('warning closed although a severe issue is left')
  if (!note) throw new Error('no note naming what could not be fixed')
  if (finished) throw new Error('a render started')
  return { stillOpen, sevBefore, sevAfter, unfixableFlags, note, finishedVideo: finished }
})
await step('S5 "Render anyway" is the explicit way through', async () => {
  await page.locator('[data-testid=guided-severe-anyway]').click(); await sleep(2500)
  const warn = await page.locator('[data-testid=guided-severe-warning]').count()
  const rendering = await page.evaluate(() => /rendering|exporting|creating your video|finished/i.test(document.body.innerText))
  await shot('S5-after-render-anyway')
  return { warningGoneAfterAnyway: warn === 0, renderingStarted: rendering }
})

fs.writeFileSync(`${OUT}/final47-quality-${CASE}.json`, JSON.stringify({ steps, log }, null, 1))
} catch (e) { console.log('ABORT', e.message) }
console.log(JSON.stringify({ ai: log.ai, pageErrors: log.pageErrors }))
process.exit(0)
