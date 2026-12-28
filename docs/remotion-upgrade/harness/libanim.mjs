// Usage: PORT=5333 CHROMIUM_PATH=... node libanim.mjs <outDir> [id,id,...]
// Library animations (HyperFrames blocks, RemotionUI items, templates) through the PRODUCTION export path: exportPersonalizedVideo ->
// first pass (@remotion/web-renderer) -> addLibraryAnimationsToVideo -> the timeline's sandboxed export-runner. The output MP4 is decoded
// with ffmpeg and compared to a baseline export of the same video without the animation. Needs the layers vite config (serves public/).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const [outDir, idsArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const IDS = (idsArg === 'ALL' ? JSON.parse(fs.readFileSync(process.env.IDS_FILE, 'utf8')) : idsArg ? idsArg.split(',') : ['lt-clean-bar', 'lt-neon-border', 'news-ticker', 'mk-callout-highlight', 'yt-lower-third', 'instagram-follow', 'snow', 'rui:animated-bar-chart', 'rui:arrow-annotate', 'tpl:free:brush-stroke-reveal'])
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
let page
const errors = []
const reqs = { external: [], failed: [] }
const openPage = async () => {
  page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(`http://localhost:${process.env.PORT ?? 5333}`) && !/^(data|blob):/.test(u) && !/^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(u)) reqs.external.push(u) })
  page.on('requestfailed', (r) => reqs.failed.push(r.url().slice(0, 120)))
  await page.goto(`http://localhost:${process.env.PORT ?? 5333}/ml.html`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
}
await openPage()
const PER_ITEM_MS = Number(process.env.ITEM_TIMEOUT_MS ?? 150000)
const exp = async (id, patch) => {
  const timeout = new Promise((res) => setTimeout(() => res({ ok: false, error: `timed out after ${PER_ITEM_MS} ms (no result from the exporter)`, reason: 'timeout' }), PER_ITEM_MS))
  const r = await Promise.race([timeout, page.evaluate((c) => window.__exportVideo(c), { id, aspect: '16:9', kind: 'headline', hideText: true, videoUrl: '/fixtures/ml-ramp.mp4', isImageSource: false, posterUrl: null, noDim: true, patch })])
  if (r.reason === 'timeout') { await page.close({ runBeforeUnload: false }).catch(() => {}); await openPage() }
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms: r.ms }
  const f = `${outDir}/${id.replace(/[:]/g, '_')}.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); return { ok: true, f, ms: r.ms, bytes: r.bytes, w: r.w, h: r.h, frames: r.frames }
}
const dec = (f, t, n) => { const o = `${outDir}/${n}.png`; execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', o]); const png = PNG.sync.read(fs.readFileSync(o)); if (!process.env.KEEP_FRAMES && !n.startsWith('base')) fs.rmSync(o, { force: true }); return png }
const changed = (a, b) => { let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = (y * a.width + x) * 4; if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } } return { n, bbox: n ? [x0, y0, x1, y1] : null } }
const TS = [0.8, 1.6, 2.4]
const base = await exp('libanim-base', { durationInFrames: 90 })
if (!base.ok) { console.log('BASE FAILED', base); process.exit(1) }
const baseFrames = TS.map((t) => dec(base.f, t, `base-t${t}`))
const rows = []
const START = Number(process.env.START ?? 0)
for (const blockId of IDS.slice(START)) {
  const anim = { id: `la-${blockId.replace(/\W/g, '_')}`, blockId, placement: 'overlay', title: blockId, startFrame: 0, durationInFrames: 90, props: {} }
  const r = await exp(`libanim-${blockId}`, { durationInFrames: 90, libraryAnimations: [anim] })
  if (!r.ok) { rows.push({ blockId, ok: false, error: String(r.error).slice(0, 300), ms: r.ms }); console.log('FAIL', blockId, String(r.error).slice(0, 200)); continue }
  const per = TS.map((t, i) => { const f = dec(r.f, t, `${blockId.replace(/\W/g, '_')}-t${t}`); return { t, ...changed(f, baseFrames[i]) } })
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,nb_frames,duration', '-of', 'json', r.f]).toString())
  const pass = per.some((p) => p.n > 2000) && info.streams.some((s) => s.codec_type === 'audio') && info.streams.find((s) => s.codec_type === 'video').width === 1920
  rows.push({ blockId, ok: true, pass, ms: r.ms, bytes: r.bytes, changedPx: per, streams: info.streams.map((s) => `${s.codec_type}:${s.codec_name}${s.width ? ` ${s.width}x${s.height}` : ''}`) })
  console.log(pass ? 'PASS' : 'WEAK', blockId, `${r.ms}ms`, JSON.stringify(per.map((p) => p.n)))
  fs.rmSync(r.f, { force: true })
  fs.writeFileSync(`${outDir}/libanim-report.json`, JSON.stringify({ rows }, null, 1))
}
fs.writeFileSync(`${outDir}/libanim-report.json`, JSON.stringify({ base: { ms: base.ms, frames: base.frames }, rows, errors, external: reqs.external, failed: reqs.failed }, null, 1))
console.log('ok', rows.filter((r) => r.ok).length, 'pass', rows.filter((r) => r.pass).length, 'of', rows.length, 'external', reqs.external.length)
await browser.close()
process.exit(0)
