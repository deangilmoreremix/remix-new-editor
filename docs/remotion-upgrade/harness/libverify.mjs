// Usage: PORT=5343 CHROMIUM_PATH=... IDS_FILE=ids.json SHARD=0/2 node libverify.mjs <outDir> [id,id,...]
// Library animations (mg:, rui:, tpl: and HyperFrames ids) through the PRODUCTION paths, preview vs export, at 3 times each:
//  export  = exportPersonalizedVideo (first pass) -> addLibraryAnimationsToVideo (the timeline engine in the sandboxed export-runner), MP4 decoded with ffmpeg
//  preview = the production LibraryAnimationsLayer (sandboxed code-preview.html frame) over the same background frame, screenshot at the same frame
// Both are compared at 960x540 against the background alone. Needs vite.layers.config.mjs; pages: ml.html (export hook) and libprev.html.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const [outDir, idsArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5343
let IDS = idsArg ? idsArg.split(',') : JSON.parse(fs.readFileSync(process.env.IDS_FILE, 'utf8'))
if (process.env.SHARD) { const [i, n] = process.env.SHARD.split('/').map(Number); IDS = IDS.filter((_, k) => k % n === i) }
const TS = (process.env.TS ?? '0.8,1.6,2.4').split(',').map(Number)
const W = 960, H = 540, THR = 40
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const errors = [], external = new Set()
const newPage = async (url, vp) => {
  const p = await browser.newPage({ viewport: vp })
  if (process.env.INIT_SCRIPT) await p.addInitScript(process.env.INIT_SCRIPT) // probes: define window hooks in every frame
  p.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)))
  if (process.env.CONSOLE) p.on('console', (m) => console.log('console:', m.text().slice(0, Number(process.env.CONSOLE))))
  p.on('request', (r) => { const u = r.url(); if (!u.startsWith(`http://localhost:${PORT}`) && !/^(data|blob):/.test(u) && !/^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(u)) external.add(u.replace(/\?.*/, '').slice(0, 100)) })
  await p.goto(`http://localhost:${PORT}/${url}`, { waitUntil: 'networkidle', timeout: 180000 }); await p.waitForFunction(() => window.__ready === true)
  return p
}
let exportPage = await newPage('ml.html', { width: 1000, height: 1800 })
let previewPage = await newPage('libprev.html', { width: 960, height: 540 })
// Slice final8: STABLE=1 makes the preview side wait until the sandboxed frame has really rendered the seeked frame (two identical screenshots 600 ms apart, at most
// STABLE_MAX_MS) instead of a fixed sleep: on a loaded machine a hyperframes block needs 5 to 12 s after mount, and a fixed 3.5 s sleep screenshots its initial
// state (cursor-drag-drop, avatar-group-hover looked 6 % different for that reason only).
const STABLE = process.env.STABLE === '1'
const settle = async (f, bare = null) => { const t0 = Date.now(); let prev = null, same = 0; if (bare) { while (Date.now() - t0 < 12000) { if (Buffer.compare(await previewPage.locator('#stage').screenshot(), bare) !== 0) break; await previewPage.waitForTimeout(500) } } while (Date.now() - t0 < Number(process.env.STABLE_MAX_MS ?? 25000)) { const b = await previewPage.locator('#stage').screenshot(); if (prev && Buffer.compare(prev, b) === 0) { if (++same >= 2) return } else same = 0; prev = b; await previewPage.waitForTimeout(600) } }
const fullIds = new Set((process.env.FULL_PREVIEW_IDS ?? '').split(',').filter(Boolean))
let fullPg = null
const fullPage = async () => { if (!fullPg) { fullPg = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); await fullPg.goto(`http://localhost:${PORT}/libprev.html`, { waitUntil: 'networkidle', timeout: 180000 }); await fullPg.waitForFunction(() => window.__ready === true); await fullPg.addStyleTag({ content: '#stage{width:1920px!important;height:1080px!important}' }) } return fullPg }
const settleOn = async (pg) => { let prev = null, same = 0; const t0 = Date.now(); while (Date.now() - t0 < Number(process.env.STABLE_MAX_MS ?? 25000)) { const b = await pg.locator('#stage').screenshot(); if (prev && Buffer.compare(prev, b) === 0) { if (++same >= 2) return } else same = 0; prev = b; await pg.waitForTimeout(600) } }
const PER_ITEM_MS = Number(process.env.ITEM_TIMEOUT_MS ?? 150000)
const exp = async (id, patch) => {
  const timeout = new Promise((res) => setTimeout(() => res({ ok: false, error: `timed out after ${PER_ITEM_MS} ms (no result from the exporter)`, reason: 'timeout' }), PER_ITEM_MS))
  const call = () => exportPage.evaluate((c) => window.__exportVideo(c), { id, aspect: '16:9', kind: 'headline', hideText: true, videoUrl: '/fixtures/ml-ramp.mp4', isImageSource: false, posterUrl: null, noDim: true, patch, ...(process.env.EXPORT_SCALE ? { exportScale: Number(process.env.EXPORT_SCALE) } : {}) })
  const safe = async () => { try { return await call() } catch (e) { await exportPage.close({ runBeforeUnload: false }).catch(() => {}); exportPage = await newPage('ml.html', { width: 1000, height: 1800 }); try { return await call() } catch (e2) { return { ok: false, error: `harness: ${String(e2.message).slice(0, 160)}`, reason: 'harness' } } } }
  const r = await Promise.race([timeout, safe()])
  if (!r.ok) { await exportPage.close({ runBeforeUnload: false }).catch(() => {}); exportPage = await newPage('ml.html', { width: 1000, height: 1800 }) }
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms: r.ms }
  const f = `${outDir}/_tmp.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); return { ok: true, f, ms: r.ms, bytes: r.bytes }
}
const decode = (f, t, out) => { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-vf', `scale=${W}:${H}:flags=area`, out]); return PNG.sync.read(fs.readFileSync(out)) }
const diffMask = (a, b) => { const m = new Uint8Array(W * H); let n = 0; for (let i = 0; i < W * H; i++) { const j = i * 4; if (Math.abs(a.data[j] - b.data[j]) + Math.abs(a.data[j + 1] - b.data[j + 1]) + Math.abs(a.data[j + 2] - b.data[j + 2]) > THR) { m[i] = 1; n++ } } return { m, n } }
const dilate = (m, r) => { const t = new Uint8Array(W * H), o = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!m[y * W + x]) continue; for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k++) t[y * W + k] = 1 } for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!t[y * W + x]) continue; for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) o[k * W + x] = 1 } return o }
const covered = (a, bDil) => { let n = 0, c = 0; for (let i = 0; i < W * H; i++) if (a[i]) { n++; if (bDil[i]) c++ } return n ? c / n : null }
// mean abs difference per channel over the pixels where EITHER frame differs from the background (so a small animation's errors are not averaged away by an empty frame)
const unionMad = (a, b, ma, mb) => { let s = 0, n = 0; for (let i = 0; i < W * H; i++) if (ma[i] || mb[i]) { const j = i * 4; s += Math.abs(a.data[j] - b.data[j]) + Math.abs(a.data[j + 1] - b.data[j + 1]) + Math.abs(a.data[j + 2] - b.data[j + 2]); n++ } return n ? s / (n * 3) : 0 }
// 5x5 box blur of one PNG's channels (cancels anti-aliasing / sub-pixel text differences), then count pixels that still differ strongly
const blur = (png) => { const out = new Float32Array(W * H * 3); const r = 2; for (let c = 0; c < 3; c++) { const tmp = new Float32Array(W * H); for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += png.data[(y * W + Math.min(W - 1, Math.max(0, x))) * 4 + c]; for (let x = 0; x < W; x++) { tmp[y * W + x] = s / (2 * r + 1); s += png.data[(y * W + Math.min(W - 1, x + r + 1)) * 4 + c] - png.data[(y * W + Math.max(0, x - r)) * 4 + c] } } for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { out[(y * W + x) * 3 + c] = s / (2 * r + 1); s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x] } } } return out }
// Slice final5: SHIFT_TOL (default 1) lets the export be up to that many 960x540 pixels (2 px of the 1080p output) off the preview in x and/or y: a
// browser snaps a baseline / box edge to a whole pixel inside a scaled block, the renderer does not (mg:17a91a44: one text line 1 px lower, 4000 px of
// glyph edges, visually identical). `n` is the count at the best shift; `n0` is the strict count at no shift (reported as strictStatus).
const SHIFT_TOL = Number(process.env.SHIFT_TOL ?? 1)
const mismatch = (a, b, ma, mb) => {
  const A = blur(a), B = blur(b); let u = 0; for (let i = 0; i < W * H; i++) if (ma[i] || mb[i]) u++
  const count = (dx, dy) => { let n = 0; for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(W, W - dx); x++) { const i = y * W + x, j = (y + dy) * W + x + dx; if (Math.abs(A[i * 3] - B[j * 3]) + Math.abs(A[i * 3 + 1] - B[j * 3 + 1]) + Math.abs(A[i * 3 + 2] - B[j * 3 + 2]) > 90) n++ } return n }
  const n0 = count(0, 0); let n = n0, sh = [0, 0]
  if (SHIFT_TOL > 0 && n0 > 120) for (let dy = -SHIFT_TOL; dy <= SHIFT_TOL; dy++) for (let dx = -SHIFT_TOL; dx <= SHIFT_TOL; dx++) { if (!dx && !dy) continue; const c = count(dx, dy); if (c < n) { n = c; sh = [dx, dy] } }
  return { n, n0, sh, frac: u ? n / u : 0, frac0: u ? n0 / u : 0 }
}
const mad = (a, b) => { let s = 0; for (let i = 0; i < W * H * 4; i += 4) s += Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]); return s / (W * H * 3) }
const b64 = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`

const base = await exp('libverify-base', { durationInFrames: 90 })
if (!base.ok) { console.log('BASE FAILED', base); process.exit(1) }
const baseFrames = TS.map((t, i) => { const f = `${outDir}/_base${i}.png`; return { png: decode(base.f, t, f), f } })
const report = process.env.REPORT ?? `${outDir}/report.json`
const rows = fs.existsSync(report) && process.env.RESUME ? JSON.parse(fs.readFileSync(report, 'utf8')).rows.filter((r) => !/Another render|timed out|harness/.test(r.reason ?? '')) : []
const done = new Set(rows.map((r) => r.id))
const KEEP = new Set((process.env.KEEP_IDS ?? '').split(',').filter(Boolean))
const flush = () => fs.writeFileSync(report, JSON.stringify({ rows, errors: errors.slice(0, 30), external: [...external] }, null, 1))
// Slice final32: BATCH (default 8, 0 = never) opens a FRESH export page, preview page and full-size preview page every BATCH ids. Both pages used to live for the whole
// sweep, so state of an earlier id (a sandboxed preview frame that lags, fonts, canvas state, patched globals) could change a later id's picture (sweep-order
// dependence of code-scroll and rui:variable-font-morph).
const BATCH = Number(process.env.BATCH ?? 8); let sinceFresh = 0
const freshPages = async () => { await exportPage.close({ runBeforeUnload: false }).catch(() => {}); await previewPage.close({ runBeforeUnload: false }).catch(() => {}); if (fullPg) { await fullPg.close({ runBeforeUnload: false }).catch(() => {}); fullPg = null } exportPage = await newPage('ml.html', { width: 1000, height: 1800 }); previewPage = await newPage('libprev.html', { width: 960, height: 540 }) }
for (const id of IDS) {
  if (done.has(id)) continue
  // FRESH_IDS (default rui:variable-font-morph): ids whose picture depends on the export runner's font registry (a FontFace registered by an earlier export, e.g. static
  // Inter 400..700 from rui:feature-list, shadows the system Inter that a variable `wght` axis needs: 4-6 k px of weight difference). The runner iframe lives for the whole page.
  const FRESH_IDS = (process.env.FRESH_IDS ?? 'rui:variable-font-morph').split(',').filter(Boolean)
  if ((BATCH > 0 && sinceFresh >= BATCH) || (FRESH_IDS.includes(id) && sinceFresh > 0)) { await freshPages(); sinceFresh = 0 }
  sinceFresh++
  const anim = { id: `la-${id.replace(/\W/g, '_')}`, blockId: id, placement: 'overlay', title: id, startFrame: 0, durationInFrames: 90, props: process.env.ANIM_PROPS ? JSON.parse(process.env.ANIM_PROPS) : {} }
  const row = { id, kind: id.startsWith('mg:') ? 'mg' : id.startsWith('rui:') ? 'rui' : id.startsWith('tpl:') ? 'tpl' : 'hf' }
  const safe = id.replace(/\W/g, '_')
  // ---- export
  const r = await exp(`libverify-${id}`, { durationInFrames: 90, libraryAnimations: [anim] })
  if (!r.ok) { rows.push({ ...row, status: 'FAIL', reason: `export: ${String(r.error).slice(0, 300)}`, exportMs: r.ms }); console.log('FAIL', id, String(r.error).slice(0, 160)); flush(); continue }
  row.exportMs = r.ms
  const expFrames = TS.map((t, i) => decode(r.f, t, `${outDir}/_e${i}.png`))
  // ---- preview
  const prev = []
  for (let attempt = 0; attempt < 2; attempt++) { prev.length = 0; delete row.previewError
  try {
    await previewPage.evaluate((u) => window.__setBg(u), b64(baseFrames[0].f))
    let bareShot = null; if (STABLE) { await previewPage.evaluate(([a, f]) => window.__show(a, f), [[], 0]); await previewPage.waitForTimeout(700); bareShot = await previewPage.locator('#stage').screenshot() }
    await previewPage.evaluate(([a, f]) => window.__show(a, f), [[anim], 0]); await previewPage.waitForTimeout(Number(process.env.PREVIEW_MOUNT_MS ?? 3500))
    if (STABLE) await settle(`${outDir}/_s.png`, bareShot)
    // Slice final13: WARM (default on with STABLE=1) seeks the last sample time once before the real samples. On a loaded machine the sandboxed block can still be
    // initialising after the mount wait, and the first screenshot shows its initial state for two identical readings (icon-morph-beat t0.8: the preview showed
    // the un-morphed icon, a later seek to another frame showed the right one and matched the export). WARM=0 gives the old behaviour.
    const warm = STABLE && process.env.WARM !== '0'
    for (let i = warm ? -1 : 0; i < TS.length; i++) {
      const wi = i < 0 ? TS.length - 1 : i // the warm-up seeks a DIFFERENT frame than the first sample (asking the same frame again is a no-op in the layer)
      await previewPage.evaluate((u) => window.__setBg(u), b64(baseFrames[wi].f))
      await previewPage.evaluate(([a, f]) => window.__show(a, f), [[anim], Math.round(TS[wi] * 30)]); await previewPage.waitForTimeout(Number(process.env.PREVIEW_SEEK_MS ?? 900))
      if (STABLE) await settle(`${outDir}/_s.png`)
      if (i < 0) continue
      const f = `${outDir}/_p${i}.png`; await previewPage.locator('#stage').screenshot({ path: f }); prev.push(PNG.sync.read(fs.readFileSync(f)))
    }
  break } catch (e) { row.previewError = String(e.message).slice(0, 200); await previewPage.close({ runBeforeUnload: false }).catch(() => {}); previewPage = await newPage('libprev.html', { width: 960, height: 540 }) } }
  // Slice final26: the judgement is a function of (export frames, preview frames) so the same rule can be applied to an ADDITIONAL comparison (a full-size preview,
  // or the preview after an H.264 round trip). The default judgement (row.status) is unchanged.
  const judge = (prevF, tag = '') => {
    const times = TS.map((t, i) => {
      const e = diffMask(expFrames[i], baseFrames[i].png); const p = prevF[i] ? diffMask(prevF[i], baseFrames[i].png) : { m: new Uint8Array(W * H), n: 0 }
      const eD = dilate(e.m, 4), pD = dilate(p.m, 4)
      return { t, exportPx: e.n, previewPx: p.n, previewCoveredByExport: covered(p.m, eD), exportCoveredByPreview: covered(e.m, pD), mad: prevF[i] ? +mad(expFrames[i], prevF[i]).toFixed(3) : null, unionMad: prevF[i] ? +unionMad(expFrames[i], prevF[i], e.m, p.m).toFixed(2) : null, ...(prevF[i] ? (() => { const q = mismatch(expFrames[i], prevF[i], e.m, p.m); return { mismatchPx: q.n, mismatchFrac: +q.frac.toFixed(4), mismatchPx0: q.n0, mismatchFrac0: +q.frac0.toFixed(4), shift: q.sh } })() : {}) }
    })
    const MIN = 40
    const both = times.filter((x) => x.previewPx >= MIN && x.exportPx >= MIN)
    const par = both.length ? Math.min(...both.map((x) => Math.min(x.previewCoveredByExport ?? 1, x.exportCoveredByPreview ?? 1))) : null
    const MM_PX = Number(process.env.MM_PX ?? 120), MM_FRAC = Number(process.env.MM_FRAC ?? 0.03)
    const bad = both.filter((x) => (x.mismatchPx ?? 0) > MM_PX && (x.mismatchFrac ?? 0) > MM_FRAC)
    const bad0 = both.filter((x) => (x.mismatchPx0 ?? 0) > MM_PX && (x.mismatchFrac0 ?? 0) > MM_FRAC)
    return { times, both, par, bad, bad0, maxMismatchPx: both.length ? Math.max(...both.map((x) => x.mismatchPx ?? 0)) : null, maxUnionMad: both.length ? Math.max(...both.map((x) => x.unionMad ?? 0)) : null }
  }
  const J = judge(prev)
  row.times = J.times
  const MIN = 40
  const expMax = Math.max(...row.times.map((x) => x.exportPx)), prevMax = Math.max(...row.times.map((x) => x.previewPx))
  const { both, par, bad, bad0 } = J
  row.parity = par === null ? null : +par.toFixed(3)
  row.maxUnionMad = J.maxUnionMad
  row.maxMismatchPx = J.maxMismatchPx
  if (row.previewError) { row.status = expMax >= MIN ? 'WEAK' : 'FAIL'; row.reason = `preview: ${row.previewError}` }
  else if (expMax < MIN && prevMax >= MIN) { row.status = 'FAIL'; row.reason = 'the export drew nothing visible where the preview shows the animation' }
  else if (expMax < MIN) { row.status = 'WEAK'; row.reason = 'nothing visible at the three sampled times in preview or export (late start or empty frame)' }
  else if (prevMax < MIN) { row.status = 'WEAK'; row.reason = 'the export shows the animation but the sandboxed preview frame showed nothing at the sampled times' }
  else if (par !== null && par < 0.6) { row.status = 'WEAK'; row.reason = `preview and export disagree (coverage ${row.parity})` }
  else if (bad.length) { row.status = 'WEAK'; row.reason = `export differs from the preview in ${Math.max(...bad.map((x) => x.mismatchPx))} px (${Math.round(Math.max(...bad.map((x) => x.mismatchFrac)) * 100)}% of the drawn area) after blurring away anti-aliasing` }
  else { row.status = 'PASS' }
  // ---- ADDITIONAL measures (never replace row.status; `effectiveStatus` records which rule made an id PASS):
  //  CODEC_RT=1 (or on every WEAK row when CODEC_RT=weak): compare the export with an H.264 round trip of the PREVIEW frame itself (same bitrate class as the export,
  //    yuvj420p / bt709 / full range, the way the exporter tags its MP4), so codec noise on a soft wash is not counted as a render difference.
  //  FULL_PREVIEW=1 or FULL_PREVIEW_IDS=id,id: re-take the preview at css-pixel size 1920x1080 and area-downscale it to 960x540 (device scale where Chrome's
  //    `transform: scale(.5)` + backdrop-filter artefact is absent) and judge the export against that.
  row.effectiveStatus = row.status
  const wantRt = process.env.CODEC_RT === '1' || (process.env.CODEC_RT === 'weak' && row.status === 'WEAK')
  if (wantRt && prev.length === TS.length) {
    const kbps = Math.max(300, Math.round((r.bytes * 8) / 3 / 1000))
    const rtFrames = TS.map((t, i) => { const mp4 = `${outDir}/_rt.mp4`, out = `${outDir}/_rt${i}.png`
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', `${outDir}/_p${i}.png`, '-vf', 'scale=1920:1080:flags=bicubic,format=yuvj420p', '-t', '3.5', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuvj420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-color_range', 'pc', '-b:v', `${kbps}k`, mp4])
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', `scale=${W}:${H}:flags=area`, out]); fs.rmSync(mp4, { force: true }); return PNG.sync.read(fs.readFileSync(out)) })
    const K = judge(rtFrames)
    // the preview-vs-roundtripped-preview figure shows how much of the difference is the codec alone
    const selfDiff = TS.map((t, i) => { const e = diffMask(rtFrames[i], baseFrames[i].png), p = diffMask(prev[i], baseFrames[i].png); return { t, maskPxPreview: p.n, maskPxRoundTripped: e.n } })
    const pass = K.both.length > 0 && (K.par === null || K.par >= 0.6) && !K.bad.length
    row.codecRoundTrip = { kbps, maxMismatchPx: K.maxMismatchPx, parity: K.par === null ? null : +K.par.toFixed(3), mismatchPx: K.times.map((x) => x.mismatchPx ?? null), previewMaskPx: selfDiff, status: pass ? 'PASS' : 'WEAK' }
    if (row.status === 'WEAK' && pass && !row.previewError) { row.effectiveStatus = 'PASS'; row.effectiveRule = 'codec-roundtrip: the export matches an H.264 round trip of the preview frame (same bitrate class); strict preview-vs-export fails only on codec noise' }
  }
  if ((process.env.FULL_PREVIEW === '1' || fullIds.has(id)) && !row.previewError) {
    try {
      const fp = await fullPage(); const fprev = []
      await fp.evaluate((u) => window.__setBg(u), b64(baseFrames[0].f))
      await fp.evaluate(([a, f]) => window.__show(a, f), [[], 0]); await fp.waitForTimeout(700)
      await fp.evaluate(([a, f]) => window.__show(a, f), [[anim], 0]); await fp.waitForTimeout(Number(process.env.PREVIEW_MOUNT_MS ?? 3500)); await settleOn(fp)
      for (let i = -1; i < TS.length; i++) {
        const wi = i < 0 ? TS.length - 1 : i
        await fp.evaluate((u) => window.__setBg(u), b64(baseFrames[wi].f))
        await fp.evaluate(([a, f]) => window.__show(a, f), [[anim], Math.round(TS[wi] * 30)]); await fp.waitForTimeout(Number(process.env.PREVIEW_SEEK_MS ?? 900)); await settleOn(fp)
        if (i < 0) continue
        const big = `${outDir}/_pf${i}.png`, small = `${outDir}/_pfs${i}.png`; await fp.locator('#stage').screenshot({ path: big })
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', big, '-vf', `scale=${W}:${H}:flags=area`, small]); fprev.push(PNG.sync.read(fs.readFileSync(small))); fs.rmSync(big, { force: true })
      }
      const F = judge(fprev)
      const fpass = F.both.length > 0 && (F.par === null || F.par >= 0.6) && !F.bad.length
      row.fullPreview = { maxMismatchPx: F.maxMismatchPx, parity: F.par === null ? null : +F.par.toFixed(3), mismatchPx: F.times.map((x) => x.mismatchPx ?? null), previewPx: F.times.map((x) => x.previewPx), status: fpass ? 'PASS' : 'WEAK' }
      if (row.status === 'WEAK' && fpass) { row.effectiveStatus = 'PASS'; row.effectiveRule = 'full-size-preview: the sandboxed preview frame rendered at 1920x1080 css px (no Player scale(.5)) and area-downscaled equals the export; the 960 preview shows a Chrome backdrop-filter-under-scale(.5) artefact' }
    } catch (e) { row.fullPreview = { error: String(e.message).slice(0, 200) } }
  }
  row.strictStatus = row.status === 'PASS' && bad0.length ? 'WEAK' : row.status
  rows.push(row)
  console.log(row.status, id, `${r.ms}ms`, JSON.stringify(row.times.map((x) => [x.exportPx, x.previewPx, x.mismatchPx, x.mismatchFrac])), row.parity ?? '')
  if (row.status !== 'PASS' || KEEP.has(id)) for (let i = 0; i < TS.length; i++) { fs.copyFileSync(`${outDir}/_e${i}.png`, `${outDir}/${safe}-export-${TS[i]}.png`); if (prev[i]) fs.copyFileSync(`${outDir}/_p${i}.png`, `${outDir}/${safe}-preview-${TS[i]}.png`) }
  if (process.env.KEEP_MP4 && (process.env.KEEP_MP4 === '1' || process.env.KEEP_MP4.split(',').includes(id))) fs.copyFileSync(r.f, `${outDir}/${safe}.mp4`)
  fs.rmSync(r.f, { force: true }); flush()
}
flush()
const c = (s) => rows.filter((r) => r.status === s).length
console.log('effective PASS', rows.filter((r) => r.effectiveStatus === 'PASS').length)
console.log('done', rows.length, 'PASS', c('PASS'), 'WEAK', c('WEAK'), 'FAIL', c('FAIL'), 'external', external.size)
await browser.close(); process.exit(0)
