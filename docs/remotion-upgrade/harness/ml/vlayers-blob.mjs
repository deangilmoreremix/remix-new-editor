// Usage: PORT=5344 CHROMIUM_PATH=/opt/pw-browsers/chromium node ml/vlayers-blob.mjs <outDir>
// Real-Chromium MP4 export of a picture-in-picture layer whose src is a blob: object URL (what "choose a file" creates).
// Fixture: fixtures/vl-count.mp4 (same as vlayers.mjs). Run from the harness directory.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5344
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
page.on('console', (m) => { if (/error|warn/i.test(m.type())) console.log('console.' + m.type(), m.text().slice(0, 240)) })
await page.addInitScript(() => {
  const live = new Set(); const mk = URL.createObjectURL.bind(URL); const rv = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = (o) => { const u = mk(o); if (o instanceof File) live.add(u); return u } // File-backed only: @remotion/web-renderer and mediabunny make their own small worker blobs
  URL.revokeObjectURL = (u) => { live.delete(u); rv(u) }
  window.__liveBlobs = () => [...live].filter((u) => true).length
})
await page.goto(`http://localhost:${PORT}/ml.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = { checks: [] }
const check = (id, ok, detail) => { report.checks.push({ id, ok, ...detail }); console.log(ok ? 'PASS' : 'FAIL', id, JSON.stringify(detail).slice(0, 500)) }
const px = (png, x, y) => { const i = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]] }
const decode = (mp4, t, name) => { const f = path.join(outDir, `${name}.png`); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', f]); return PNG.sync.read(fs.readFileSync(f)) }
const py = (...args) => JSON.parse(execFileSync('python3', ['ml/vl-audio.py', ...args], { encoding: 'utf8' }))
const RAMP = '/fixtures/ml-ramp.mp4'
const vcase = (id, over = {}) => ({ id, aspect: '16:9', kind: 'headline', hideText: true, videoUrl: RAMP, isImageSource: false, posterUrl: null, noDim: true, ...over })
async function exportMp4(c) {
  const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
  if (!r.ok) { console.log('EXPORT FAILED', c.id, r.error); return null }
  const f = path.join(outDir, `${c.id}.${r.ext}`); fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  return f
}
// What the panel does: a File -> URL.createObjectURL(file). Here the File comes from the fixture bytes, made inside the page.
const makeBlob = () => page.evaluate(() => window.__localVideo('/fixtures/vl-count.mp4'))
const live = () => page.evaluate(() => window.__liveBlobs())
const PIP = (src, over = {}) => ({ id: 'videolayer-1', name: 'presenter.mp4', src, visible: true, x: 0.75, y: 0.75, width: 0.3, aspect: 16 / 9, rotation: 0, opacity: 1, radius: 0.06, trimStart: 4, rate: 1, muted: false, volume: 1, startFrame: 30, endFrame: 89, ...over })
const diffBox = (a, b) => { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = (y * a.width + x) * 4; if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } } return n ? { x0, y0, x1: x1 + 1, y1: y1 + 1, n } : null }
const W = 1920, H = 1080, bw = Math.round(0.3 * W), bh = Math.round(bw / (16 / 9))
const expBox = { x0: Math.round(0.75 * W - bw / 2), y0: Math.round(0.75 * H - bh / 2), x1: Math.round(0.75 * W + bw / 2), y1: Math.round(0.75 * H + bh / 2) }
const near = (a, b, t) => Math.abs(a - b) <= t

const mainOnly = await exportMp4({ ...vcase('blob-main'), patch: { durationInFrames: 120 } })
const url = await makeBlob()
const liveBefore = await live()
console.log('blob url', url, 'live blob urls before export', liveBefore)
// 1. the URL works (the panel just made it)
const withPip = await exportMp4({ ...vcase('blob-on'), patch: { durationInFrames: 120, videoLayers: [PIP(url)] } })
const liveAfterLive = await live()
check('blob PiP (live URL): exporting makes no extra object URLs and leaves none behind', liveAfterLive === liveBefore, { liveBefore, liveAfterLive })
const withMuted = withPip ? await exportMp4({ ...vcase('blob-muted'), patch: { durationInFrames: 120, videoLayers: [PIP(url, { muted: true })] } }) : null
// 2. the URL was revoked (what stalled the export for ~28 s and failed): the kept File is used for this export only
await page.evaluate((u) => URL.revokeObjectURL(u), url)
const liveRevoked = await live()
const t0 = Date.now()
const afterRevoke = await exportMp4({ ...vcase('blob-revoked'), patch: { durationInFrames: 120, videoLayers: [PIP(url)] } })
const msRevoked = Date.now() - t0
const liveAfterRevoked = await live()
check('blob PiP (URL revoked before export): export succeeds from the kept File, and the temporary URL is revoked afterwards (no leak)', !!afterRevoke && liveAfterRevoked === liveRevoked, { liveRevoked, liveAfterRevoked, ms: msRevoked })
// 3. a dead blob whose File is unknown (project reopened in another tab): clear error at once, nothing rendered
const t1 = Date.now()
const dead = await page.evaluate((cc) => window.__exportVideo(cc), { ...vcase('blob-unknown'), patch: { durationInFrames: 60, videoLayers: [PIP('blob:http://localhost:5344/00000000-0000-4000-8000-000000000000')] } })
check('blob PiP (dead URL, file unknown): refused at once with a message naming the clip (not a 28 s timeout)', !dead.ok && /presenter\.mp4.*no longer available/.test(dead.error) && Date.now() - t1 < 8000, { ms: Date.now() - t1, error: dead.error })
for (const [label, f] of [['live', withPip], ['revoked', afterRevoke]]) {
  if (!f || !mainOnly) { check(`blob PiP ${label}: produced a file`, false, {}); continue }
  const fr = {}; for (const t of [0.5, 1.5, 2.5, 3.5]) fr[t] = { on: decode(f, t, `blob-${label}-on-${t}`), off: decode(mainOnly, t, `blob-main-${t}`) }
  const b0 = diffBox(fr[0.5].on, fr[0.5].off), b1 = diffBox(fr[1.5].on, fr[1.5].off), b3 = diffBox(fr[3.5].on, fr[3.5].off)
  check(`blob PiP ${label}: nothing before start / after end`, !b0 && !b3, { before: b0, after: b3 })
  check(`blob PiP ${label}: changed-pixel box at the expected 576x324 window`, !!b1 && near(b1.x0, expBox.x0, 24) && near(b1.x1, expBox.x1, 24) && near(b1.y0, expBox.y0, 24) && near(b1.y1, expBox.y1, 24), { measured: b1, expected: expBox })
  const rows = [1.5, 2.5].map((t) => { const e = decode(path.resolve('fixtures/vl-count.mp4'), 4 + (t - 1), `blob-src-${t}`); const wrong = decode(path.resolve('fixtures/vl-count.mp4'), 0.5 + (t - 1), `blob-untrim-${t}`); const c = px(fr[t].on, expBox.x0 + bw / 2, expBox.y0 + bh * 0.75); return { t, out: c[0], srcTrim: px(e, e.width * 0.5, e.height * 0.75)[0], srcUntrim: px(wrong, wrong.width * 0.5, wrong.height * 0.75)[0] } })
  check(`blob PiP ${label} trim: shows the clip from second 4 (not untrimmed)`, rows.every((r) => Math.abs(r.out - r.srcTrim) <= 12 && Math.abs(r.out - r.srcUntrim) > 20), { rows })
  const tone = py('freq', f, 1.1, 1.9, '700,800,440'), toneMain = py('freq', mainOnly, 1.1, 1.9, '700,800,440')
  const muted = label === 'live' && withMuted ? py('freq', withMuted, 1.1, 1.9, '700,800,440') : null
  check(`blob PiP ${label} audio: unmuted has the 700 Hz PiP tone${muted ? '; muted and main-only do not' : ''}`, tone.relative['700.0'] > 0.2 && toneMain.relative['700.0'] < 0.05 && (!muted || muted.relative['700.0'] < 0.05), { unmuted: tone, muted, mainOnly: toneMain })
}
report.liveBlobsAtEnd = await live()
fs.writeFileSync(path.join(outDir, 'vlayers-blob-report.json'), JSON.stringify(report, null, 1))
console.log('checks', report.checks.length, 'passed', report.checks.filter((c) => c.ok).length)
await browser.close()
