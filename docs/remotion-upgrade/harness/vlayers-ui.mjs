// Usage: PORT=5342 EXPORT_PORT=5341 CHROMIUM_PATH=/opt/pw-browsers/chromium node vlayers-ui.mjs <outDir>
// Real Chromium, real mouse and keyboard on the REAL OverlayEditor: cuts (FootageTimingPanel) and picture-in-picture video layer (VideoLayersPanel).
// Then the settings the UI saved are exported to MP4 through the production exporter and decoded (UI -> saved setting -> export, end to end).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1500, height: 1500 } })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5342}/vlayers-ui.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 })
await page.getByRole('button', { name: 'Skip tour' }).click().catch(() => {})
await page.waitForTimeout(1500)
const results = []
const check = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail !== undefined ? JSON.stringify(detail).slice(0, 300) : '') }
const settings = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__settings)))
const T = (id) => page.getByTestId(id)

// ── cuts ──
await T('footage-timing-toggle').click()
await T('footage-cut-add').click(); await page.waitForTimeout(300)
let s = await settings()
check('UI: "Start cutting" saves one piece covering the clip and sets the video length to it', s.videoSegments?.length === 1 && s.videoSegments[0].start === 0 && Math.abs(s.videoSegments[0].end - 12) < 0.1 && s.durationInFrames === Math.round(s.videoSegments[0].end * s.fps), { segs: s.videoSegments, durationInFrames: s.durationInFrames })
await T('footage-cut-split-0').click(); await page.waitForTimeout(200)
s = await settings()
check('UI: split cuts the piece in the middle (two pieces 0-6, 6-12)', s.videoSegments.length === 2 && s.videoSegments[0].end === 6 && s.videoSegments[1].start === 6, { segs: s.videoSegments })
await T('footage-cut-up-1').click(); await page.waitForTimeout(200)
s = await settings()
check('UI: move later piece earlier reorders (6-12 first, then 0-6)', s.videoSegments[0].start === 6 && s.videoSegments[1].start === 0, { segs: s.videoSegments })
// Make it the same list the exporter test used: [6-8],[1-3],[9-11 at 2x]
const setNum = async (id, v) => { await T(id).fill(String(v)); await page.waitForTimeout(120) }
await setNum('footage-cut-end-0', 8)
await setNum('footage-cut-start-1', 1); await setNum('footage-cut-end-1', 3)
await T('footage-cut-add').click(); await page.waitForTimeout(150)
await setNum('footage-cut-end-2', 11); await setNum('footage-cut-start-2', 9)
await T('footage-cut-rate-2').selectOption('2'); await page.waitForTimeout(250)
s = await settings()
check('UI: edited pieces saved as [6-8],[1-3],[9-11 at 2x] and the video length follows the total (150 frames)', JSON.stringify(s.videoSegments) === JSON.stringify([{ start: 6, end: 8 }, { start: 1, end: 3 }, { start: 9, end: 11, rate: 2 }]) && s.durationInFrames === 150, { segs: s.videoSegments, durationInFrames: s.durationInFrames })
await page.screenshot({ path: `${outDir}/ui-cuts.png`, clip: { x: 0, y: 0, width: 1500, height: 1000 } })
const cutsSettings = { videoSegments: s.videoSegments, durationInFrames: s.durationInFrames }

// delete + clear
await T('footage-cut-delete-2').click(); await page.waitForTimeout(150)
check('UI: delete removes a piece', (await settings()).videoSegments.length === 2)
await T('footage-cut-clear').click(); await page.waitForTimeout(150)
s = await settings()
check('UI: "Remove all cuts" drops videoSegments from the saved settings', s.videoSegments === undefined, { has: 'videoSegments' in s })

// ── video layer ──
await T('video-layers-toggle').click()
await T('video-layer-url').fill('javascript:alert(1)'); await T('video-layer-add').click()
check('UI: an unsafe address is refused with a message and nothing is saved', (await T('video-layer-message').count()) === 1 && (await settings()).videoLayers === undefined)
await T('video-layer-url').fill('/fixtures/vl-count.mp4'); await T('video-layer-add').click(); await page.waitForTimeout(400)
s = await settings()
check('UI: Add saves a video layer (muted by default) and selects it', s.videoLayers?.length === 1 && s.videoLayers[0].muted === true && s.videoLayers[0].src === '/fixtures/vl-count.mp4', { layer: s.videoLayers?.[0] })
const id = s.videoLayers[0].id
const box = T(`overlay-item-${id}`)
check('stage: the video layer is an item on the stage with a hit box', (await box.count()) === 1)
const stage = page.getByRole('group', { name: 'Video overlay stage' }); const sb = await stage.boundingBox()
let b = await box.boundingBox(); const l0 = s.videoLayers[0]
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 - 100, b.y + b.height / 2 - 60, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200)
s = await settings(); const l1 = s.videoLayers[0]
check('stage drag moves the video layer by the mouse distance (+-1.5% snap)', Math.abs(l1.x - l0.x + 100 / sb.width) < 0.015 && Math.abs(l1.y - l0.y + 60 / sb.height) < 0.015, { before: [l0.x, l0.y], after: [l1.x, l1.y], expectedDelta: [-(100 / sb.width).toFixed(4), -(60 / sb.height).toFixed(4)] })
b = await box.boundingBox()
const h = await T('item-resize-handle-se').boundingBox()
await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down(); await page.mouse.move(h.x + h.width / 2 + 50, h.y + h.height / 2 + 28, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200)
s = await settings(); const l2 = s.videoLayers[0]
check('stage resize handle enlarges the layer and keeps its aspect (height follows width)', l2.width > l1.width + 0.02 && l2.aspect === l1.aspect, { widthBefore: l1.width, widthAfter: l2.width })
await setNum('video-layer-trim', 4); await setNum('video-layer-start', 1); await setNum('video-layer-end', 2.97)
await T('video-layer-muted').uncheck(); await page.waitForTimeout(150)
// put it where the export check expects it (same as vlayers.mjs): x .75 y .75 width .3
for (const [tid, v] of [['video-layer-x', 75], ['video-layer-y', 75], ['video-layer-width', 30]]) await T(tid).fill(String(v))
s = await settings(); const l3 = s.videoLayers[0]
check('UI: trim 4 s, appears 1 s, disappears 2.97 s, sound on saved', l3.trimStart === 4 && l3.startFrame === 30 && l3.endFrame === 89 && l3.muted === false, { trimStart: l3.trimStart, startFrame: l3.startFrame, endFrame: l3.endFrame, muted: l3.muted })
await T('video-layer-locked').check(); await page.waitForTimeout(150)
b = await box.boundingBox(); const lx = (await settings()).videoLayers[0].x
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 5, b.y + 5, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(150)
check('lock: drag is ignored on a locked video layer', (await settings()).videoLayers[0].x === lx)
await T('video-layer-locked').uncheck(); await page.waitForTimeout(100)
await page.screenshot({ path: `${outDir}/ui-pip.png`, clip: { x: 0, y: 0, width: 1500, height: 1000 } })
const pipSettings = { videoLayers: (await settings()).videoLayers }
check('no page errors', errors.length === 0, { errors })
fs.writeFileSync(`${outDir}/ui-saved-settings.json`, JSON.stringify({ cutsSettings, pipSettings }, null, 1))

// ── export the settings the UI saved ──
const ex = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await ex.goto(`http://localhost:${process.env.EXPORT_PORT ?? 5341}/ml.html`, { waitUntil: 'networkidle' }); await ex.waitForFunction(() => window.__ready === true)
async function exp(id, videoUrl, patch) {
  const r = await ex.evaluate((c) => window.__exportVideo(c), { id, aspect: '16:9', kind: 'headline', hideText: true, videoUrl, isImageSource: false, posterUrl: null, noDim: true, patch })
  if (!r.ok) throw new Error(r.error); const f = `${outDir}/${id}.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); return f
}
const px = (png, x, y) => { const i = (Math.round(y) * png.width + Math.round(x)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]] }
const dec = (f, t, n) => { const o = `${outDir}/${n}.png`; execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', o]); return PNG.sync.read(fs.readFileSync(o)) }
const cutMp4 = await exp('ui-cuts-export', '/fixtures/vl-count.mp4', cutsSettings)
const src = path.resolve('fixtures/vl-count.mp4')
const srcAt = (t) => (t < 2 ? 6 + t : t < 4 ? 1 + (t - 2) : 9 + 2 * (t - 4))
const rows = [0.5, 1.5, 2.5, 3.5, 4.25].map((t) => { const o = dec(cutMp4, t, `ui-cuts-t${t}`), e = dec(src, srcAt(t), `ui-cuts-src${t}`); const a = px(o, o.width / 2, o.height * 0.7), b2 = px(e, e.width / 2, e.height * 0.7); return { t, expectedSourceSeconds: srcAt(t), outBlue: a[2], srcBlue: b2[2], outRed: a[0], srcRed: b2[0] } })
check('export of the UI-saved cut list: decoded frames match the source at the predicted seconds', rows.every((r) => Math.abs(r.outBlue - r.srcBlue) <= 12 && Math.abs(r.outRed - r.srcRed) <= 18), { rows })
const pipMp4 = await exp('ui-pip-export', '/fixtures/ml-ramp.mp4', { durationInFrames: 120, ...pipSettings })
const base = await exp('ui-pip-main', '/fixtures/ml-ramp.mp4', { durationInFrames: 120 })
const on = dec(pipMp4, 1.5, 'ui-pip-on-1.5'), off = dec(base, 1.5, 'ui-pip-main-1.5'), after = dec(pipMp4, 3.5, 'ui-pip-on-3.5'), afterOff = dec(base, 3.5, 'ui-pip-main-3.5')
const diffN = (a, b2) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b2.data[i]) + Math.abs(a.data[i + 1] - b2.data[i + 1]) + Math.abs(a.data[i + 2] - b2.data[i + 2]) > 40) n++; return n }
const e45 = dec(src, 4.5, 'ui-pip-src-4.5')
check('export of the UI-saved video layer: PiP visible at 1.5 s (>100k changed px, shows clip second 4.5) and gone at 3.5 s', diffN(on, off) > 100000 && diffN(after, afterOff) === 0 && Math.abs(px(on, 1440, 810 + 80)[0] - px(e45, 320, 270)[0]) <= 14, { changedAt1_5: diffN(on, off), changedAt3_5: diffN(after, afterOff), pipRed: px(on, 1440, 890)[0], srcRedAt4_5: px(e45, 320, 270)[0] })
fs.writeFileSync(`${outDir}/vlayers-ui-report.json`, JSON.stringify(results, null, 1))
console.log('checks', results.length, 'passed', results.filter((r) => r.pass).length)
await browser.close()
