/**
 * Real-browser EXPORT check of business footage placed INSIDE a personalized video (picture-in-picture, window, full-frame cut-in).
 * Uses the same harness as check-product-export.mts: the app's own plan -> apply -> preview-input -> exportPersonalizedVideo (Remotion web renderer, WebCodecs) in headless
 * Chromium, with clips added through the app's own clip helpers. The exported MP4 files are then read with ffprobe/ffmpeg:
 *   - a clip of one flat colour shows INSIDE the box the app computes for its placement, and nowhere else;
 *   - it appears only while its time window runs (before and after, the same spot shows the underlying video);
 *   - a cut-in covers the whole frame; two clips at once each keep their own corner.
 * Component-level evidence: a fixture business and generated clips, not a customer's export.
 *   npx tsx scripts/check-footage-export.mts          (about 1-2 minutes; needs ffmpeg, vite, playwright)
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'
import { normalizeBeamResult } from '../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import { clipBox } from '../src/features/personalization/shared/personalization/preview/clipLayers'
import cedar from '../src/features/personalization/shared/personalization/__tests__/fixtures/cedar-furniture-worker.json'

const require = createRequire(import.meta.url); const { chromium } = require('playwright')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); const DIR = `${ROOT}/scripts/personalized-export-check`
const EV = `${ROOT}/docs/personalization/evidence/footage`; fs.mkdirSync(EV, { recursive: true })
const sh = (c: string, a: string[], o: any = {}) => execFileSync(c, a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...o })
const log: string[] = []; let failed = 0
const check = (c: unknown, m: string) => { log.push((c ? 'ok   ' : 'FAIL ') + m); console.log(c ? 'ok  ' : 'FAIL', m); if (!c) failed++ }

sh(`${ROOT}/node_modules/.bin/vite`, ['build', '--logLevel', 'error'], { cwd: DIR })
const DIST = `${DIR}/dist`; const F = `${DIST}/shop`; fs.mkdirSync(F, { recursive: true })
const colorImg = (hex: string, w: number, h: number, out: string) => sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${hex}:s=${w}x${h}`, '-frames:v', '1', out])
const clip = (hex: string, out: string) => sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${hex}:s=640x360:r=25:d=4`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out])
colorImg('0xff00ff', 1200, 1200, `${F}/desk.jpg`); colorImg('0x00ffff', 1200, 1200, `${F}/shelf.jpg`); colorImg('0xffff00', 1200, 800, `${F}/assembly.jpg`)
colorImg('0xe8e8e8', 600, 200, `${F}/logo.png`); colorImg('0x808080', 1280, 720, `${F}/intro.jpg`)
clip('0x00c000', `${F}/walnut-desk.mp4`); clip('0xc00000', `${F}/oak-shelf-demo.mp4`); clip('0x6000c0', `${F}/brand-intro.mp4`); clip('0x303030', `${DIST}/src.mp4`)
clip('0xff8000', `${F}/orange.mp4`); clip('0x0080ff', `${F}/blue.mp4`)
const FILES: Record<string, [string, string]> = {
  '/assets/desk.jpg': ['desk.jpg', 'image/jpeg'], '/assets/shelf.jpg': ['shelf.jpg', 'image/jpeg'], '/assets/assembly.jpg': ['assembly.jpg', 'image/jpeg'], '/assets/logo.png': ['logo.png', 'image/png'], '/assets/intro.jpg': ['intro.jpg', 'image/jpeg'],
  '/media/walnut-desk.mp4': ['walnut-desk.mp4', 'video/mp4'], '/media/oak-shelf-demo.mp4': ['oak-shelf-demo.mp4', 'video/mp4'], '/media/brand-intro.mp4': ['brand-intro.mp4', 'video/mp4'],
  '/media/orange.mp4': ['orange.mp4', 'video/mp4'], '/media/blue.mp4': ['blue.mp4', 'video/mp4'],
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
const pick = { kind: 'service', name: 'Furniture assembly' }
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) })
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-footage-'))
const exportOnce = async (name: string, clips: any[]) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.route('https://cedar.example/**', (rt: any) => { const u = new URL(rt.request().url()); const hit = FILES[u.pathname]
    if (!hit) return rt.fulfill({ status: 404, body: '' }); const b = fs.readFileSync(`${F}/${hit[0]}`)
    const rg = rt.request().headers()['range']; const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*', 'accept-ranges': 'bytes' }
    if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg)!; const s = +m[1], e = m[2] ? +m[2] : b.length - 1; return rt.fulfill({ status: 206, contentType: hit[1], headers: { ...h, 'content-range': `bytes ${s}-${e}/${b.length}` }, body: b.subarray(s, e + 1) }) }
    return rt.fulfill({ status: 200, contentType: hit[1], headers: h, body: b }) })
  page.on('pageerror', (e: Error) => console.log('pageerror', e.message.slice(0, 200)))
  await page.goto(`http://localhost:${port}/product.html`); await page.waitForFunction('window.ready===true', null, { timeout: 60000 })
  const res = await page.evaluate((o: any) => (window as any).runProduct(o), { found, pick, clips }); await page.close()
  if (!res.ok) { check(false, `${name}: export failed: ${res.error}`); return null }
  const file = path.join(work, `${name}.mp4`); fs.writeFileSync(file, Buffer.from(res.b64, 'base64'))
  const st = JSON.parse(sh('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration', '-of', 'json', file]).toString()).streams[0]
  return { file, W: Number(st.width), H: Number(st.height), seconds: Number(st.duration) }
}
const mean = (f: string, t: number, x: number, y: number, w: number, h: number) => { const raw = sh('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-vf', `crop=${Math.max(2, w)}:${Math.max(2, h)}:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']) as Buffer; return [raw[0], raw[1], raw[2]] }
// The exported flat colour comes out a little darker than the source file (limited-range video), so the test is on hue and balance, not exact values.
const isOrange = ([r, g, b]: number[]) => r > 170 && g > 70 && g < 150 && b < 60 && r > g * 1.4
const isBlue = ([r, g, b]: number[]) => b > 170 && g > 70 && g < 150 && r < 60 && b > g * 1.4
const inner = (b: { left: number; top: number; width: number; height: number }) => [Math.round(b.left + b.width * 0.3), Math.round(b.top + b.height * 0.3), Math.round(b.width * 0.4), Math.round(b.height * 0.4)] as const
const shot = (f: string, t: number, name: string) => sh('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', `${EV}/${name}.png`])

// Baseline: no clips, nothing orange anywhere.
const base = await exportOnce('no-clips', [])
if (base) { const { W, H } = base; check(!isOrange(mean(base.file, 1.5, 0, 0, W, H)), `no clips: the frame at 1.5 s has no orange (${W}x${H})`) }

// Picture-in-picture, bottom-right, 1.0-2.0 s.
const pip = await exportOnce('pip', [{ mediaUrl: 'https://cedar.example/media/orange.mp4', mode: 'pip', corner: 'bottom-right', sizePct: 30, startSec: 1, durationSec: 1 }])
if (pip) {
  const { W, H, file } = pip; const b = clipBox({ mode: 'pip', corner: 'bottom-right', sizePct: 30 }, W, H)
  check(isOrange(mean(file, 1.5, ...inner(b))), `pip: inside its bottom-right box (${b.left},${b.top} ${b.width}x${b.height}) the clip shows at 1.5 s`)
  check(!isOrange(mean(file, 0.4, ...inner(b))), 'pip: before its start (0.4 s) the same spot shows the underlying video')
  check(!isOrange(mean(file, 2.6, ...inner(b))), 'pip: after its end (2.6 s) the same spot shows the underlying video')
  check(!isOrange(mean(file, 1.5, 0, 0, Math.round(W * 0.3), Math.round(H * 0.3))), 'pip: the top-left of the frame is not covered')
  check(!isOrange(mean(file, 1.5, Math.round(W * 0.4), Math.round(H * 0.05), Math.round(W * 0.2), Math.round(H * 0.15))), 'pip: the top-centre of the frame is not covered')
  // The service photo is drawn at (1135..1708, 372..752); the inset's box reaches into its lower right. An inset floats over the photo, never under it.
  const ov = mean(file, 1.5, b.left + 100, 715, 60, 30)
  check(isOrange(ov) && b.top < 752, `pip: where the inset overlaps the service photo, the clip is on top (${ov.join(',')})`)
  shot(file, 1.5, 'pip-1.5s'); shot(file, 0.4, 'pip-0.4s')
}

// Window, centred.
const win = await exportOnce('window', [{ mediaUrl: 'https://cedar.example/media/orange.mp4', mode: 'window', corner: 'center', sizePct: 62, startSec: 1, durationSec: 1 }])
if (win) {
  const { W, H, file } = win; const b = clipBox({ mode: 'window', corner: 'center', sizePct: 62 }, W, H)
  check(isOrange(mean(file, 1.5, ...inner(b))), `window: the centred window (${b.width}x${b.height}) shows the clip at 1.5 s`)
  check(!isOrange(mean(file, 0.4, ...inner(b))), 'window: not before it starts')
  check(!isOrange(mean(file, 1.5, 4, 4, Math.round(W * 0.05), Math.round(H * 0.05))), 'window: the frame corner outside the window is not covered')
  shot(file, 1.5, 'window-1.5s')
}

// Full-frame cut-in.
const cut = await exportOnce('broll', [{ mediaUrl: 'https://cedar.example/media/orange.mp4', mode: 'broll', startSec: 1, durationSec: 1 }])
if (cut) {
  const { W, H, file } = cut
  // A cut-in replaces the picture, so it sits behind the photo, logo and words: the open areas show the clip, those layers stay on top of it.
  const open = [[2, 2], [W - 40, 2], [2, H - 40], [W - 40, H - 40], [Math.round(W * 0.4), Math.round(H * 0.75)], [Math.round(W * 0.45), Math.round(H * 0.05)]].map(([x, y]) => isOrange(mean(file, 1.5, x, y, 38, 38)))
  check(open.every(Boolean), 'cut-in: at 1.5 s the clip fills the open areas of the frame (all four corners, the lower middle, the top middle)')
  const logo = mean(file, 1.5, 150, 200, 100, 60)
  check(logo[0] > 200 && logo[1] > 200 && logo[2] > 200, `cut-in: the business logo is still drawn on top of the clip (${logo.join(',')})`)
  const photo = mean(file, 1.5, Math.round(W * 0.66), Math.round(H * 0.6), 80, 60)
  check(photo[0] > 200 && photo[1] > 200 && photo[2] < 80, `cut-in: the service photo is still drawn on top of the clip (${photo.join(',')})`)
  check(!isOrange(mean(file, 0.4, Math.round(W * 0.4), Math.round(H * 0.75), 38, 38)) && !isOrange(mean(file, 2.6, Math.round(W * 0.4), Math.round(H * 0.75), 38, 38)), 'cut-in: the video comes back before and after it')
  shot(file, 1.5, 'broll-1.5s')
}

// Two clips at once, each in its own corner.
const two = await exportOnce('two-clips', [
  { mediaUrl: 'https://cedar.example/media/orange.mp4', mode: 'pip', corner: 'top-left', sizePct: 26, startSec: 1, durationSec: 1 },
  { mediaUrl: 'https://cedar.example/media/blue.mp4', mode: 'pip', corner: 'bottom-right', sizePct: 26, startSec: 1, durationSec: 1 },
])
if (two) {
  const { W, H, file } = two; const a = clipBox({ mode: 'pip', corner: 'top-left', sizePct: 26 }, W, H); const c = clipBox({ mode: 'pip', corner: 'bottom-right', sizePct: 26 }, W, H)
  check(isOrange(mean(file, 1.5, ...inner(a))), 'two clips: the orange one is in the top-left corner')
  check(isBlue(mean(file, 1.5, ...inner(c))), 'two clips: the blue one is in the bottom-right corner')
  check(!isBlue(mean(file, 1.5, ...inner(a))) && !isOrange(mean(file, 1.5, ...inner(c))), 'two clips: neither colour leaks into the other corner')
  shot(file, 1.5, 'two-clips-1.5s')
}

await browser.close(); srv.close()
fs.writeFileSync(`${EV}/footage-export-check.json`, JSON.stringify({ checkedAt: new Date().toISOString(), runtime: 'headless Chromium via Playwright; app code: newClip/normalizeClips, buildPreviewInput, exportPersonalizedVideo (Remotion web renderer, WebCodecs); clips are generated flat-colour files; component-level, not a customer export', failed, results: log }, null, 2) + '\n')
console.log(failed ? `\n${failed} FAILED` : '\nall checks passed')
process.exit(failed ? 1 : 0)
