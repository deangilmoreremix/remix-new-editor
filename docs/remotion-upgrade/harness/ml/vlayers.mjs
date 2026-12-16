// Usage: PORT=5341 CHROMIUM_PATH=/opt/pw-browsers/chromium node ml/vlayers.mjs <outDir>
// Real-Chromium MP4 export proof of cuts/sequence (settings.videoSegments) and picture-in-picture video layers (settings.videoLayers).
// Fixture: fixtures/vl-count.mp4, 12 s 640x360 30 fps. Picture: red = 20 x source seconds, blue = 255 x (1 - frac(second)), frame/time text.
// Sound: a tone of 300 + 100 x floor(second) Hz plus a 3 kHz click at every whole second. Every export is decoded with ffmpeg.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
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
const px = (png, x, y) => { const i = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]] }
const decode = (mp4, t, name) => { const f = path.join(outDir, `${name}.png`); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', f]); return PNG.sync.read(fs.readFileSync(f)) }
const py = (...args) => JSON.parse(execFileSync('python3', ['ml/vl-audio.py', ...args], { encoding: 'utf8' }))
const SRC = '/fixtures/vl-count.mp4'
const RAMP = '/fixtures/ml-ramp.mp4'
const vcase = (id, over = {}) => ({ id, aspect: '16:9', kind: 'headline', hideText: true, videoUrl: SRC, isImageSource: false, posterUrl: null, noDim: true, ...over })
async function exportMp4(c) {
  const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
  if (!r.ok) throw new Error(`${c.id}: ${r.error}`)
  const f = path.join(outDir, `${c.id}.${r.ext}`); fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  report[c.id] = { bytes: r.bytes, ms: r.ms, frames: r.frames, fps: r.fps, size: [r.w, r.h] }
  return f
}
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,nb_frames', '-of', 'json', f], { encoding: 'utf8' }))

// ───────────── 1. cuts / sequence ─────────────
const SEGS = [{ start: 6, end: 8 }, { start: 1, end: 3 }, { start: 9, end: 11, rate: 2 }] // output: 2 s + 2 s + 1 s = 150 frames
const cut = await exportMp4(vcase('cuts-a', { patch: { durationInFrames: 150, videoSegments: SEGS } }))
report.cutsProbe = probe(cut)
// expected source second for an output second t
const srcAt = (t) => (t < 2 ? 6 + t : t < 4 ? 1 + (t - 2) : 9 + 2 * (t - 4))
const SRCFILE = path.resolve('fixtures/vl-count.mp4')
// expected pixel = the SOURCE file decoded at the source second the cut list predicts (red and blue: blue is the within-second phase)
const rows = [0.25, 0.75, 1.5, 1.95, 2.05, 2.5, 3.5, 3.95, 4.05, 4.25, 4.75].map((t) => {
  const p = decode(cut, t, `cuts-a-${t}`); const [r, , b] = px(p, p.width * 0.5, p.height * 0.7)
  const expSrc = srcAt(t)
  const e = decode(SRCFILE, Math.min(11.95, expSrc), `cuts-src-${t}`); const [er, , eb] = px(e, e.width * 0.5, e.height * 0.7)
  // a wrong segment would be seconds away: nearest neighbours (+-1 s) of the source for contrast
  const wrong = decode(SRCFILE, Math.min(11.9, expSrc + 1), `cuts-wrong-${t}`); const [wr] = px(wrong, wrong.width * 0.5, wrong.height * 0.7)
  return { t, outRed: r, srcRedAtExpected: er, outBlue: b, srcBlueAtExpected: eb, srcRedOneSecondOff: wr, expectedSourceSeconds: +expSrc.toFixed(2) }
})
check('cuts: decoded output frames equal the source frames at the times the cut list predicts, for segments [6-8],[1-3],[9-11 at 2x] (blue = phase within 12; red within 18, closer than the frame one second away; the browser limited-range handling lowers dark reds by up to 16)', rows.every((r) => Math.abs(r.outRed - r.srcRedAtExpected) <= 18 && Math.abs(r.outRed - r.srcRedAtExpected) < Math.abs(r.outRed - r.srcRedOneSecondOff) && Math.abs(r.outBlue - r.srcBlueAtExpected) <= 12), { rows })
const dur = Number(report.cutsProbe.format.duration)
check('cuts: exported duration is the total of the segments (5 s), not the 12 s source', Math.abs(dur - 5) < 0.15, { duration: dur })
// The frame-number overlay text itself: visually compare via source frame numbers: the overlay prints source frame; cropping the text row to compare against source frames
// Sound follows segments: tone = 300 + 100 x floor(source second)
const win = (a, b) => py('freq', cut, a, b, '900,1000,400,500,1300')
const aud = [
  { t: [0.2, 0.8], expectHz: 900 }, { t: [1.2, 1.8], expectHz: 1000 }, { t: [2.2, 2.8], expectHz: 400 }, { t: [3.2, 3.8], expectHz: 500 },
]
const audRows = aud.map((a) => ({ window: a.t, expectHz: a.expectHz, ...win(...a.t) }))
check('cuts: audio follows the segments (tone = 300 + 100 x source second: 900, 1000, 400, 500 Hz)', audRows.every((r) => Math.abs(r.peakHz - r.expectHz) <= 20), { audRows })
const seg3 = py('freq', cut, 4.05, 4.45, '1200,2400,1300,1400')
report.cuts3rdSegmentAudio = seg3
const clicks = py('clicks', cut)
const expectedClicks = [0, 1, 2, 3, 4, 4.5, 5] // source whole-seconds 6,7 | 1,2 (+3 boundary) | 10 at 2x -> 4.5
check('cuts: 3 kHz source clicks land at the output times the segments predict (0,1 | 2,3 | 4.5 s)', [0, 1, 2, 3, 4.5].every((e) => clicks.some((c) => Math.abs(c - e) < 0.08)), { clicksFound: clicks, expectedAround: expectedClicks })
// The source click at src 3.0 (end of segment 2) must NOT appear at output 4.0 ... segment 2 ends at 3 exclusive; and src 8.0 must not appear at 2.0 (seg1 end)
check('cuts: source seconds outside the segments are not heard as clicks (no extra clicks: 2.0 is the start of seg 2 = src 1.0, still allowed)', clicks.length <= 7, { count: clicks.length })

// Preview vs export of a cut frame: live Player at a frame in segment 2
const pv = async (c, name) => { await page.evaluate((cc) => window.__mount(cc), c); await new Promise((r) => setTimeout(r, 2500)); const f = path.join(outDir, `${name}.png`); fs.writeFileSync(f, await page.screenshot({ clip: { x: 0, y: 0, width: 960, height: 540 } })); return PNG.sync.read(fs.readFileSync(f)) }
for (const [frame, t] of [[75, 2.5], [20, 20 / 30]]) {
  const pp = await pv({ ...vcase('cuts-a', { patch: { durationInFrames: 150, videoSegments: SEGS } }), frame }, `cuts-preview-f${frame}`)
  const [pr] = px(pp, pp.width * 0.5, pp.height * 0.7)
  check(`cuts: live Player at frame ${frame} shows source second ${srcAt(t).toFixed(2)}`, Math.abs(pr - 20 * srcAt(t)) <= 14, { previewRed: pr, expectedRed: Math.round(20 * srcAt(t)) })
}
// A project without videoSegments plays exactly as before (control: first second of the source)
const ctrl = await exportMp4(vcase('cuts-none', { patch: { durationInFrames: 60 } }))
const c0 = decode(ctrl, 0.5, 'cuts-none-0.5'); check('control: no videoSegments -> plays from source second 0 (blue ~ 128 at 0.5 s: second-0 phase)', Math.abs(px(c0, c0.width * 0.5, c0.height * 0.7)[2] - 128) <= 25, { px: px(c0, c0.width * 0.5, c0.height * 0.7) })

// ───────────── 2. picture-in-picture video layer ─────────────
const PIP = { id: 'videolayer-1', name: 'vl-count', src: SRC, visible: true, x: 0.75, y: 0.75, width: 0.3, aspect: 16 / 9, rotation: 0, opacity: 1, radius: 0.06, trimStart: 4, rate: 1, muted: false, volume: 1, startFrame: 30, endFrame: 89 }
const mainOnly = await exportMp4({ ...vcase('pip-main', { videoUrl: RAMP }), patch: { durationInFrames: 120 } })
const withPip = await exportMp4({ ...vcase('pip-on', { videoUrl: RAMP }), patch: { durationInFrames: 120, videoLayers: [PIP] } })
const withPipMuted = await exportMp4({ ...vcase('pip-muted', { videoUrl: RAMP }), patch: { durationInFrames: 120, videoLayers: [{ ...PIP, muted: true }] } })
const diffBox = (a, b) => { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = (y * a.width + x) * 4; if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } } return n ? { x0, y0, x1: x1 + 1, y1: y1 + 1, n } : null }
const W = 1920, H = 1080, bw = Math.round(0.3 * W), bh = Math.round(bw / (16 / 9))
const expBox = { x0: Math.round(0.75 * W - bw / 2), y0: Math.round(0.75 * H - bh / 2), x1: Math.round(0.75 * W + bw / 2), y1: Math.round(0.75 * H + bh / 2) }
const tBefore = 0.5, tIn1 = 1.5, tIn2 = 2.5, tAfter = 3.5 // start 30 f = 1.0 s, end 89 f = 2.97 s
const frames = {}
for (const t of [tBefore, tIn1, tIn2, tAfter]) frames[t] = { on: decode(withPip, t, `pip-on-${t}`), off: decode(mainOnly, t, `pip-main-${t}`) }
const bBefore = diffBox(frames[tBefore].on, frames[tBefore].off), bIn1 = diffBox(frames[tIn1].on, frames[tIn1].off), bIn2 = diffBox(frames[tIn2].on, frames[tIn2].off), bAfter = diffBox(frames[tAfter].on, frames[tAfter].off)
check('PiP: nothing drawn before its start frame (t=0.5 s) and after its end frame (t=3.5 s)', !bBefore && !bAfter, { before: bBefore, after: bAfter })
const near = (a, b, t) => Math.abs(a - b) <= t
const sum3 = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
check('PiP: window box at the expected position and size (x 0.75/y 0.75, width 0.3 -> 576x324 px) while visible', !!bIn1 && near(bIn1.x0, expBox.x0, 24) && near(bIn1.x1, expBox.x1, 24) && near(bIn1.y0, expBox.y0, 24) && near(bIn1.y1, expBox.y1, 24), { measured: bIn1, expected: expBox })
const centre = (p) => px(p, expBox.x0 + bw / 2, expBox.y0 + bh * 0.75)
const SRCFILE2 = path.resolve('fixtures/vl-count.mp4')
const pipRows = [tIn1, tIn2].map((t) => { const e = decode(SRCFILE2, 4 + (t - 1.0), `pip-src-${t}`); const wrong = decode(SRCFILE2, 0.5 + (t - 1.0), `pip-untrimmed-${t}`); return { t, outRed: centre(frames[t].on)[0], srcRedAtTrimmedTime: px(e, e.width * 0.5, e.height * 0.75)[0], srcRedIfNotTrimmed: px(wrong, wrong.width * 0.5, wrong.height * 0.75)[0], expectedSourceSeconds: 4 + (t - 1.0) } })
check('PiP trim: the window shows its clip from second 4 (output equals the source decoded at 4 + t - 1, and not the untrimmed clip)', pipRows.every((r) => Math.abs(r.outRed - r.srcRedAtTrimmedTime) <= 12 && Math.abs(r.outRed - r.srcRedIfNotTrimmed) > 20), { pipRows })
const corner = px(frames[tIn1].on, expBox.x0 + 2, expBox.y0 + 2), cornerMain = px(frames[tIn1].off, expBox.x0 + 2, expBox.y0 + 2), inside = px(frames[tIn1].on, expBox.x0 + 40, expBox.y0 + 40), insideMain = px(frames[tIn1].off, expBox.x0 + 40, expBox.y0 + 40)
check('PiP rounded corner (radius 0.06): the very corner still shows the main video, a point 40 px inside shows the PiP', sum3(corner, cornerMain) <= 12 && sum3(inside, insideMain) > 25, { corner, cornerMain, inside, insideMain })
// Sound: PiP unmuted mixes its tone (source second 4 -> 700 Hz, 5 -> 800 Hz) with the main video's tone; muted does not.
const pipTone = py('freq', withPip, 1.1, 1.9, '700,800,440'), pipToneMuted = py('freq', withPipMuted, 1.1, 1.9, '700,800,440'), mainTone = py('freq', mainOnly, 1.1, 1.9, '700,800,440')
check('PiP audio: unmuted run contains the PiP tone (700 Hz), muted run and main-only do not', pipTone.relative['700.0'] > 0.2 && pipToneMuted.relative['700.0'] < 0.05 && mainTone.relative['700.0'] < 0.05, { unmuted: pipTone, muted: pipToneMuted, mainOnly: mainTone })
const pipAfter = py('freq', withPip, 3.2, 3.9, '700,800,900,440')
check('PiP audio stops when the layer ends (no PiP tone after 3 s)', Math.max(pipAfter.relative['700.0'], pipAfter.relative['800.0'], pipAfter.relative['900.0']) < 0.05, { after: pipAfter })
// Live Player parity
const pvPip = await pv({ ...vcase('pip-on', { videoUrl: RAMP }), patch: { durationInFrames: 120, videoLayers: [PIP] }, frame: 60 }, 'pip-preview-f60')
const sx = 960 / W
const pc = px(pvPip, (expBox.x0 + bw / 2) * sx, (expBox.y0 + bh * 0.75) * sx)
const e5 = decode(SRCFILE2, 5.0, 'pip-src-5'); const e5px = px(e5, e5.width * 0.5, e5.height * 0.75)
check('PiP: live Player at frame 60 (2.0 s) shows the PiP clip at source second 5, in the same place as the export', sum3(pc, e5px) <= 45, { previewPixel: pc, sourceAt5: e5px })
fs.writeFileSync(path.join(outDir, 'vlayers-report.json'), JSON.stringify(report, null, 1))
console.log('checks', report.checks.length, 'passed', report.checks.filter((c) => c.ok).length)
await browser.close()
