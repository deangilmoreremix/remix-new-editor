// Usage: PORT=5413 CHROMIUM_PATH=... node mp4design.mjs <outDir> <id> [--aspect 16:9] [--scale 1] [--frames 6,19,31,43,48,60,100]
// Exports a REAL MP4 of one registered design through exportPersonalizedVideo, decodes the frames with ffmpeg and compares each with the
// live preview screenshot at the same frame (and with the export still at that frame). Mismatch = summed RGB diff > 40 (as tplfix-compare).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const argv = process.argv.slice(2)
const outDir = argv[0]; fs.mkdirSync(outDir, { recursive: true })
const id = argv[1]
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d }
const aspect = opt('aspect', '16:9'), scale = Number(opt('scale', 1)), quality = opt('quality', '')
const PORT = process.env.PORT ?? 5413
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
if (argv.includes('--noprobe')) await page.evaluate(() => window.__masonryEdgeProbe(false))
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
const frames = opt('frames', '') ? opt('frames', '').split(',').map(Number) : [4, 12, 19, 26, 31, 38, 43, 46, 48, 50, 54, 60, 90, 120].filter((f) => f < info.frames)
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) }) // hold the whole composition (9:16 is 1920 tall)
const t0 = Date.now()
const r = await page.evaluate((c) => window.__cmpExportMp4(c), { id, aspect, scale, quality })
if (!r.ok) { console.log('EXPORT FAILED', r.error); process.exit(1) }
const base = `${id}-${aspect.replace(':', 'x')}-s${scale}${quality ? '-' + quality : ''}`
const mp4 = path.join(outDir, base + '.mp4'); fs.writeFileSync(mp4, Buffer.from(r.b64, 'base64'))
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames,r_frame_rate,bit_rate,codec_name', '-of', 'json', mp4]).toString()).streams[0]
console.log('exported', r.ext, 'ms', Date.now() - t0, 'bytes', fs.statSync(mp4).size, JSON.stringify(probe), 'comp', info.width + 'x' + info.height, 'frames', info.frames)
const W = info.width, H = info.height
let mp1 = null
if (scale < 1) { // scale below 1: also export the same design at scale 1 so the two videos can be compared with each other (isolates the scale from the preview/export difference)
  const r1 = await page.evaluate((c) => window.__cmpExportMp4(c), { id, aspect, scale: 1, quality })
  mp1 = path.join(outDir, base + '-ref1.mp4'); fs.writeFileSync(mp1, Buffer.from(r1.b64, 'base64'))
}
const rows = []
for (const frame of frames) {
  const dec = path.join(outDir, `${base}-f${frame}-dec.png`)
  // decode and scale back to the composition size when the export scale was below 1
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `select=eq(n\\,${frame}),scale=${W}:${H}:flags=lanczos`, '-frames:v', '1', dec])
  await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
  const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H } }))
  const d = PNG.sync.read(fs.readFileSync(dec))
  const cap = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
  const e = PNG.sync.read(Buffer.from(cap.png, 'base64'))
  const cmp = (a, b) => { let n = 0, sum = 0; for (let k = 0; k < a.data.length; k += 4) { const dd = Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1]) + Math.abs(a.data[k + 2] - b.data[k + 2]); if (dd > 40) n++; sum += dd } return { pct: +(100 * n / (a.width * a.height)).toFixed(2), mad: +(sum / (a.data.length / 4 * 3)).toFixed(3) } }
  // After a 5x5 box blur the H.264 block / ringing noise on glyph edges mostly cancels, geometry (a wrong position, a missing fragment) does not.
  const blur = (im) => { const W = im.width, H = im.height, out = new Uint8ClampedArray(im.data.length), R = 2
    const tmp = new Float32Array(im.data.length)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let a = 0, n = 0; for (let k = -R; k <= R; k++) { const xx = x + k; if (xx < 0 || xx >= W) continue; a += im.data[(y * W + xx) * 4 + c]; n++ } tmp[(y * W + x) * 4 + c] = a / n }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let a = 0, n = 0; for (let k = -R; k <= R; k++) { const yy = y + k; if (yy < 0 || yy >= H) continue; a += tmp[(yy * W + x) * 4 + c]; n++ } out[(y * W + x) * 4 + c] = a / n }
    return { width: W, height: H, data: out } }
  const bp = blur(p), bd = blur(d), be = blur(e)
  // Frame-offset check: is the decoded frame n really composition frame n? (compare the decoded n-1 / n+1 with the still of frame n)
  const offs = {}
  for (const o of [-1, 1]) { const f2 = path.join(outDir, `${base}-off.png`); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `select=eq(n\\,${frame + o}),scale=${W}:${H}:flags=lanczos`, '-frames:v', '1', f2]); offs[o] = cmp(blur(PNG.sync.read(fs.readFileSync(f2))), be).pct; fs.unlinkSync(f2) }
  let scaleVsOne = null
  if (mp1) { const f1 = path.join(outDir, `${base}-ref1.png`); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp1, '-vf', `select=eq(n\\,${frame}),scale=${W}:${H}:flags=lanczos`, '-frames:v', '1', f1]); const d1 = blur(PNG.sync.read(fs.readFileSync(f1))); scaleVsOne = { blurredVsScale1: cmp(bd, d1).pct, blurredScale1VsPreview: cmp(d1, bp).pct }; fs.unlinkSync(f1) }
  const row = { scaleVsOne, offsetCheckBlurMp4VsStill: offs, frame, mp4VsPreview: cmp(d, p), stillVsPreview: cmp(e, p), mp4VsStill: cmp(d, e), blurMp4VsPreview: cmp(bd, bp), blurStillVsPreview: cmp(be, bp) }
  if (scale === 1 && row.mp4VsPreview.pct > 1) { fs.writeFileSync(path.join(outDir, `${base}-f${frame}-preview.png`), PNG.sync.write(p)) } else fs.unlinkSync(dec)
  rows.push(row)
  console.log(String(frame).padStart(4), 'mp4/preview', row.mp4VsPreview.pct + '% mad' + row.mp4VsPreview.mad, '| still/preview', row.stillVsPreview.pct + '%', '| mp4/still', row.mp4VsStill.pct + '%', '|| scaleVsOne', JSON.stringify(row.scaleVsOne), '|| off', JSON.stringify(row.offsetCheckBlurMp4VsStill), 'blurred: mp4/preview', row.blurMp4VsPreview.pct + '% still/preview', row.blurStillVsPreview.pct + '%')
}
fs.writeFileSync(path.join(outDir, base + '.json'), JSON.stringify({ id, aspect, scale, probe, rows }, null, 1))
fs.unlinkSync(mp4); if (mp1) fs.unlinkSync(mp1)
await browser.close()
