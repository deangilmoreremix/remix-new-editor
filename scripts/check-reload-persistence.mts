/**
 * Real-browser RELOAD check (Package 5): what a customer approved in the Personalization modal must still be there after the page is reloaded.
 * The REAL provider and modal run in headless Chromium (built by scripts/modal-browser-check). A furniture shop's saved crawl is the discovery result;
 * the shop's pictures and clips are generated. The project route is a small STATEFUL fake (POST saves the row, GET returns it), so the
 * modal's own save and "Continue with ..." restore are exercised exactly as in the app; localStorage is the browser's real one.
 *
 *   1. Discover the shop, feature the Walnut desk, apply the plan, approve its own demonstration footage, step to Preview.
 *   2. Wait for the autosaves, then record everything the customer can see or the video depends on.
 *   3. Reload the page, open the modal again, press "Continue with ...", record again, and compare.
 * Then: a second discovery run must not overwrite the approved values; a different business keeps its own values; another visitor's browser
 * profile sees nothing of this project.
 *
 * Component-level evidence (fixture business, faked network), not the live app. Rebuild the harness first:
 *   bash scripts/build-modal-browser-check.sh && npx tsx scripts/check-reload-persistence.mts [--shots <dir>]
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import { randomUUID } from 'node:crypto'
import { normalizeBeamResult } from '../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import cedar from '../src/features/personalization/shared/personalization/__tests__/fixtures/cedar-furniture-worker.json'
import tea from '../src/features/personalization/shared/personalization/__tests__/fixtures/tea-shop-worker.json'

const require = createRequire(import.meta.url); const { chromium } = require('playwright')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); const DIST = `${ROOT}/scripts/modal-browser-check/dist`
const arg = (n: string, d: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d }
const SHOTS = arg('--shots', `${ROOT}/docs/personalization/evidence/reload`); fs.mkdirSync(SHOTS, { recursive: true })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-reload-'))
const sh = (c: string, a: string[]) => execFileSync(c, a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 })
const ok = (m: string) => console.log('ok  ', m); const bad: string[] = []; const fail = (m: string) => { bad.push(m); console.log('FAIL', m) }
const check = (c: unknown, m: string) => (c ? ok(m) : fail(m))

// ── The shop's media: each picture/clip a different flat colour so it can be told apart ──────────────────────────
const colour = (hex: string, w: number, h: number, out: string) => sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${hex}:s=${w}x${h}`, '-frames:v', '1', out])
const clip = (hex: string, out: string) => sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${hex}:s=640x360:r=25:d=3`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out])
const M = `${TMP}/media`; fs.mkdirSync(M, { recursive: true })
colour('0xff00ff', 400, 400, `${M}/desk.jpg`); colour('0x00ffff', 400, 400, `${M}/shelf.jpg`); colour('0xffff00', 480, 320, `${M}/assembly.jpg`); colour('0xe8e8e8', 300, 100, `${M}/logo.png`); colour('0x808080', 480, 270, `${M}/intro.jpg`)   // small, like real thumbnails: the photo grid sizes its tiles from the picture
clip('0x00c000', `${M}/walnut-desk.mp4`); clip('0xc00000', `${M}/oak-shelf-demo.mp4`); clip('0x6000c0', `${M}/brand-intro.mp4`); clip('0x303030', `${TMP}/src.mp4`)
const SHOP: Record<string, [string, string]> = {
  '/assets/desk.jpg': ['desk.jpg', 'image/jpeg'], '/assets/shelf.jpg': ['shelf.jpg', 'image/jpeg'], '/assets/assembly.jpg': ['assembly.jpg', 'image/jpeg'], '/assets/logo.png': ['logo.png', 'image/png'], '/assets/intro.jpg': ['intro.jpg', 'image/jpeg'],
  '/media/walnut-desk.mp4': ['walnut-desk.mp4', 'video/mp4'], '/media/oak-shelf-demo.mp4': ['oak-shelf-demo.mp4', 'video/mp4'], '/media/brand-intro.mp4': ['brand-intro.mp4', 'video/mp4'],
}
const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' }
const srv = http.createServer((q, r) => { const u = decodeURIComponent((q.url ?? '/').split('?')[0]); const f = u === '/src.mp4' ? `${TMP}/src.mp4` : path.join(DIST, u === '/' ? 'scripts/modal-browser-check/index.html' : u)   // RNE's build nests the page one folder deep
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end() }
  const b = fs.readFileSync(f); const rg = q.headers.range; const type = u.endsWith('.mp4') ? 'video/mp4' : mime[path.extname(f)] ?? 'application/octet-stream'
  if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg)!; const s = +m[1], e = m[2] ? +m[2] : b.length - 1; r.writeHead(206, { 'content-type': type, 'content-range': `bytes ${s}-${e}/${b.length}`, 'accept-ranges': 'bytes', 'content-length': e - s + 1 }); return r.end(b.subarray(s, e + 1)) }
  r.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': b.length }); r.end(b) }).listen(0)
const port = (srv.address() as { port: number }).port

const cedarResult = normalizeBeamResult(cedar as never) as Record<string, unknown>; const teaResult = normalizeBeamResult(tea as never) as Record<string, unknown>

// ── A stateful stand-in for the project route (the app's own save/restore talk to it; localStorage is the browser's real one) ────────
type Store = { row: any | null; posts: number; gets: number; idsSeen: Set<string> }
const newStore = (): Store => ({ row: null, posts: 0, gets: 0, idsSeen: new Set() })
const json = (rt: any, b: unknown, s = 200) => rt.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })

const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) })

async function newVisitor(store: Store, result: Record<string, unknown>, label: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })   // its own cookies and localStorage: a different visitor/browser profile
  const page = await context.newPage(); const errors: string[] = []; page.on('pageerror', (e: Error) => errors.push((e.stack ?? String(e)).slice(0, 500)))
  let img = 0
  await page.route('**/*', (rt: any) => { const u = new URL(rt.request().url()); if (u.hostname === 'localhost') return rt.fallback()
    if (u.hostname === 'cedar.example') { const hit = SHOP[u.pathname]; if (!hit) return rt.fulfill({ status: 404, body: '' }); const b = fs.readFileSync(`${M}/${hit[0]}`); const h = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' }
      const rg = rt.request().headers()['range']; if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg)!; const s = +m[1], e = m[2] ? +m[2] : b.length - 1; return rt.fulfill({ status: 206, contentType: hit[1], headers: { ...h, 'content-range': `bytes ${s}-${e}/${b.length}` }, body: b.subarray(s, e + 1) }) }
      return rt.fulfill({ status: 200, contentType: hit[1], headers: h, body: b }) }
    if (/\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(u.pathname) || rt.request().resourceType() === 'image') { img++; return rt.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: sh('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `gradients=size=480x320:seed=${img + 11}:speed=0.01:nb_colors=5`, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-']) }) }
    return rt.abort() })
  await page.route('**/api/**', (rt: any) => { const req = rt.request(); const u = new URL(req.url())
    if (u.pathname.endsWith('/discover-assets/status')) return json(rt, { status: 'complete', pagesCrawled: 4, result })
    if (u.pathname.endsWith('/discover-assets')) return json(rt, { jobId: 'job-1', status: 'processing', discoveredAssets: [], providerUsed: 'scrapling_beam' }, 202)
    if (u.pathname.endsWith('/research-business')) return json(rt, { research: { canonicalUrl: label === 'B' ? 'https://tea.example/' : 'https://cedar.example/', finalUrl: label === 'B' ? 'https://tea.example/' : 'https://cedar.example/', reachable: true, statusCode: 200, title: label === 'B' ? 'The Tea Shop' : 'Cedar Furniture', description: label === 'B' ? 'Loose leaf tea.' : 'Handmade cedar furniture.', socialLinks: {}, jsonLd: [], openGraph: {}, twitterCard: {}, contactInfo: { phones: [], emails: [], addresses: [] } } })
    if (u.pathname.endsWith('/personalization/project')) {
      if (req.method() === 'POST') { const body = JSON.parse(req.postData() || '{}'); const id = store.row?.id ?? randomUUID(); store.row = { ...body.project, id }; store.posts++; store.idsSeen.add(id); return json(rt, { project: { id } }) }
      store.gets++; return json(rt, store.row ? { projects: [store.row], project: store.row } : { projects: [] }) }
    return json(rt, { ok: true, projects: [], profiles: [], clients: [], results: [] }) })
  const open = async () => { await page.goto(`http://localhost:${port}/`); await page.waitForFunction('window.ready === true'); await page.click('[data-testid=open-modal]'); await page.waitForSelector('text=Find your business') }
  const ctx = <T,>(f: string): Promise<T> => page.evaluate(`(() => { const c = window.__ctx; return (${f})(c) })()`) as Promise<T>
  return { context, page, errors, open, ctx, label }
}

// Everything the customer can see or the video depends on, as plain data (blob: URLs are session-only and are listed separately).
const SNAP = `(c) => { const ps = c.previewSettings; const layers = ps.layers.filter((l) => l.visible).map((l) => ({ id: l.id, kind: l.kind, img: l.imageUrl || null }))
  return { form: Object.fromEntries(Object.entries(c.clientForm).filter(([k, v]) => typeof v === 'string' && k !== 'id' && k !== 'savedProfile' && v !== '')),
    layers, brandFonts: ps.brandFonts || null, brandColors: ps.brandColors || null, text: JSON.stringify({ d: ps.design, t: ps.textOverrides, o: ps.overrides, s: ps }).length,
    previewJson: JSON.stringify(ps), logos: c.assets.logos.map((a) => a.url), products: c.assets.products.map((a) => a.url),
    approved: c.approvedFootage ? { videoId: c.approvedFootage.videoId, title: c.approvedFootage.title || null, url: c.approvedFootage.url || null } : null,
    previewVideo: c.previewVideo ? { kind: c.previewVideo.kind, url: c.previewVideo.url && !String(c.previewVideo.url).startsWith('blob:') ? c.previewVideo.url : null, blob: String(c.previewVideo.url || '').startsWith('blob:') } : null,
    guidedStep: c.guidedStep, viewMode: c.viewMode } }`

type Snap = { form: Record<string, string>; layers: { id: string; kind: string; img: string | null }[]; brandFonts: any; brandColors: any; previewJson: string; logos: string[]; products: string[]; approved: any; previewVideo: any; guidedStep: number; viewMode: string }


// Step buttons are clicked through the DOM: after a long photo grid the stepper is scrolled out of view, and a click by position would land on a photo and open its viewer.
const goStep = async (page: any, n: number) => { await page.evaluate((k: number) => { const b = Array.from(document.querySelectorAll('button')).find((x) => new RegExp(`STEP ${k}`).test((x as HTMLElement).innerText)); (b as HTMLElement | undefined)?.click() }, n); await page.waitForTimeout(900) }

async function discoverCedar(v: Awaited<ReturnType<typeof newVisitor>>) {
  const { page } = v
  await page.fill('input[placeholder="Your business name"]', 'Cedar Furniture'); await page.fill('input[placeholder="https://yourbusiness.com"]', 'https://cedar.example/')
  await page.click('text=/find business assets/i'); await page.waitForSelector('[data-testid=found-content-tabs], [data-testid=found-business-card]', { timeout: 30000 }).catch(() => undefined); await page.waitForTimeout(6000)
}
async function stepToPersonalize(v: Awaited<ReturnType<typeof newVisitor>>) {
  await goStep(v.page, 3); await v.page.waitForSelector('[data-testid=personalization-plan]'); await v.page.waitForTimeout(1200)
}

// ═════════ Visitor A: discover, feature the Walnut desk, apply, approve its own footage ═════════
const storeA = newStore(); const A = await newVisitor(storeA, cedarResult, 'A'); await A.open(); await discoverCedar(A)
await A.page.click('[data-testid=found-content-tabs] >> text=Videos').catch(() => undefined); await A.page.waitForTimeout(500)
const videoRows = await A.page.locator('[data-testid=video-row]').count()
check(videoRows >= 3, `the Videos tab lists the shop's published videos (${videoRows})`)
await stepToPersonalize(A)
await A.page.click('[data-testid=layout-thumb-product-showcase]'); await A.page.waitForTimeout(800)   // the customer picks Product Showcase: a layout with a product picture and an offer line, so the price has somewhere to go
await A.page.click('[data-testid="pick-products-Walnut desk"]').catch(() => undefined); await A.page.waitForTimeout(700)
const pickedBefore = await A.page.isChecked('[data-testid="pick-products-Walnut desk"] input').catch(() => false)
check(pickedBefore, 'the Walnut desk is chosen as the featured product')
for (const box of await A.page.locator('[data-testid^="tick-"]:not([disabled])').all()) { if (!(await box.isChecked().catch(() => true))) await box.check().catch(() => undefined) }   // tick every part that can be filled from the website
await A.page.waitForTimeout(300)
await A.page.click('[data-testid=apply-plan]'); await A.page.waitForTimeout(3500)
// approve the desk's own demonstration video from the Videos tab on step 1
await goStep(A.page, 1); await A.page.waitForTimeout(800)
await A.page.click('[data-testid=found-content-tabs] >> text=Videos'); await A.page.waitForTimeout(500)
const deskRow = A.page.locator('[data-testid=video-row]', { hasText: 'Walnut desk' }).first()
check(await deskRow.isVisible().catch(() => false), "the Walnut desk's own demonstration video is listed")
await deskRow.locator('[data-testid=video-rights]').check().catch(() => undefined); await deskRow.locator('[data-testid=video-use]').click().catch(() => undefined); await A.page.waitForTimeout(3000)
await goStep(A.page, 4); await A.page.waitForTimeout(2500)
await A.page.screenshot({ path: `${SHOTS}/01-before-reload.png` })
await A.page.waitForTimeout(4500)   // the preview mirror saves after 800 ms and the project after 1.5 s
const before = await A.ctx<Snap>(SNAP)
check(storeA.posts > 0, `the project was saved to the server before the reload (${storeA.posts} saves)`)
check(before.approved?.videoId === 'vid_014d33d044', `the Walnut desk's footage is approved (${JSON.stringify(before.approved)})`)
check(/420\.00/.test(before.previewJson + JSON.stringify(before.form)), 'the approved price (USD 420.00) is on the video before the reload')
check(JSON.stringify(before.brandFonts ?? {}).includes('Oswald') || JSON.stringify(before.brandFonts ?? {}).length > 4, `a brand font is applied before the reload (${JSON.stringify(before.brandFonts)})`)
console.log('BEFORE form:', JSON.stringify(before.form), '| layers:', before.layers.map((l) => l.kind).join(','), '| logos', before.logos.length, 'products', before.products.length, '| step', before.guidedStep)

// ═════════ Reload, open again, Continue ═════════
await A.page.reload(); await A.page.waitForFunction('window.ready === true'); await A.page.click('[data-testid=open-modal]'); await A.page.waitForSelector('text=Find your business'); await A.page.waitForTimeout(2500)
const offered = await A.page.locator('button:has-text("Continue with")').first().isVisible().catch(() => false)
check(offered, 'after the reload the modal offers "Continue with ..." for the saved project')
await A.page.screenshot({ path: `${SHOTS}/02-after-reload-offer.png` })
await A.page.click('button:has-text("Continue with")').catch(() => undefined); await A.page.waitForTimeout(3500)
const after = await A.ctx<Snap>(SNAP)
await A.page.screenshot({ path: `${SHOTS}/03-after-continue.png` })
console.log('AFTER  form:', JSON.stringify(after.form), '| layers:', after.layers.map((l) => l.kind).join(','), '| logos', after.logos.length, 'products', after.products.length, '| step', after.guidedStep)

const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x))
const same = (a: unknown, b: unknown) => stable(a) === stable(b)
check(/420\.00/.test(after.previewJson + JSON.stringify(after.form)), 'the approved price is still on the video after the reload')
check(same(before.brandFonts, after.brandFonts), `the brand fonts are unchanged (${JSON.stringify(after.brandFonts)})`)
check(same(before.brandColors, after.brandColors), 'the brand colours are unchanged')
check(same(before.layers.map((l) => [l.id, l.kind, l.img && !l.img.startsWith('blob:') ? l.img : 'session']), after.layers.map((l) => [l.id, l.kind, l.img && !l.img.startsWith('blob:') ? l.img : 'session'])), 'the same layers are on the video, each with the same picture')
check(same(before.logos, after.logos) && same(before.products, after.products), `the logo and product pictures in the library are unchanged (${after.logos.length} logos, ${after.products.length} products)`)
check(after.approved?.videoId === before.approved?.videoId, `the approved footage is still the Walnut desk's (${JSON.stringify(after.approved)})`)
check(after.form.ctaHeadline === before.form.ctaHeadline && after.form.callToAction === before.form.callToAction, `the approved headline and call to action are unchanged (${after.form.ctaHeadline} / ${after.form.callToAction})`)
check(same(before.form, after.form), `every business detail in the form is unchanged (${Object.keys(after.form).join(', ')})`)
check(after.form.productService === before.form.productService && Boolean(after.form.productService), `the featured product name is unchanged (${after.form.productService})`)
check(after.guidedStep === before.guidedStep, `the person is back on the same step (${before.guidedStep} -> ${after.guidedStep})`)

// ═════════ A second discovery run must not overwrite what was approved, and the featured product is still chosen ═════════
await goStep(A.page, 1); await A.page.waitForTimeout(600)
await discoverCedar(A)
const rerun = await A.ctx<Snap>(SNAP)
check(/420\.00/.test(rerun.previewJson + JSON.stringify(rerun.form)) && rerun.approved?.videoId === before.approved?.videoId && same(rerun.brandFonts, before.brandFonts), 'a second discovery run keeps the approved price, footage and brand fonts')
check(rerun.form.ctaHeadline === before.form.ctaHeadline && rerun.form.callToAction === before.form.callToAction, 'a second discovery run keeps the approved headline and call to action')
await stepToPersonalize(A)
check(await A.page.isChecked('[data-testid="pick-products-Walnut desk"] input').catch(() => false), 'the Walnut desk is still the chosen featured product after the reload and a new discovery run')
check(!(await A.page.isChecked('[data-testid="pick-products-Oak shelf"] input').catch(() => true)), 'the Oak shelf was not chosen by the reload')
await A.page.screenshot({ path: `${SHOTS}/04-after-rediscovery.png` })

// ═════════ A different business keeps its own values (same visitor, same source video) ═════════
const storeB = newStore(); const B = await newVisitor(storeB, teaResult, 'B'); await B.open()
await B.page.fill('input[placeholder="Your business name"]', 'The Tea Shop'); await B.page.fill('input[placeholder="https://yourbusiness.com"]', 'https://tea.example/')
await B.page.click('text=/find business assets/i'); await B.page.waitForSelector('[data-testid=found-content-tabs], [data-testid=found-business-card]', { timeout: 30000 }).catch(() => undefined); await B.page.waitForTimeout(6000)
await stepToPersonalize(B); for (const box of await B.page.locator('[data-testid^="tick-"]:not([disabled])').all()) { if (!(await box.isChecked().catch(() => true))) await box.check().catch(() => undefined) }
await B.page.click('[data-testid=apply-plan]'); await B.page.waitForTimeout(3500); await B.page.waitForTimeout(4500)
const teaSnap = await B.ctx<Snap>(SNAP)
check(!/420\.00|Walnut|Cedar/i.test(teaSnap.previewJson + JSON.stringify(teaSnap.form)), "another business's video carries none of the Cedar shop's values")
check(!/Tea/i.test(after.previewJson + JSON.stringify(after.form)), "the Cedar project carries none of the tea shop's values")

// ═════════ Another visitor's browser profile sees nothing of visitor A's project ═════════
const storeC = newStore(); const C = await newVisitor(storeC, cedarResult, 'C'); await C.open(); await C.page.waitForTimeout(2500)
check(!(await C.page.locator('button:has-text("Continue with")').first().isVisible().catch(() => false)), "a different visitor (own browser profile, own account) is not offered the first visitor's project")
const cSnap = await C.ctx<Snap>(SNAP)
check(!/420\.00/.test(cSnap.previewJson) && !cSnap.approved, "a different visitor's modal holds none of the first visitor's approved values")

for (const v of [A, B, C]) check(v.errors.length === 0, `no page errors for visitor ${v.label}${v.errors.length ? ': ' + v.errors[0] : ''}`)
await browser.close(); srv.close()
console.log(bad.length ? `\n${bad.length} check(s) FAILED` : '\nall checks passed'); process.exit(bad.length ? 1 : 0)
