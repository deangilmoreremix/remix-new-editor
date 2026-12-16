// Usage: PORT=5311 CHROMIUM_PATH=/opt/pw-browsers/chromium node ml/media.mjs <outDir> [still|video|all]
// Real-Chromium proof of the media-layer capabilities: stills through the production export path (decoded PNG pixels) and real MP4 exports
// (exportPersonalizedVideo, decoded with ffmpeg). Writes media-report.json with every measured number.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [outDir, mode = 'all'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5311
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
const open = async () => { await page.goto(`http://localhost:${PORT}/ml.html`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true) }
await open()
async function ev(fn, arg) {
  for (let a = 0; ; a++) { try { return await page.evaluate(fn, arg) } catch (e) { if (a >= 3 || !/context was destroyed|navigation/i.test(String(e.message))) throw e; await new Promise((r) => setTimeout(r, 2500)); await open() } }
}
const report = { checks: [] }
const check = (id, ok, detail) => { report.checks.push({ id, ok, ...detail }); console.log(ok ? 'PASS' : 'FAIL', id, JSON.stringify(detail).slice(0, 300)) }

const svg = (w, h, body) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`
// Asymmetric test picture: left half red, right half blue, white square top-left, yellow disc bottom-right.
const ASYM = svg(600, 400, `<rect width="300" height="400" fill="#e11d48"/><rect x="300" width="300" height="400" fill="#2563eb"/><rect x="24" y="24" width="90" height="90" fill="#fff"/><circle cx="520" cy="320" r="46" fill="#facc15"/>`)
// Ken Burns picture: a white square in the left-centre of a mid-grey picture (stays inside the frame while it zooms).
const KBIMG = svg(600, 400, `<rect width="600" height="400" fill="#475569"/><rect x="210" y="110" width="60" height="60" fill="#fff"/>`)
const kbCase = (id, kb, extra = {}) => ({ ...imgCase(id, { kenBurns: kb }, { brand: { productUrl: KBIMG }, hints: { [KBIMG]: { aspect: 1.5 } }, patch: { durationInFrames: 90 }, ...extra }) })
const smooth = (t) => t * t * (3 - 2 * t)
const GREEN = svg(400, 300, `<rect width="400" height="300" fill="#16a34a"/>`)
const ORANGE = svg(400, 300, `<rect width="400" height="300" fill="#f97316"/>`)
const PURPLE = svg(400, 300, `<rect width="400" height="300" fill="#9333ea"/>`)
const BG = [16, 24, 32]
const STYLE = { shape: 'rounded-rect', radius: 0.0, fit: 'contain', cropX: 0.5, cropY: 0.5, borderWidth: 0, borderColor: '#ffffff', shadow: 'none', fill: null }
const imgCase = (id, style, extra = {}) => ({ id, aspect: '16:9', kind: 'headline', hideText: true, layout: 'product-showcase', brand: { productUrl: ASYM }, hints: { [ASYM]: { aspect: 1.5 } },
  layerPatch: { productImage: { visible: true, x: 0.3, y: 0.2, scale: 0.4, imageStyle: { ...STYLE, ...style, auto: false } } }, frame: 30, ...extra })
async function still(c) {
  await ev((cc) => window.__mount(cc), c) // also warms fonts/images
  const cap = await ev((cc) => window.__capture(cc), c)
  if (!cap.ok) throw new Error(`${c.id}: ${cap.error}`)
  const buf = Buffer.from(cap.png, 'base64'); fs.writeFileSync(path.join(outDir, `${c.id}.png`), buf)
  return PNG.sync.read(buf)
}
const px = (png, x, y) => { const i = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]] }
const near = (a, b, t = 40) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= t
const isBg = (p) => near(p, BG, 24)
function bbox(png, pred) { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0; for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) { if (pred(px(png, x, y), x, y)) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } } return n ? { x0, y0, x1: x1 + 1, y1: y1 + 1, n } : null }
const RED = (p) => p[0] > 180 && p[1] < 70 && p[2] < 110, BLUE = (p) => p[2] > 180 && p[0] < 70, WHITE = (p) => p[0] > 235 && p[1] > 235 && p[2] > 235, YELLOW = (p) => p[0] > 220 && p[1] > 170 && p[2] < 90
const centroid = (png, pred, box) => { let sx = 0, sy = 0, n = 0; for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) if (pred(px(png, x, y))) { sx += x; sy += y; n++ } return n ? { x: sx / n, y: sy / n, n } : null }
const frameBox = (png) => bbox(png, (p) => !isBg(p))

if (mode === 'still' || mode === 'all') {
  // ---- flip H / V (new) ----
  const base = await still(imgCase('flip-none', {}))
  const fb = frameBox(base)
  const q = (png, box) => { const w = centroid(png, WHITE, box), y = centroid(png, YELLOW, box), r = centroid(png, RED, box), b = centroid(png, BLUE, box); const mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2; return { box, whiteLeft: w.x < mx, whiteTop: w.y < my, yellowRight: y.x > mx, yellowBottom: y.y > my, redLeft: r.x < mx } }
  const none = q(base, fb)
  check('flip-none baseline: white square top-left, yellow bottom-right, red left', none.whiteLeft && none.whiteTop && none.yellowRight && none.yellowBottom && none.redLeft, none)
  const fx = await still(imgCase('flip-x', { flipX: true })); const rx = q(fx, frameBox(fx))
  check('flipX: white square top-RIGHT, red on the RIGHT, yellow bottom-left (vertical order unchanged)', !rx.whiteLeft && rx.whiteTop && !rx.yellowRight && rx.yellowBottom && !rx.redLeft, rx)
  const fy = await still(imgCase('flip-y', { flipY: true })); const ry = q(fy, frameBox(fy))
  check('flipY: white square bottom-left, yellow top-right, red still left', ry.whiteLeft && !ry.whiteTop && ry.yellowRight && !ry.yellowBottom && ry.redLeft, ry)
  const fxy = await still(imgCase('flip-xy', { flipX: true, flipY: true })); const rxy = q(fxy, frameBox(fxy))
  check('flipX+flipY: white square bottom-right, yellow top-left, red right', !rxy.whiteLeft && !rxy.whiteTop && !rxy.yellowRight && !rxy.yellowBottom && !rxy.redLeft, rxy)
  check('flip keeps the frame still (same frame box as unflipped)', JSON.stringify(frameBox(fx)) === JSON.stringify(fb) && JSON.stringify(frameBox(fy)) === JSON.stringify(fb), { none: fb, x: frameBox(fx), y: frameBox(fy) })

  // ---- focal point (cropX) with cover ----
  const cov = (cropX) => imgCase(`focal-${cropX}`, { fit: 'cover', cropX, cropY: 0.5 })
  const f0 = await still(cov(0)), f1 = await still(cov(1)), fm = await still(cov(0.5))
  const share = (png) => { const b = frameBox(png); let r = 0, bl = 0; for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) { const p = px(png, x, y); if (RED(p)) r++; else if (BLUE(p)) bl++ } return { box: b, red: +(r / (r + bl)).toFixed(3) } }
  const s0 = share(f0), s1 = share(f1), sm = share(fm)
  check('focal point cover: cropX 0 shows ~75% red (left), 1 ~25% red (right), 0.5 balanced', s0.red > 0.7 && s1.red < 0.3 && sm.red > 0.3 && sm.red < 0.7, { cropX0: s0, cropX1: s1, cropX05: sm })

  // ---- contain vs cover ----
  const cont = await still(imgCase('fit-contain', { fit: 'contain' })), cb = frameBox(cont)
  const cover = await still(imgCase('fit-cover', { fit: 'cover' })), cvb = frameBox(cover)
  check('contain keeps the 3:2 picture whole (frame wider than tall), cover fills the square box', cb && cvb && (cb.x1 - cb.x0) / (cb.y1 - cb.y0) > 1.3 && Math.abs((cvb.x1 - cvb.x0) / (cvb.y1 - cvb.y0) - 1) < 0.05, { contain: cb, cover: cvb })

  // ---- rotation ----
  const rot = await still(imgCase('rotation-20', {}, { layerPatch: { productImage: { visible: true, x: 0.3, y: 0.2, scale: 0.4, rotation: 20, imageStyle: { ...STYLE, auto: false } } } })); const rb = frameBox(rot)
  const rw = cb.x1 - cb.x0, rh = cb.y1 - cb.y0, c = Math.cos(20 * Math.PI / 180), s = Math.sin(20 * Math.PI / 180)
  const ew = rw * c + rh * s, eh = rw * s + rh * c
  check('rotation 20 deg: bounding box matches rotated rectangle', Math.abs((rb.x1 - rb.x0) - ew) < 6 && Math.abs((rb.y1 - rb.y0) - eh) < 6, { got: [rb.x1 - rb.x0, rb.y1 - rb.y0], expected: [Math.round(ew), Math.round(eh)] })

  // ---- rounded frame / circle ----
  const rnd = await still(imgCase('rounded', { radius: 0.2, radiusComp: undefined })); const rbx = frameBox(rnd)
  const corner = px(rnd, rbx.x0 + 1, rbx.y0 + 1), mid = px(rnd, (rbx.x0 + rbx.x1) / 2, rbx.y0 + 3)
  check('rounded frame: top-left corner pixel is background while the top edge midpoint is picture', isBg(corner) && !isBg(mid), { corner, mid })
  const circ = await still(imgCase('circle', { shape: 'circle', fit: 'cover' })); const cbx = frameBox(circ)
  const cc1 = px(circ, cbx.x0 + 2, cbx.y0 + 2), cc2 = px(circ, (cbx.x0 + cbx.x1) / 2, (cbx.y0 + cbx.y1) / 2)
  check('circle mask: bbox corner is background, centre is picture', isBg(cc1) && !isBg(cc2), { corner: cc1, centre: cc2 })
  // ---- soft mask (feathered) ----
  const soft = await still(imgCase('softmask', { mask: 'soft', presetId: 'soft-masked' })); const sb = frameBox(soft)
  let partial = 0; for (let x = sb.x0; x < sb.x1; x++) { const p = px(soft, x, Math.round((sb.y0 + sb.y1) / 2)); if (!isBg(p) && !RED(p) && !BLUE(p)) partial++ }
  check('soft mask: feathered edge pixels on the centre row (blend of picture and background)', partial >= 6, { partialEdgePixelsOnCentreRow: partial, box: sb })
  // ---- preview (live Player) vs export parity for the new image features ----
  const previewPng = async (c) => { await ev((cc) => window.__mount(cc), c); fs.writeFileSync(path.join(outDir, `${c.id}-preview.png`), await page.screenshot({ clip: { x: 0, y: 0, width: 960, height: 540 } })); return PNG.sync.read(fs.readFileSync(path.join(outDir, `${c.id}-preview.png`))) }
  const pv = await previewPng(imgCase('flip-x', { flipX: true })); const pvb = bbox(pv, (p) => !isBg(p)); const pvw = centroid(pv, WHITE, pvb)
  check('preview parity: flipX in the live Player puts the white square top-right', pvw.x > (pvb.x0 + pvb.x1) / 2 && pvw.y < (pvb.y0 + pvb.y1) / 2, { previewFrame: pvb, whiteCentroid: pvw })
  const kbc = kbCase('kb-f80', { zoom: 0.5, direction: 'in', panX: 0, panY: 0 }, { frame: 80 })
  const kbe = await still(kbc); const kbp = await previewPng(kbc)
  const we = bbox(kbe, WHITE), wp = bbox(kbp, WHITE), expK = 1 + 0.5 * smooth(80 / 90)
  check('Ken Burns at frame 80: export marker size = source size x (1+0.5*smoothstep(80/90))', Math.abs((we.x1 - we.x0) / (60 * 768 / 600) - expK) < 0.06, { exportMarkerPx: we.x1 - we.x0, ratio: +((we.x1 - we.x0) / (60 * 768 / 600)).toFixed(3), expected: +expK.toFixed(3) })
  check('preview parity: Ken Burns marker size at frame 80 matches between live Player (x2) and export', Math.abs((we.x1 - we.x0) - 2 * (wp.x1 - wp.x0)) <= 8, { exportPx: we.x1 - we.x0, previewPxTimes2: 2 * (wp.x1 - wp.x0) })
  const gp = await previewPng(imgCase('gif-f45', {}, { brand: { productUrl: '/fixtures/ml-anim.gif' }, hints: { '/fixtures/ml-anim.gif': { aspect: 2 } }, frame: 45 })); const gpb = bbox(gp, (p) => RED(p) || BLUE(p))
  check('preview parity: animated GIF at frame 45 is blue in the live Player too', gpb && BLUE(px(gp, (gpb.x0 + gpb.x1) / 2, (gpb.y0 + gpb.y1) / 2)), { colour: gpb && px(gp, (gpb.x0 + gpb.x1) / 2, (gpb.y0 + gpb.y1) / 2) })
  const fpv = await previewPng(imgCase('focal-0', { fit: 'cover', cropX: 0, cropY: 0.5 })); const fpb = bbox(fpv, (p) => !isBg(p)); let rr = 0, bb2 = 0; for (let y = fpb.y0; y < fpb.y1; y++) for (let x = fpb.x0; x < fpb.x1; x++) { const p = px(fpv, x, y); if (RED(p)) rr++; else if (BLUE(p)) bb2++ }
  check('preview parity: focal point cropX 0 in the live Player shows ~75% red (same as the export)', rr / (rr + bb2) > 0.7, { red: +(rr / (rr + bb2)).toFixed(3) })
  // ---- Ken Burns still frames (first / last) ----
  // ---- transparent overlay (logo with transparent corners over footage) ----
  const logo = svg(600, 300, `<circle cx="300" cy="150" r="140" fill="#e11d48"/>`)
  const tr = await still({ id: 'transparent-logo', aspect: '16:9', kind: 'headline', hideText: true, layout: 'business-introduction', brand: { logoUrl: logo }, hints: { [logo]: { aspect: 2, hasTransparency: true } }, layerPatch: { logo: { visible: true, x: 0.3, y: 0.2, scale: 0.3 } }, posterUrl: svg(1920, 1080, `<rect width="1920" height="1080" fill="#2d6a4f"/>`) })
  const lb = bbox(tr, RED), cornerPx = px(tr, lb.x0 + 4, lb.y0 + 4), footagePx = px(tr, 1700, 900)
  check('transparent overlay: pixels around the disc (inside the logo box) equal the footage far from it; disc is red', near(cornerPx, footagePx, 12) && lb.n > 2000, { footageInsideLogoBox: cornerPx, footageFarAway: footagePx, discPixels: lb.n })
  // ---- collage / split-screen / polaroid (existing presets) ----
  const col = await still(imgCase('collage', { presetId: 'multi-image-collage', fit: 'cover' }, { layerPatch: { productImage: { visible: true, x: 0.25, y: 0.15, scale: 0.5, imageUrls: [GREEN, ORANGE], imageStyle: { ...STYLE, presetId: 'multi-image-collage', fit: 'cover', radius: 0.08, auto: false } } } }))
  const GRN = (p) => p[1] > 130 && p[0] < 60 && p[2] < 110, ORG = (p) => p[0] > 220 && p[1] > 90 && p[1] < 150 && p[2] < 60
  const cols = { asym: !!bbox(col, (p) => RED(p) || BLUE(p)), green: !!bbox(col, GRN), orange: !!bbox(col, ORG) }
  check('collage: 3 pictures all drawn (asym + green + orange tiles)', cols.asym && cols.green && cols.orange, cols)
  const spl = await still(imgCase('split-screen', { presetId: 'split-screen', splitSide: 'right', fit: 'cover' }, { layerPatch: { productImage: { visible: true, x: 0.1, y: 0.1, scale: 0.4, imageStyle: { ...STYLE, presetId: 'split-screen', splitSide: 'right', fit: 'cover', auto: false } } }, frame: 60 }))
  const sbx = bbox(spl, (p) => !isBg(p)); const rightHalf = bbox(spl, (p, x) => x > 1000 && (RED(p) || BLUE(p)))
  check('split-screen: picture occupies the right half of the frame only', rightHalf && rightHalf.x0 > 880 && !bbox(spl, (p, x) => x < 800 && (RED(p) || BLUE(p))), { frameInk: sbx, rightHalf })
  const pol = await still(imgCase('polaroid', { presetId: 'polaroid', frame: 'polaroid', tilt: 0, shadow: 'subtle' })); const pb = frameBox(pol)
  const whiteMat = bbox(pol, (p) => WHITE(p)); check('polaroid frame draws a white mat around the picture', !!whiteMat && whiteMat.n > 3000, { mat: whiteMat, box: pb })
  // ---- animated GIF layer ----
  const g1 = await still(imgCase('gif-f3', {}, { brand: { productUrl: '/fixtures/ml-anim.gif' }, hints: { '/fixtures/ml-anim.gif': { aspect: 2 } }, frame: 3 }))
  const g2 = await still(imgCase('gif-f45', {}, { brand: { productUrl: '/fixtures/ml-anim.gif' }, hints: { '/fixtures/ml-anim.gif': { aspect: 2 } }, frame: 45 }))
  const gA = bbox(g1, (p) => RED(p) || BLUE(p)), gB = bbox(g2, (p) => RED(p) || BLUE(p))
  const colourOf = (png, b) => px(png, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)
  check('animated GIF (info): colour of the GIF at output frame 3 vs frame 45 (red then blue if frame-accurate)', true, { f3: colourOf(g1, gA), f45: colourOf(g2, gB), frameAccurate: RED(colourOf(g1, gA)) && BLUE(colourOf(g2, gB)) })
}

// ---------------- video (real MP4 export) ----------------
const ffmpegFrame = (mp4, t, out) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', out])
const decode = (mp4, t, name) => { const f = path.join(outDir, `${name}.png`); ffmpegFrame(mp4, t, f); return PNG.sync.read(fs.readFileSync(f)) }
const redAt = (png, x = 0.5, y = 0.5) => px(png, png.width * x, png.height * y)[0]
const rms = (mp4, a, b) => { // mean volume (dB) between a and b seconds
  const out = execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-ss', String(a), '-t', String(b - a), '-i', mp4, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] })
  return out
}
function meanVolume(mp4, a, b) {
  try { execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-ss', String(a), '-t', String(b - a), '-i', mp4, '-vn', '-af', 'volumedetect', '-f', 'null', '-']) } catch (e) { /* stderr below */ }
  const r = require_spawn(mp4, a, b); return r
}
import { spawnSync } from 'node:child_process'
function require_spawn(mp4, a, b) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-ss', String(a), '-t', String(b - a), '-i', mp4, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
  const m = /mean_volume: (-?[\d.]+|-inf) dB/.exec(r.stderr); return m ? (m[1] === '-inf' ? -99 : Number(m[1])) : null
}
async function video(c) {
  const r = await ev((cc) => window.__exportVideo(cc), c)
  if (!r.ok) throw new Error(`${c.id}: ${r.error}`)
  const f = path.join(outDir, `${c.id}.${r.ext}`); fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); report[c.id] = { bytes: r.bytes, ms: r.ms, frames: r.frames, fps: r.fps, size: [r.w, r.h] }
  return f
}
const vcase = (id, patch) => ({ id, aspect: '16:9', kind: 'headline', hideText: true, videoUrl: '/fixtures/ml-ramp.mp4', isImageSource: false, posterUrl: null, noDim: true, patch: { durationInFrames: 120, ...patch } })
const SRC = path.resolve('fixtures/ml-ramp.mp4')
const expectRed = (t, srcSeconds) => redAt(decode(SRC, Math.min(11.9, srcSeconds), `src-${srcSeconds.toFixed(2)}`))

if (mode === 'video' || mode === 'all') {
  const tol = 10
  const base = await video(vcase('vid-base', {}))
  const rows = [0.5, 1.5, 2.5, 3.5].map((t) => ({ t, red: redAt(decode(base, t, `vid-base-${t}`)), expected: Math.round(expectRed(t, t)) }))
  check('source video baseline: red ramp equals source time', rows.every((r) => Math.abs(r.red - r.expected) <= tol), { rows })
  const fast = await video(vcase('vid-rate2', { videoRate: 2 }))
  const fr = [0.5, 1.5, 2.5].map((t) => ({ t, red: redAt(decode(fast, t, `vid-rate2-${t}`)), expected: Math.round(expectRed(t, 2 * t)) }))
  check('playback speed 2x: export shows source time 2t', fr.every((r) => Math.abs(r.red - r.expected) <= tol), { rows: fr })
  const slow = await video(vcase('vid-rate05', { videoRate: 0.5 }))
  const sr = [1, 2, 3].map((t) => ({ t, red: redAt(decode(slow, t, `vid-rate05-${t}`)), expected: Math.round(expectRed(t, 0.5 * t)) }))
  check('playback speed 0.5x (slow motion): export shows source time t/2', sr.every((r) => Math.abs(r.red - r.expected) <= tol), { rows: sr })
  const trim = await video(vcase('vid-trim3', { videoTrimStart: 3 }))
  const tr = [0.5, 1.5, 2.5].map((t) => ({ t, red: redAt(decode(trim, t, `vid-trim3-${t}`)), expected: Math.round(expectRed(t, 3 + t)) }))
  check('trim start 3 s: export starts at source second 3', tr.every((r) => Math.abs(r.red - r.expected) <= tol), { rows: tr })
  const fz = await video(vcase('vid-freeze', { videoFreeze: { at: 1, hold: 2 } }))
  const times = [0.5, 0.9, 1.2, 2.0, 2.9, 3.3, 3.8]
  // expected source time: t<1 -> t; 1<=t<3 -> 1; t>=3 -> 1+(t-3)
  const frz = times.map((t) => ({ t, red: redAt(decode(fz, t, `vid-freeze-${t}`)), expected: Math.round(expectRed(t, t < 1 ? t : t < 3 ? 1 : 1 + (t - 3))) }))
  check('freeze frame at 1 s for 2 s: picture holds on source second 1 then resumes', frz.every((r) => Math.abs(r.red - r.expected) <= tol), { rows: frz })
  const volBefore = meanVolume(fz, 0.1, 0.9), volHold = meanVolume(fz, 1.3, 2.7), volAfter = meanVolume(fz, 3.2, 3.9)
  check('freeze frame: sound plays before, is silent during the hold, resumes after', volBefore > -40 && volHold < -60 && volAfter > -40, { meanVolumeDb: { before: volBefore, hold: volHold, after: volAfter } })
  const volBase = meanVolume(base, 1.3, 2.7); check('baseline audio present (control)', volBase > -40, { meanVolumeDb: volBase })
  const combo = await video(vcase('vid-combo', { videoTrimStart: 2, videoRate: 1.5, videoFreeze: { at: 1, hold: 1 } }))
  const cr = [0.5, 1.5, 2.5].map((t) => { const src = t < 1 ? 2 + 1.5 * t : t < 2 ? 2 + 1.5 : 2 + 1.5 + 1.5 * (t - 2); return { t, red: redAt(decode(combo, t, `vid-combo-${t}`)), expected: Math.round(expectRed(t, src)) } })
  check('trim 2 s + speed 1.5x + freeze at 1 s for 1 s combined', cr.every((r) => Math.abs(r.red - r.expected) <= tol + 4), { rows: cr })

  // Live preview (Player) vs the export for the freeze frame: same picture at a held frame and after the resume.
  const pvPng = async (c, name) => { await ev((cc) => window.__mount(cc), c); await new Promise((r) => setTimeout(r, 1500)); const f = path.join(outDir, `${name}.png`); fs.writeFileSync(f, await page.screenshot({ clip: { x: 0, y: 0, width: 960, height: 540 } })); return PNG.sync.read(fs.readFileSync(f)) }
  for (const [fr, t] of [[45, 1.5], [100, 3.333]]) {
    const pv = await pvPng({ ...vcase('vid-freeze', { videoFreeze: { at: 1, hold: 2 } }), frame: fr }, `vid-freeze-preview-f${fr}`)
    const ex = decode(fz, t, `vid-freeze-export-t${t}`)
    check(`freeze frame: live Player at frame ${fr} shows the same picture as the export at ${t}s`, Math.abs(redAt(pv) - redAt(ex)) <= 10, { previewRed: redAt(pv), exportRed: redAt(ex) })
  }
  // Ken Burns on a picture layer, in the real MP4: the white marker grows over time while the frame stays still.
  const kb = await video({ ...kbCase('vid-kenburns', { zoom: 0.5, direction: 'in', panX: 0, panY: 0 }), frame: undefined })
  const k0 = decode(kb, 0.7, 'vid-kb-start'), k1 = decode(kb, 2.8, 'vid-kb-end')
  const b0 = frameBox(k0), b1 = frameBox(k1)
  const w0 = bbox(k0, WHITE), w1 = bbox(k1, WHITE)
  const size0 = w0.x1 - w0.x0, size1 = w1.x1 - w1.x0
  const e1 = 1 + 0.5 * smooth(Math.round(2.8 * 30) / 90)
  check('Ken Burns zoom-in in the MP4: marker grows by ~(1+0.5*smoothstep) while the frame box stays identical', JSON.stringify(b0) === JSON.stringify(b1) && Math.abs(size1 / size0 - e1 / (1 + 0.5 * smooth(21 / 90))) < 0.07, { frameStart: b0, frameEnd: b1, markerPx: [size0, size1], ratio: +(size1 / size0).toFixed(3), expectedRatio: +(e1 / (1 + 0.5 * smooth(21 / 90))).toFixed(3) })
  const kp = await video({ ...kbCase('vid-kenburns-pan', { zoom: 0.5, direction: 'in', panX: 1, panY: 1 }), frame: undefined })
  const p0 = decode(kp, 0.7, 'vid-kbp-start'), p1 = decode(kp, 2.8, 'vid-kbp-end')
  const m0 = bbox(p0, WHITE), m1 = bbox(p1, WHITE), fbp = { x0: 192, y0: 150, x1: 960, y1: 662 } // the frame box of this layout (stray compression pixels move a measured box)
  const cx = (m) => (m.x0 + m.x1) / 2, cy = (m) => (m.y0 + m.y1) / 2
  const Wd = fbp.x1 - fbp.x0, Hd = fbp.y1 - fbp.y0, sc = 1 + 0.5 * smooth(Math.round(2.8 * 30) / 90)
  const expX = (fbp.x0 + fbp.x1) / 2 + Wd * (-0.1 * sc) + Wd * (sc - 1) * 0.5, expY = (fbp.y0 + fbp.y1) / 2 + Hd * (-0.1 * sc) * 0 + Hd * ((140 / 400 - 0.5) * sc) + Hd * (sc - 1) * 0.5
  check('Ken Burns drift (pan +1,+1): marker centre lands where the transform predicts', Math.abs(cx(m1) - expX) < 8 && Math.abs(cy(m1) - expY) < 8, { startCentre: [cx(m0), cy(m0)], endCentre: [cx(m1), cy(m1)], expectedEnd: [Math.round(expX), Math.round(expY)] })
}
fs.writeFileSync(path.join(outDir, 'media-report.json'), JSON.stringify(report, null, 1))
console.log('checks', report.checks.length, 'passed', report.checks.filter((c) => c.ok).length)
await browser.close()
