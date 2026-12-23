// Usage: PORT=5341 CHROMIUM_PATH=/opt/pw-browsers/chromium node ml/vl-images.mjs <outDir>
// Collage tile focal point (cropX/cropY now an explicit placement, not CSS object-position) and animated WebP: stills through the production
// export path (captureCompositionFrame) and the live Player, decoded PNG pixels.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5341
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/ml.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = { checks: [] }
const check = (id, ok, detail) => { report.checks.push({ id, ok, ...detail }); console.log(ok ? 'PASS' : 'FAIL', id, JSON.stringify(detail).slice(0, 400)) }
const svg = (w, h, body) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`
const px = (png, x, y) => { const i = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]] }
const RED = (p) => p[0] > 180 && p[1] < 70 && p[2] < 110, BLUE = (p) => p[2] > 180 && p[0] < 70
const ASYM = svg(600, 400, `<rect width="300" height="400" fill="#e11d48"/><rect x="300" width="300" height="400" fill="#2563eb"/>`)
const GREEN = svg(400, 300, `<rect width="400" height="300" fill="#16a34a"/>`), ORANGE = svg(400, 300, `<rect width="400" height="300" fill="#f97316"/>`)
const STYLE = { shape: 'rounded-rect', radius: 0.08, fit: 'cover', cropX: 0.5, cropY: 0.5, borderWidth: 0, borderColor: '#ffffff', shadow: 'none', fill: null, presetId: 'multi-image-collage', auto: false }
const collage = (id, cropX, withAspect) => ({ id, aspect: '16:9', kind: 'headline', hideText: true, layout: 'product-showcase', noDim: true, brand: { productUrl: ASYM },
  hints: withAspect ? { [ASYM]: { aspect: 1.5 }, [GREEN]: { aspect: 4 / 3 }, [ORANGE]: { aspect: 4 / 3 } } : {}, frame: 30,
  layerPatch: { productImage: { visible: true, x: 0.25, y: 0.15, scale: 0.5, imageUrls: [GREEN, ORANGE], imageStyle: { ...STYLE, cropX } } } })
async function still(c) {
  await page.evaluate((cc) => window.__mount(cc), c)
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cap.ok) throw new Error(`${c.id}: ${cap.error}`)
  const buf = Buffer.from(cap.png, 'base64'); fs.writeFileSync(path.join(outDir, `${c.id}.png`), buf); return PNG.sync.read(buf)
}
async function previewPng(c) { await page.evaluate((cc) => window.__mount(cc), c); await new Promise((r) => setTimeout(r, 1800)); const f = path.join(outDir, `${c.id}-preview.png`); fs.writeFileSync(f, await page.screenshot({ clip: { x: 0, y: 0, width: 960, height: 540 } })); return PNG.sync.read(fs.readFileSync(f)) }
// share of red vs blue among the picture's own pixels (the first tile holds the red/blue picture)
const share = (png) => { let r = 0, b = 0; for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) { const p = px(png, x, y); if (RED(p)) r++; else if (BLUE(p)) b++ } return { red: r, blue: b, redShare: +(r / Math.max(1, r + b)).toFixed(3) } }
const x0 = await still(collage('collage-cropx0', 0, true)), x1 = await still(collage('collage-cropx1', 1, true)), xm = await still(collage('collage-cropx05', 0.5, true))
const s0 = share(x0), s1 = share(x1), sm = share(xm)
check('collage tile focal point (aspect known): cropX 0 shows more red than 0.5, cropX 1 less (export)', s0.redShare > sm.redShare + 0.05 && s1.redShare < sm.redShare - 0.05, { cropX0: s0, cropX05: sm, cropX1: s1 })
// control: what the OLD object-position path does in the export (no aspect hint -> fallback keeps object-position)
const o0 = await still(collage('collage-old-cropx0', 0, false)), o1 = await still(collage('collage-old-cropx1', 1, false))
const so0 = share(o0), so1 = share(o1)
check('control (no aspect hint, old object-position path): export ignores the focal point (cropX 0 and 1 identical)', so0.redShare === so1.redShare, { cropX0: so0, cropX1: so1 })
const p0 = await previewPng(collage('collage-cropx0', 0, true)), p1 = await previewPng(collage('collage-cropx1', 1, true))
const ps0 = share(p0), ps1 = share(p1)
check('collage preview (live Player) matches the export direction: cropX 0 redder than cropX 1, within 0.08 of the export share', ps0.redShare > ps1.redShare + 0.05 && Math.abs(ps0.redShare - s0.redShare) < 0.08 && Math.abs(ps1.redShare - s1.redShare) < 0.08, { previewCropX0: ps0, previewCropX1: ps1, exportCropX0: s0.redShare, exportCropX1: s1.redShare })

// ---- animated WebP ----
const WEBP = '/fixtures/vl-anim.webp'
const wcase = (f, extra = {}) => ({ id: `webp-f${f}`, aspect: '16:9', kind: 'headline', hideText: true, layout: 'product-showcase', noDim: true, brand: { productUrl: WEBP }, hints: { [WEBP]: { aspect: 2 } }, frame: f,
  layerPatch: { productImage: { visible: true, x: 0.3, y: 0.2, scale: 0.4, imageStyle: { shape: 'rounded-rect', radius: 0, fit: 'contain', cropX: 0.5, cropY: 0.5, borderWidth: 0, borderColor: '#fff', shadow: 'none', fill: null, auto: false } } }, ...extra })
const colour = (png) => { let rr = 0, bb = 0; for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) { const p = px(png, x, y); if (RED(p)) rr++; else if (BLUE(p)) bb++ } return { redPx: rr, bluePx: bb, dominant: rr > bb ? 'red' : bb > rr ? 'blue' : 'none' } }
const rows = {}
for (const f of [3, 45, 75]) rows[f] = { export: colour(await still(wcase(f))), preview: colour(await previewPng(wcase(f))) }
check('animated WebP: single-frame export of frame 3 is red and of frame 45 is blue (the pictures differ over time)', rows[3].export.dominant === 'red' && rows[45].export.dominant === 'blue', rows)
check('animated WebP: live Player agrees with the still export at frames 3, 45, 75', [3, 45, 75].every((f) => rows[f].preview.dominant === rows[f].export.dominant), rows)
// Real MP4 export (frames rendered in order, as a user's download): red 0-1 s, blue 1-2 s, then the loop should be red again at 2-3 s.
import { execFileSync } from 'node:child_process'
const r = await page.evaluate((cc) => window.__exportVideo(cc), { ...wcase(0), id: 'webp-mp4', patch: { durationInFrames: 150 }, frame: undefined })
if (!r.ok) throw new Error(r.error)
const mp4 = path.join(outDir, 'webp-mp4.' + r.ext); fs.writeFileSync(mp4, Buffer.from(r.b64, 'base64'))
// Sample every 0.1 s, 0.1..4.9 s, with ffmpeg at reduced size.
const seq = []
for (let i = 1; i < 50; i++) {
  const t = i / 10
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'scale=192:108', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 })
  let r = 0, b = 0
  for (let k = 0; k < raw.length; k += 3) { const p = [raw[k], raw[k + 1], raw[k + 2]]; if (RED(p)) r++; else if (BLUE(p)) b++ }
  seq.push(r > b && r > 50 ? 'R' : b > r && b > 50 ? 'B' : '-')
}
const s = seq.join('')
const firstBlue = (s.indexOf('B') + 1) / 10, backToRed = (s.indexOf('R', s.indexOf('B')) + 1) / 10
check('animated WebP in the MP4: the picture changes over time (red, then blue, then red again after the 2 s loop)', /^R+B+R+B+R+B*/.test(s), { sequenceEvery0_1s_from_0_1: s, firstBlueAt: firstBlue, redAgainAt: backToRed })
check('animated WebP in the MP4: period is the animation length (red returns at 2.0 s and 4.0 s)', Math.abs(backToRed - 2.0) < 0.15 && s[39] === 'R' && s[40] === 'R', { redAgainAt: backToRed, at4_0: s.slice(38, 42) })
// INFO (not a pass/fail claim): Remotion AnimatedImage picks the frame whose start time is CLOSEST to the current time, not the frame that contains it.
// For this 2 x 1000 ms animation the red frame therefore shows until ~0.5 s instead of 1.0 s.
report.info = { animatedImageFrameSelection: 'closest start time (remotion 4.0.540 decode-image.ts getFrame)', redFrameDurationInAnimationS: 1.0, redVisibleUntilS: firstBlue, sequence: s }
fs.writeFileSync(path.join(outDir, 'vl-images-report.json'), JSON.stringify(report, null, 1))
console.log('checks', report.checks.length, 'passed', report.checks.filter((c) => c.ok).length)
await browser.close()
