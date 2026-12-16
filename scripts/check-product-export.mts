/**
 * Real-browser EXPORT check of a personalized video driven by ONE chosen product or service. A saved worker response (a furniture shop's crawl, produced by the
 * real crawler) goes through the app's own path: plan -> apply -> preview input -> exportPersonalizedVideo (Remotion web renderer, WebCodecs) in headless
 * Chromium. The exported MP4 files are then inspected with ffprobe/ffmpeg, and the words on screen are read back with Tesseract OCR:
 *   Walnut desk  -> its name, price and description on screen, its own photo and its own demonstration footage, its purchase link in the spoken variables
 *   Oak shelf    -> its own different values, none of the Walnut desk's
 *   Furniture assembly (a service) -> its own values; its only video is a YouTube embed, so GENERAL business footage is used and labelled as such
 * Only the network is faked (the shop's pictures and clips are generated, flat saturated colours so each can be recognised in the exported pixels).
 * Component-level evidence: a fixture business and no speech, not a customer's export.
 *   TESSDATA_DIR=<dir holding eng.traineddata.gz> npx tsx scripts/check-product-export.mts      (about 2 minutes; needs ffmpeg, vite, playwright, tesseract.js)
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'
import { normalizeBeamResult } from '../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import cedar from '../src/features/personalization/shared/personalization/__tests__/fixtures/cedar-furniture-worker.json'

const require = createRequire(import.meta.url); const { chromium } = require('playwright'); const { createWorker } = require('tesseract.js')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); const DIR = `${ROOT}/scripts/personalized-export-check`
const EV = `${ROOT}/docs/personalization/evidence`; fs.mkdirSync(EV, { recursive: true })
const sh = (c: string, a: string[], o: any = {}) => execFileSync(c, a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...o })
const log: string[] = []; const ok = (m: string) => { log.push('ok   ' + m); console.log('ok  ', m) }; const fail = (m: string) => { log.push('FAIL ' + m); console.log('FAIL', m) }
const check = (c: unknown, m: string) => (c ? ok(m) : fail(m))

sh(`${ROOT}/node_modules/.bin/vite`, ['build', '--logLevel', 'error'], { cwd: DIR })
const DIST = `${DIR}/dist`
const colorImg = (hex: string, w: number, h: number, out: string, extra = '') => sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${hex}:s=${w}x${h}`, ...(extra ? ['-vf', extra] : []), '-frames:v', '1', out])
const clip = (hex: string, out: string) => sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${hex}:s=640x360:r=25:d=4`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out])
const F = `${DIST}/shop`; fs.mkdirSync(F, { recursive: true })
colorImg('0xff00ff', 1200, 1200, `${F}/desk.jpg`); colorImg('0x00ffff', 1200, 1200, `${F}/shelf.jpg`); colorImg('0xffff00', 1200, 800, `${F}/assembly.jpg`)
colorImg('0xe8e8e8', 600, 200, `${F}/logo.png`, "drawtext=text='CEDAR':fontcolor=0x222222:fontsize=96:x=(w-text_w)/2:y=(h-text_h)/2"); colorImg('0x808080', 1280, 720, `${F}/intro.jpg`)
clip('0x00c000', `${F}/walnut-desk.mp4`); clip('0xc00000', `${F}/oak-shelf-demo.mp4`); clip('0x6000c0', `${F}/brand-intro.mp4`); clip('0x303030', `${DIST}/src.mp4`)
const FILES: Record<string, [string, string]> = {
  '/assets/desk.jpg': ['desk.jpg', 'image/jpeg'], '/assets/shelf.jpg': ['shelf.jpg', 'image/jpeg'], '/assets/assembly.jpg': ['assembly.jpg', 'image/jpeg'], '/assets/logo.png': ['logo.png', 'image/png'], '/assets/intro.jpg': ['intro.jpg', 'image/jpeg'],
  '/media/walnut-desk.mp4': ['walnut-desk.mp4', 'video/mp4'], '/media/oak-shelf-demo.mp4': ['oak-shelf-demo.mp4', 'video/mp4'], '/media/brand-intro.mp4': ['brand-intro.mp4', 'video/mp4'],
}
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' }
const srv = http.createServer((q, r) => { const u = decodeURIComponent((q.url ?? '/').split('?')[0]); const f = path.join(DIST, u === '/' ? 'index.html' : u)
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end() }
  const b = fs.readFileSync(f); const rg = q.headers.range; r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.setHeader('accept-ranges', 'bytes')
  if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg)!; const s = +m[1], e = m[2] ? +m[2] : b.length - 1; r.statusCode = 206; r.setHeader('content-range', `bytes ${s}-${e}/${b.length}`); r.setHeader('content-length', e - s + 1); return r.end(b.subarray(s, e + 1)) }
  r.setHeader('content-length', b.length); r.end(b) }).listen(0)
const port = (srv.address() as { port: number }).port

const n = normalizeBeamResult(cedar as never) as { discoveredAssets: any[]; businessProfile: unknown }
const found = { assets: n.discoveredAssets, profile: n.businessProfile }
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) })  // PW_CHROMIUM: a browser other than the one this Playwright version expects
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-product-'))
const exportOnce = async (name: string, pick: any, noBrandFont = false) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.route('https://cedar.example/**', (rt: any) => { const u = new URL(rt.request().url()); const hit = FILES[u.pathname]
    if (!hit) return rt.fulfill({ status: 404, body: '' }); const b = fs.readFileSync(`${F}/${hit[0]}`)
    const rg = rt.request().headers()['range']; const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*', 'accept-ranges': 'bytes' }
    if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg)!; const s = +m[1], e = m[2] ? +m[2] : b.length - 1; return rt.fulfill({ status: 206, contentType: hit[1], headers: { ...h, 'content-range': `bytes ${s}-${e}/${b.length}` }, body: b.subarray(s, e + 1) }) }
    return rt.fulfill({ status: 200, contentType: hit[1], headers: h, body: b }) })
  page.on('pageerror', (e: Error) => console.log('pageerror', e.message.slice(0, 200)))
  await page.goto(`http://localhost:${port}/product.html`); await page.waitForFunction('window.ready===true', null, { timeout: 60000 })
  const res = await page.evaluate((o: any) => (window as any).runProduct(o), { found, pick, noBrandFont }); await page.close()
  if (!res.ok) { fail(`${name}: export failed: ${res.error}`); return null }
  const file = path.join(work, `${name}.mp4`); fs.writeFileSync(file, Buffer.from(res.b64, 'base64')); delete res.b64
  return { file, ...res }
}
const frame = (f: string, t: number, out: string, vf?: string) => sh('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', ...(vf ? ['-vf', vf] : []), out])
const HUES: Record<string, (h: number) => boolean> = { magenta: (h) => h >= 285 && h <= 330, cyan: (h) => h >= 170 && h <= 200, yellow: (h) => h >= 50 && h <= 68, green: (h) => h >= 100 && h <= 145, red: (h) => h <= 10 || h >= 350, violet: (h) => h >= 255 && h <= 285 }
const stats = (f: string) => { const raw = sh('ffmpeg', ['-v', 'error', '-ss', '2', '-i', f, '-frames:v', '1', '-vf', 'scale=960:540', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']) as Buffer
  const c: Record<string, number> = { magenta: 0, cyan: 0, yellow: 0, green: 0, red: 0, violet: 0, accent: 0 }
  for (let i = 0; i + 2 < raw.length; i += 3) { const r = raw[i], g = raw[i + 1], b = raw[i + 2]; const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    if (Math.abs(r - 217) < 22 && Math.abs(g - 164) < 22 && Math.abs(b - 65) < 22) c.accent++
    if (mx === 0 || (mx - mn) / mx < 0.55 || mx / 255 < 0.3) continue
    const d = mx - mn; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360
    for (const [k, fn] of Object.entries(HUES)) if (fn(h)) { c[k]++; break } }
  return c }
const tess = await createWorker('eng', 1, process.env.TESSDATA_DIR ? { langPath: process.env.TESSDATA_DIR, cachePath: `${work}/tesscache`, gzip: true } : {})
// White text on a gradient band: read the frame as it is, and again as dark-on-light grey (Tesseract prefers it), and keep both readings.
const ocr = async (f: string, name: string) => { const a = path.join(work, `${name}.png`), b = path.join(work, `${name}-inv.png`); frame(f, 2, a); frame(f, 2, b, 'format=gray,negate,eq=contrast=1.6')
  const parts: string[] = []; for (const png of [a, b]) { const { data } = await tess.recognize(png); parts.push(data.text) } return parts.join(' ').replace(/\s+/g, ' ').trim() }
const probe = (f: string) => JSON.parse(sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_type,width,height,duration', '-of', 'json', f]).toString()).streams
const record: Record<string, any> = { checkedAt: new Date().toISOString(), runtime: 'headless Chromium via Playwright; app code: buildPlan, applyPlanItems, buildPreviewInput, exportPersonalizedVideo. Fixture business (a real crawl of a fixture site) and generated pictures/clips; no speech; not a customer export.', cases: {} }
try {
  const cases: Array<[string, any]> = [['walnut-desk', { kind: 'product', name: 'Walnut desk' }], ['oak-shelf', { kind: 'product', name: 'Oak shelf' }], ['furniture-assembly', { kind: 'service', name: 'Furniture assembly' }]]
  const out: Record<string, any> = {}
  for (const [id, pick] of cases) {
    const r = await exportOnce(id, pick); if (!r) continue
    const v = probe(r.file).find((s: any) => s.codec_type === 'video'); const text = await ocr(r.file, id); const px = stats(r.file)
    frame(r.file, 2, `${EV}/export-product-${id}.png`, 'scale=960:-1')
    out[id] = { r, v, text, px }; record.cases[id] = { text, pixels: px, video: v && { codec: v.codec_name, width: v.width, height: v.height, durationSec: Number(v.duration) }, ...r.record, bytes: r.bytes }
    console.log(`\n${id}: OCR="${text}"\n  pixels=${JSON.stringify(px)}\n  footage=${JSON.stringify(r.record.footage)}\n  layerTexts=${JSON.stringify(r.record.layerTexts)}`)
  }
  const W = out['walnut-desk'], O = out['oak-shelf'], S = out['furniture-assembly']
  for (const [id, x] of Object.entries(out)) check(!!x.v && x.v.codec_name === 'h264' && x.v.width === 1920 && x.v.height === 1080 && Math.abs(Number(x.v.duration) - 3) < 0.5, `${id}: a playable 1920x1080 H.264 file about 3 s long`)
  if (W) {
    check(/walnut desk/i.test(W.text), 'Walnut desk: its name is on screen'); check(/420/.test(W.text), 'Walnut desk: its published price (420) is on screen'); check(W.r.record.form.brandDescription?.startsWith('A sit-stand desk in solid walnut.'), 'Walnut desk: its own description and price are in the approved supporting line (a product showcase has no supporting-line layer to draw it on, so the price is drawn on the offer line)')
    check(!/oak shelf|\b89\b|assembly/i.test(W.text), 'Walnut desk: nothing of the Oak shelf or the assembly service is on screen')
    check(W.px.magenta > 800 && W.px.cyan < 200 && W.px.yellow < 200, `Walnut desk: its own photo (magenta ${W.px.magenta}) is drawn and no other item's photo is`)
    check(W.px.green > 5000 && W.px.red < 500 && W.px.violet < 500, `Walnut desk: its own demonstration footage (green ${W.px.green}) is playing, not another clip's`)
    check(W.r.record.footage.status === 'selected_item', 'Walnut desk: the footage recommendation is its own demonstration (not general footage)')
    check(W.px.accent > 150, `Walnut desk: the brand accent colour is on screen (${W.px.accent} px)`)
    check(W.r.record.fonts?.heading === 'brand:Oswald' && W.r.record.fonts?.body === 'brand:Poppins', `Walnut desk: the website's fonts were applied (${JSON.stringify(W.r.record.fonts)})`)
    check(W.r.record.spoken.price === 'USD 420.00' && /buy\/walnut-desk/.test(W.r.record.spoken.bookingUrl ?? '') && W.r.record.form.productService === 'Walnut desk', 'Walnut desk: the spoken variables carry its price and its own purchase link')
  }
  if (O) {
    check(/oak shelf/i.test(O.text) && /\b89\b/.test(O.text), 'Oak shelf: its own name and price (89) are on screen'); check(!/walnut|420/i.test(O.text), 'Oak shelf: nothing of the Walnut desk is on screen')
    check(O.px.cyan > 800 && O.px.magenta < 200, `Oak shelf: its own photo (cyan ${O.px.cyan}) is drawn, not the desk's`)
    check(O.px.red > 5000 && O.px.green < 500, `Oak shelf: its own demonstration footage (red ${O.px.red}) is playing`)
  }
  if (S) {
    check(/furniture assembly/i.test(S.text) && /\b60\b/.test(S.text), 'Furniture assembly: its own name and price (60) are on screen'); check(!/walnut|oak|420|\b89\b/i.test(S.text), 'Furniture assembly: nothing of the products is on screen')
    check(S.px.yellow > 800 && S.px.magenta < 200 && S.px.cyan < 200, `Furniture assembly: its own photo (yellow ${S.px.yellow}) is drawn`)
    check(S.r.record.footage.status === 'general' && S.px.violet > 5000 && S.px.green < 500 && S.px.red < 500, `Furniture assembly: its only video is an embed, so general business footage (violet ${S.px.violet}) is used and labelled "${S.r.record.footage.reason}"`)
    check(/book\/assembly/.test(S.r.record.spoken.bookingUrl ?? '') && S.r.record.spoken.price === 'USD 60', 'Furniture assembly: the spoken variables carry its price and its own booking link')
  }
  // The same product without the website's fonts: the headline text must be drawn differently, so the fonts reached the exported pixels.
  const nf = await exportOnce('walnut-desk-default-font', { kind: 'product', name: 'Walnut desk' }, true)
  if (nf && W) {
    const diff = (a: string, b: string) => { const g = (f: string) => sh('ffmpeg', ['-v', 'error', '-ss', '2', '-i', f, '-frames:v', '1', '-vf', 'scale=480:270,format=gray', '-f', 'rawvideo', '-']) as Buffer; const x = g(a), y = g(b); let d = 0; for (let i = 0; i < x.length; i++) d += Math.abs(x[i] - y[i]); return Math.round((d / x.length) * 100) / 100 }
    const d = diff(W.r.file, nf.file); record.fontPixelDifference = d; check(d > 0.5, `the website fonts change the exported pixels (mean grey difference ${d} against the same video in the default font)`)
  }
} finally { await tess.terminate(); await browser.close(); srv.close() }
record.log = log; record.passed = !log.some((l) => l.startsWith('FAIL'))
fs.writeFileSync(`${EV}/product-export.json`, JSON.stringify(record, null, 2) + '\n'); console.log(record.passed ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED'); process.exit(record.passed ? 0 : 1)
