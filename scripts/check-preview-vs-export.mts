/**
 * Real-browser PREVIEW-vs-EXPORT check. The same input goes two ways in headless Chromium: it is drawn by the Remotion Player the modal uses (paused on one
 * frame, z-index stacking) and it is exported to an MP4 (Remotion web renderer, WebCodecs, drawing-order stacking). The exported frame at the same instant is
 * then pulled with ffmpeg and compared with the preview screenshot: mean absolute grey difference and the share of clearly different pixels. Four frames:
 * a service promotion with no clips, with a picture-in-picture, with a cut-in, and a product showcase with its own footage.
 * Component-level evidence: a fixture business and generated clips, not a customer's export.
 *   PW_CHROMIUM=<chromium> npx tsx scripts/check-preview-vs-export.mts          (about 2-3 minutes; needs ffmpeg, vite, playwright)
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'
import { normalizeBeamResult } from '../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import cedar from '../src/features/personalization/shared/personalization/__tests__/fixtures/cedar-furniture-worker.json'

const require = createRequire(import.meta.url); const { chromium } = require('playwright')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); const DIR = `${ROOT}/scripts/personalized-export-check`
const EV = `${ROOT}/docs/personalization/evidence/preview-vs-export`; fs.mkdirSync(EV, { recursive: true })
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


const previewOnce = async (pickIn: any, clips: any[], frame: number, out: string) => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.route('https://cedar.example/**', (rt: any) => { const u = new URL(rt.request().url()); const hit = FILES[u.pathname]
    if (!hit) return rt.fulfill({ status: 404, body: '' }); const b = fs.readFileSync(`${F}/${hit[0]}`)
    const rg = rt.request().headers()['range']; const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*', 'accept-ranges': 'bytes' }
    if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg)!; const s = +m[1], e = m[2] ? +m[2] : b.length - 1; return rt.fulfill({ status: 206, contentType: hit[1], headers: { ...h, 'content-range': `bytes ${s}-${e}/${b.length}` }, body: b.subarray(s, e + 1) }) }
    return rt.fulfill({ status: 200, contentType: hit[1], headers: h, body: b }) })
  page.on('pageerror', (e: Error) => console.log('pageerror', e.message.slice(0, 200)))
  await page.goto(`http://localhost:${port}/product.html`); await page.waitForFunction('window.ready===true', null, { timeout: 60000 })
  const res = await page.evaluate((o: any) => (window as any).runProduct(o), { found, pick: pickIn, clips, previewFrame: frame })
  await page.screenshot({ path: out }); await page.close(); return res
}
const exportPick = async (name: string, pickIn: any, clips: any[]) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.route('https://cedar.example/**', (rt: any) => { const u = new URL(rt.request().url()); const hit = FILES[u.pathname]
    if (!hit) return rt.fulfill({ status: 404, body: '' }); const b = fs.readFileSync(`${F}/${hit[0]}`)
    const rg = rt.request().headers()['range']; const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*', 'accept-ranges': 'bytes' }
    if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg)!; const s = +m[1], e = m[2] ? +m[2] : b.length - 1; return rt.fulfill({ status: 206, contentType: hit[1], headers: { ...h, 'content-range': `bytes ${s}-${e}/${b.length}` }, body: b.subarray(s, e + 1) }) }
    return rt.fulfill({ status: 200, contentType: hit[1], headers: h, body: b }) })
  await page.goto(`http://localhost:${port}/product.html`); await page.waitForFunction('window.ready===true', null, { timeout: 60000 })
  const res = await page.evaluate((o: any) => (window as any).runProduct(o), { found, pick: pickIn, clips }); await page.close()
  if (!res.ok) { check(false, `${name}: export failed: ${res.error}`); return null }
  const file = path.join(work, `${name}.mp4`); fs.writeFileSync(file, Buffer.from(res.b64, 'base64')); return file
}
const grey = (f: string, extra: string[] = []) => sh('ffmpeg', ['-v', 'error', ...extra, '-i', f, '-frames:v', '1', '-vf', 'scale=480:270,format=gray', '-f', 'rawvideo', '-']) as Buffer
const compare = async (name: string, pickIn: any, clips: any[], t: number) => {
  const fps = 30; const frame = Math.round(t * fps)
  const file = await exportPick(name, pickIn, clips); if (!file) return
  const pv = `${work}/${name}-preview.png`; const ex = `${work}/${name}-export.png`
  const prev = await previewOnce(pickIn, clips, frame, pv); check(prev.ok && prev.W === 1920 && prev.H === 1080, `${name}: the preview drew the frame at ${t} s (${prev.W}x${prev.H})`)
  sh('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', ex])
  const a = grey(pv), b = grey(ex); let sum = 0, bad = 0
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > 48) bad++ }
  const mad = sum / a.length; const badShare = bad / a.length
  sh('ffmpeg', ['-y', '-v', 'error', '-i', pv, '-i', ex, '-filter_complex', '[0]scale=640:360,split[a1][a2];[1]scale=640:360,split[b1][b2];[a1][b1]blend=all_mode=difference,eq=contrast=3[d];[a2][b2][d]hstack=inputs=3', '-frames:v', '1', `${EV}/${name}-side-by-side.png`])
  results[name] = { atSeconds: t, meanAbsGreyDifference: Number(mad.toFixed(2)), shareOfPixelsClearlyDifferent: Number(badShare.toFixed(4)) }
  check(mad <= 4, `${name}: mean grey difference between preview and export is ${mad.toFixed(2)} (limit 4)`)
  check(badShare <= 0.01, `${name}: ${(badShare * 100).toFixed(2)}% of pixels differ clearly (limit 1%)`)
}
const results: Record<string, unknown> = {}
const svc = { kind: 'service', name: 'Furniture assembly' }, prod = { kind: 'product', name: 'Walnut desk' }
await compare('service-no-clips', svc, [], 1.0)
await compare('service-pip', svc, [{ mediaUrl: 'https://cedar.example/media/orange.mp4', mode: 'pip', corner: 'bottom-right', sizePct: 30, startSec: 1, durationSec: 1 }], 1.5)
await compare('service-cut-in', svc, [{ mediaUrl: 'https://cedar.example/media/orange.mp4', mode: 'broll', startSec: 1, durationSec: 1 }], 1.5)
await compare('product-showcase', prod, [], 2.0)

await browser.close(); srv.close()
fs.writeFileSync(`${EV}/preview-vs-export-check.json`, JSON.stringify({ checkedAt: new Date().toISOString(), runtime: 'headless Chromium via Playwright; preview = Remotion Player paused on one frame (z-index stacking); export = exportPersonalizedVideo (Remotion web renderer, WebCodecs, drawing-order stacking); frames compared at 480x270 grey; generated flat-colour fixtures; component-level, not a customer export', failed, results, checks: log }, null, 2) + '\n')
console.log(failed ? `\n${failed} FAILED` : '\nall checks passed')
process.exit(failed ? 1 : 0)
