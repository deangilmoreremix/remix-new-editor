// Usage: PORT=5333 CHROMIUM_PATH=/opt/pw-browsers/chromium node ui3-pip-cuts.mjs <outDir>
// Real Chromium + real mouse on the REAL OverlayEditor (vlayers-ui.html): (a) the cut-list timeline strip with a WebAudio waveform
// (drag edges, drag a piece, click to place the marker, split) and (b) adding a picture-in-picture clip from an uploaded FILE and the
// real video frame it shows on the still stage.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1500 } })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
const external = []; page.on('request', (r) => { const u = r.url(); if (!u.startsWith(`http://localhost:${process.env.PORT ?? 5333}`) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u) })
await page.goto(`http://localhost:${process.env.PORT ?? 5333}/vlayers-ui.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 })
await page.getByRole('button', { name: 'Skip tour' }).click().catch(() => {})
await page.waitForTimeout(1500)
const results = []
const check = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail !== undefined ? JSON.stringify(detail).slice(0, 300) : '') }
const settings = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__settings)))
const T = (id) => page.getByTestId(id)

// ── cut list timeline strip ──
await T('footage-timing-toggle').click()
await page.waitForSelector('[data-testid="footage-timeline-strip"]', { timeout: 15000 })
await page.waitForFunction(() => document.querySelector('[data-testid="footage-timeline-strip"]')?.getAttribute('data-wave') !== 'loading', null, { timeout: 20000 })
const wave = await T('footage-timeline-strip').getAttribute('data-wave')
const ink = await page.evaluate(() => { const c = document.querySelector('[data-testid="footage-timeline-wave"]'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; const cols = new Set(); for (let i = 3; i < d.length; i += 4) if (d[i] > 0) { n++; cols.add(((i - 3) / 4) % c.width) } return { n, cols: cols.size, w: c.width } })
check('waveform decoded in the browser (WebAudio) and drawn: data-wave=ready, drawn pixels in most columns', wave === 'ready' && ink.cols > ink.w * 0.5, { wave, ...ink })
const sb = await T('footage-timeline-strip').boundingBox()
const xAt = (t) => sb.x + (t / 12) * sb.width
const y = sb.y + sb.height / 2
// click at 4 s -> marker, split
await page.mouse.click(xAt(4), y); await page.waitForTimeout(150)
const mk = await T('footage-timeline-marker').boundingBox()
check('real click on the strip places the marker at the clicked time (4 s +-0.3)', Math.abs((mk.x + 1 - sb.x) / sb.width * 12 - 4) < 0.3, { markerX: mk.x, expected: xAt(4) })
await T('footage-timeline-split').click(); await page.waitForTimeout(250)
let s = await settings()
check('Split at marker (whole clip, no pieces yet) saves two pieces 0-4 and 4-12; length follows', s.videoSegments?.length === 2 && Math.abs(s.videoSegments[0].end - 4) < 0.3 && s.videoSegments[1].end === 12 && s.durationInFrames === Math.round(12 * s.fps), { segs: s.videoSegments, dur: s.durationInFrames })
const p1end = s.videoSegments[0].end
// drag the end handle of piece 1 from ~4 s to 2 s
const h = await T('footage-timeline-end-0').boundingBox()
await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down(); await page.mouse.move(xAt(2), h.y + h.height / 2, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(250)
s = await settings()
check('dragging piece 1 end handle with the mouse trims it to ~2 s (+-0.3)', Math.abs(s.videoSegments[0].end - 2) < 0.3 && s.videoSegments[0].start === 0, { before: p1end, after: s.videoSegments[0] })
// drag body of piece 2 left? piece 2 4-12 cannot move (full to end). Shorten it first by number via drag of its end handle to 9 s, then slide body by -2 s
const he = await T('footage-timeline-end-1').boundingBox()
await page.mouse.move(he.x + he.width / 2, he.y + he.height / 2); await page.mouse.down(); await page.mouse.move(xAt(9), he.y + he.height / 2, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(250)
s = await settings()
const seg2 = s.videoSegments[1]
check('dragging piece 2 end handle trims it to ~9 s', Math.abs(seg2.end - 9) < 0.3 && seg2.start === 4, { seg2 })
const pb = await T('footage-timeline-piece-1').boundingBox()
await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height * 0.75); await page.mouse.down(); await page.mouse.move(pb.x + pb.width / 2 + (3 / 12) * sb.width, pb.y + pb.height * 0.75, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(250)
s = await settings()
const seg2b = s.videoSegments[1]
check('dragging piece 2 body 3 s right slides it (start ~7, length kept 5 s, clamped to the clip)', Math.abs(seg2b.start - 7) < 0.4 && Math.abs((seg2b.end - seg2b.start) - (seg2.end - seg2.start)) < 0.02, { before: seg2, after: seg2b })
check('number boxes show the same values the strip edited', (await T('footage-cut-end-0').inputValue()) === String(s.videoSegments[0].end) && (await T('footage-cut-start-1').inputValue()) === String(seg2b.start))
await page.mouse.click(xAt(8), y); await page.waitForTimeout(100)
await T('footage-timeline-split').click(); await page.waitForTimeout(250)
s = await settings()
check('click inside piece 2 + Split at marker gives three pieces', s.videoSegments.length === 3, { segs: s.videoSegments })
await T('footage-timeline').screenshot({ path: `${outDir}/ui3-timeline-strip.png` })
await page.screenshot({ path: `${outDir}/ui3-cuts-panel.png`, clip: { x: 0, y: 0, width: 1500, height: 1100 } })
await T('footage-cut-clear').click(); await page.waitForTimeout(150)

// ── picture-in-picture from a file ──
await T('video-layers-toggle').click()
await T('video-layer-file').setInputFiles({ name: 'notvideo.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }); await page.waitForTimeout(200)
check('a non-video file is refused with a message and nothing saved', (await T('video-layer-message').count()) === 1 && (await settings()).videoLayers === undefined)
await T('video-layer-file').setInputFiles(path.resolve('fixtures/vl-count.mp4')); await page.waitForTimeout(800)
s = await settings()
const l = s.videoLayers?.[0]
check('choosing a file adds a video layer (muted, name = file name, blob: address) and selects it', s.videoLayers?.length === 1 && l.muted === true && l.name === 'vl-count.mp4' && l.src.startsWith('blob:'), { name: l?.name, src: l?.src?.slice(0, 30) })
await page.waitForSelector('[data-testid="video-poster"][data-poster-state="ready"]', { timeout: 15000 }).catch(() => {})
const ps = await T('video-poster').getAttribute('data-poster-state')
check('the still stage shows a real video element for the layer (poster ready), not a label box', ps === 'ready', { state: ps })
await page.waitForTimeout(500)
const box = await T(`overlay-item-${l.id}`).boundingBox()
await page.screenshot({ path: `${outDir}/ui3-pip-stage.png`, clip: { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 20), width: box.width + 40, height: box.height + 40 } })
// Real frame check: vl-count.mp4's red channel climbs with time (about 0 at 0 s, 80 at 4 s, 160 at 8 s). The stage box must show the
// frame at "Start its clip at", measured from the actual screenshot pixels, and must match ffmpeg's decode of the same file.
const meanRed = async (name) => {
  const bb = await T(`overlay-item-${l.id}`).boundingBox()
  const f = `${outDir}/${name}.png`
  await page.screenshot({ path: f, clip: { x: bb.x + bb.width * 0.2, y: bb.y + bb.height * 0.3, width: bb.width * 0.6, height: bb.height * 0.4 } })
  const png = PNG.sync.read(fs.readFileSync(f)); let r = 0, g = 0, bl = 0, n = 0
  for (let i = 0; i < png.data.length; i += 4) { r += png.data[i]; g += png.data[i + 1]; bl += png.data[i + 2]; n++ }
  return [r / n, g / n, bl / n].map((v) => Math.round(v))
}
const src = path.resolve('fixtures/vl-count.mp4')
const ff = (t) => { const o = execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', src, '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); return [o[0], o[1], o[2]] }
const rows = []
for (const t of [0, 4, 8]) {
  await T('video-layer-trim').fill(String(t)); await page.waitForTimeout(900)
  const got = await meanRed(`ui3-pip-stage-t${t}`), want = ff(t)
  rows.push({ trimStart: t, stageRGB: got, ffmpegRGB: want })
}
check('stage box shows the REAL frame at "Start its clip at" 0/4/8 s: mean RGB within 25 of ffmpeg decode, and red climbs', rows.every((r) => r.stageRGB.every((v, i) => Math.abs(v - r.ffmpegRGB[i]) <= 25)) && rows[0].stageRGB[0] + 40 < rows[1].stageRGB[0] && rows[1].stageRGB[0] + 40 < rows[2].stageRGB[0], rows)
const bb2 = await T(`overlay-item-${l.id}`).boundingBox()
await page.screenshot({ path: `${outDir}/ui3-pip-stage.png`, clip: { x: Math.max(0, bb2.x - 20), y: Math.max(0, bb2.y - 20), width: bb2.width + 40, height: bb2.height + 40 } })
const after = await page.evaluate(() => document.querySelector('[data-testid="video-poster"]').currentTime)
check('poster element seeked to the trim point (currentTime 8)', Math.abs(after - 8) < 0.1, { after })
// URL path still works
await T('video-layer-url').fill('/fixtures/vl-count.mp4'); await T('video-layer-add').click(); await page.waitForTimeout(500)
check('adding by link still works (2 layers)', (await settings()).videoLayers?.length === 2)
check('no page errors', errors.length === 0, { errors })
check('no requests left the local server (0 external)', external.length === 0, { external })
fs.writeFileSync(`${outDir}/ui3-pip-cuts-report.json`, JSON.stringify(results, null, 1))
console.log('checks', results.length, 'passed', results.filter((r) => r.pass).length)
await browser.close()
