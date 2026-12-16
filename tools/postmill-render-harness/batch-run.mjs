#!/usr/bin/env node
/**
 * PM-18 / PM-26 batch run: renders a persisted batch through the REAL bulk path in headless Chromium and checks the results.
 *   cancel mid-batch -> resume, page reload mid-batch -> recovery, injected failing row -> selective retry, ZIP export,
 *   then verifies the ZIP (unzip -t + sha256 vs manifest) and ffprobes + fully decodes every MP4 it got.
 * Nothing is extrapolated: every number in the report is measured in this run. MP4s/ZIPs go to --out (keep it in /tmp).
 * usage: node batch-run.mjs --assets /tmp/bh-assets --out /tmp/bh-out/remix --evidence <dir> --label remix --count 100 [--aspect 16:9]
 *        [--cancel-at 5] [--reload-at 12] [--fail-row 7] [--cap-mb 100] [--vite 5199] [--max-minutes 60]
 */
import { spawn, execFileSync, spawnSync } from 'node:child_process'
import { cpSync, rmSync, existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const assets = arg('assets', '/tmp/bh-assets'), out = arg('out', '/tmp/bh-out'), evidence = arg('evidence', null), label = arg('label', 'host')
const aspect = arg('aspect', '16:9'), count = Number(arg('count', '100')), vitePort = Number(arg('vite', '5199'))
const cancelAt = Number(arg('cancel-at', '5')), reloadAt = Number(arg('reload-at', '12')), failRow = Number(arg('fail-row', '7')), capMb = Number(arg('cap-mb', '100'))
const maxMinutes = Number(arg('max-minutes', '60'))
const masterFile = { '16:9': 'master-16x9.mp4', '9:16': 'master-9x16.mp4', '1:1': 'master-1x1.mp4' }[aspect]
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
const here = import.meta.dirname
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), `[${label}]`, ...a)

// --export-only: re-open the persistent profile of an earlier run (outputs already saved in IndexedDB), recover the batch from a
// FRESH browser launch and run only the verification/export phases. The earlier report is kept and extended.
const exportOnly = process.argv.includes('--export-only')
if (exportOnly) { rmSync(join(out, 'mp4'), { recursive: true, force: true }); rmSync(join(out, 'zip'), { recursive: true, force: true }) } else rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'mp4'), { recursive: true }); mkdirSync(join(out, 'zip'), { recursive: true })
const assetDir = join(here, '_assets')
rmSync(assetDir, { recursive: true, force: true }); cpSync(assets, assetDir, { recursive: true })

// The OpenHiggsBolt harness has its own vite config (no /api proxy to a paid host); the remix repo uses its root config.
const ownConfig = join(here, 'vite.config.mjs')
const viteArgs = existsSync(ownConfig) ? ['vite', '--config', ownConfig, '--port', String(vitePort), '--strictPort', '--host', '127.0.0.1'] : ['vite', '--port', String(vitePort), '--strictPort', '--host', '127.0.0.1']
const vite = spawn('npx', viteArgs, { cwd: existsSync(ownConfig) ? here : join(here, '..', '..'), detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } })
let viteLog = ''; vite.stdout.on('data', (d) => { viteLog += d }); vite.stderr.on('data', (d) => { viteLog += d })
let browser = null
const stop = async () => { try { await browser?.close() } catch {} try { process.kill(-vite.pid, 'SIGTERM') } catch {} rmSync(assetDir, { recursive: true, force: true }) }
process.on('exit', () => { try { process.kill(-vite.pid, 'SIGTERM') } catch {} rmSync(assetDir, { recursive: true, force: true }) })
for (let i = 0; i < 240 && !/Local:/.test(viteLog); i++) await sleep(500)
if (!/Local:/.test(viteLog)) { console.error('vite did not start:\n' + viteLog.slice(-2000)); await stop(); process.exit(2) }

const runId = `ccr-bh-${label}-${process.pid}`
// A persistent profile (--ephemeral to disable): Playwright's default context is incognito-like, and in that mode Chromium cannot
// read IndexedDB blobs written by the page before a reload (NotFoundError). Real users have a disk-backed profile.
const ephemeral = process.argv.includes('--ephemeral')
const profileDir = join(out, 'profile')
let ctx
if (ephemeral) { browser = await chromium.launch({ args: ['--enable-precise-memory-info', `--${runId}=1`] }); ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }) }
else { ctx = await chromium.launchPersistentContext(profileDir, { args: ['--enable-precise-memory-info', `--${runId}=1`], viewport: { width: 1280, height: 800 } }); browser = ctx }
const page = ephemeral ? await ctx.newPage() : (ctx.pages()[0] ?? await ctx.newPage())
const consoleErrors = []
const navigations = []
const startedAll = Date.now()
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations.push({ t: Math.round((Date.now() - startedAll) / 1000), url: f.url().slice(-60) }) })
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 300)))
page.on('requestfailed', (r) => consoleErrors.push('reqfailed ' + r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')))

// Uploads from the page (same origin, so the dev server's CSP is not an issue): the driver captures the bytes.
const uploads = new Map()
await page.route('**/__upload/**', async (route) => {
  const req = route.request(); const name = decodeURIComponent(new URL(req.url()).pathname.split('/__upload/')[1])
  uploads.set(name, req.postDataBuffer()); await route.fulfill({ status: 200, body: 'ok' })
})

const base = `http://localhost:${vitePort}/tools/postmill-render-harness/_assets`
const pageUrl = `http://localhost:${vitePort}/tools/postmill-render-harness/batch.html`
const batchId = `qa-${label}-${count}`
const initOpts = (reset) => ({ csvUrl: `${base}/businesses.csv`, masterUrl: `${base}/${masterFile}`, aspect, base, batchId, limit: count, reset })
const openPage = async () => { await page.goto(pageUrl); await page.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 }) }

// ---- process memory (RSS of the browser's process tree) ----
function rssNow() {
  const r = spawnSync('ps', ['-eo', 'pid=,ppid=,rss=,args='], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map((l) => { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l); return m && { pid: +m[1], ppid: +m[2], rss: +m[3], args: m[4] } }).filter(Boolean)
  const root = r.find((p) => p.args.includes(runId) && !p.args.includes('--type='))
  if (!root) return null
  const kids = new Set([root.pid]); let grew = true
  while (grew) { grew = false; for (const p of r) if (!kids.has(p.pid) && kids.has(p.ppid)) { kids.add(p.pid); grew = true } }
  return r.filter((p) => kids.has(p.pid)).reduce((n, p) => n + p.rss * 1024, 0)
}

const report = { label, aspect, count, batchId, startedAt: new Date().toISOString(), env: { node: process.version, chromium: ephemeral ? browser.version() : 'persistent-profile', profile: ephemeral ? 'ephemeral (incognito-like)' : 'persistent (disk-backed)', cpus: spawnSync('nproc', { encoding: 'utf8' }).stdout.trim(), note: 'Another repo run may have shared this machine; render times are wall-clock under that contention.' }, phases: {}, samples: [] }
const save = () => writeFileSync(join(out, `${label}-batch-report.json`), JSON.stringify(report, null, 2))
const deadline = startedAll + maxMinutes * 60_000
let initInfo
try {
  await openPage()
  report.capabilities = await page.evaluate(() => window.__batch.capabilities())
  log('capabilities', JSON.stringify(report.capabilities))
  if (exportOnly) {
    Object.assign(report, JSON.parse(readFileSync(join(out, `${label}-batch-report.json`), 'utf8')))
    report.exportOnly = { note: 'Verification/export phases re-run after a fresh browser launch on the same persistent profile (the first run died in the ZIP upload step; the batch was already complete in IndexedDB).', at: new Date().toISOString() }
  }
  initInfo = await page.evaluate((o) => window.__batch.init(o), initOpts(!exportOnly))
  if (exportOnly) report.phases.exportOnlyInit = { resumed: initInfo.resumed, recovery: initInfo.recovery, batch: initInfo.batch, queued: initInfo.queued }
  else report.phases.init = initInfo
  log('init', JSON.stringify({ projects: initInfo.projects, batch: initInfo.batch }))
  let failLabel = null
  if (!exportOnly) {
  const failLabel = (await page.evaluate(() => window.__batch.items()))[failRow - 1]?.label
  report.injectedFailureRow = { row: failRow, label: failLabel, note: 'Told to fail its FIRST attempt (QA harness fault injection, not a renderer failure).' }
  save()

  const status = () => page.evaluate(() => window.__batch.status())
  const sample = async (st) => { const rss = rssNow(); const s = { t: Math.round((Date.now() - startedAll) / 1000), done: st.batch.withSavedOutput, rendering: st.batch.rendering, failed: st.batch.failed, rssMB: rss === null ? null : Math.round(rss / 1048576), jsHeapMB: st.heap === null ? null : Math.round(st.heap / 1048576) }; report.samples.push(s); return s }

  await page.evaluate((o) => window.__batch.start(o), { failOnceLabels: [failLabel] })
  let cancelled = false, reloaded = false, lastDone = 0, lastProgressAt = Date.now()
  while (Date.now() < deadline) {
    await sleep(1000)
    const st = await status(); const s = await sample(st)
    if (s.done !== lastDone) { lastDone = s.done; lastProgressAt = Date.now(); if (s.done % 10 === 0) log('done', s.done, 'rss', s.rssMB, 'MB heap', s.jsHeapMB, 'MB') }
    if (Date.now() - lastProgressAt > 300_000) { report.aborted = 'no render finished for 5 minutes'; break }

    if (!cancelled && s.done >= cancelAt && st.batch.rendering > 0) {
      cancelled = true
      const before = await page.evaluate(() => window.__batch.items())
      await page.evaluate(() => window.__batch.cancel())
      const after = await page.evaluate(() => window.__batch.settle())
      const items = await page.evaluate(() => window.__batch.items())
      report.phases.cancel = {
        atDone: s.done, runningAfterCancel: after.running, batch: after.batch,
        doneBefore: before.filter((i) => i.hasOutput).length, doneAfter: items.filter((i) => i.hasOutput).length,
        cancelled: items.filter((i) => i.status === 'cancelled').length, stillRendering: items.filter((i) => i.status === 'rendering').length,
        completedOutputsPreserved: before.filter((i) => i.hasOutput).every((i) => items.find((x) => x.row === i.row)?.hasOutput),
      }
      log('cancel', JSON.stringify(report.phases.cancel)); save()
      const requeued = await page.evaluate(() => window.__batch.retryCancelled())
      report.phases.cancel.resumedQueue = requeued
      await page.evaluate(() => window.__batch.start({ failOnceLabels: [] }))
      continue
    }

    if (cancelled && !reloaded && s.done >= reloadAt && st.batch.rendering > 0) {
      reloaded = true
      const before = await page.evaluate(() => window.__batch.items())
      const doneLabels = before.filter((i) => i.hasOutput).map((i) => i.label)
      const renderingLabels = before.filter((i) => i.status === 'rendering').map((i) => i.label)
      log('reloading page mid-render; done so far', doneLabels.length, 'rendering', renderingLabels)
      await page.reload(); await page.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 })
      const init2 = await page.evaluate((o) => window.__batch.init(o), initOpts(false))
      const items = await page.evaluate(() => window.__batch.items())
      report.phases.reload = {
        doneBeforeReload: doneLabels.length, renderingAtReload: renderingLabels,
        recovery: init2.recovery, resumed: init2.resumed, reimportAddedProjects: init2.reimport?.added, reimportSkippedDuplicates: init2.reimport?.skippedDuplicates,
        doneAfterRecovery: items.filter((i) => i.hasOutput).length,
        everyPreviouslyDoneStillDone: doneLabels.every((l) => items.find((i) => i.label === l)?.hasOutput),
        interruptedItems: items.filter((i) => i.interruptions > 0).map((i) => ({ row: i.row, label: i.label, status: i.status, interruptions: i.interruptions })),
        batch: init2.batch, queueAfterRecovery: init2.queued,
      }
      log('reload', JSON.stringify(report.phases.reload)); save()
      await page.evaluate((o) => window.__batch.start(o), { failOnceLabels: [failLabel] })
      continue
    }
    if (!st.running && st.batch.queued === 0 && st.batch.rendering === 0) break
  }
  const st1 = await page.evaluate(() => window.__batch.settle())
  report.phases.firstPass = { batch: st1.batch, failed: await page.evaluate(() => window.__batch.failedItems()), elapsedS: Math.round((Date.now() - startedAll) / 1000) }
  log('first pass', JSON.stringify(report.phases.firstPass)); save()

  // Partial export while a row is still failed: proves the error report and manifest problems list are real, not empty.
  if (report.phases.firstPass.failed.length) {
    const part = await page.evaluate((o) => window.__batch.exportZip(o), { capBytes: 4 * 1024 * 1024 * 1024 })
    report.phases.partialExport = { archives: part.archives.map((a) => ({ name: a.name, bytes: a.bytes, files: a.files })), manifestCounts: part.manifest.counts, problems: part.manifest.problems, usage: part.usage, errorReportCsv: part.errorReport }
    if (evidence) { mkdirSync(evidence, { recursive: true }); writeFileSync(join(evidence, 'partial-error-report.csv'), part.errorReport); writeFileSync(join(evidence, 'partial-usage-report.json'), JSON.stringify(part.usage, null, 2) + '\n') }
    log('partial export', JSON.stringify({ counts: part.manifest.counts, problems: part.manifest.problems.length }))
    save()
  }

  // Selective retry: only the failed row(s) re-render.
  const failed = report.phases.firstPass.failed.map((f) => f.label)
  if (failed.length) {
    const metricsBefore = (await page.evaluate(() => window.__batch.metrics())).length
    const itemsBefore = await page.evaluate(() => window.__batch.items())
    await page.evaluate((l) => window.__batch.retry(l), failed)
    await page.evaluate(() => window.__batch.start({}))
    const st2 = await page.evaluate(() => window.__batch.settle())
    const m = await page.evaluate(() => window.__batch.metrics())
    const itemsAfter = await page.evaluate(() => window.__batch.items())
    report.phases.selectiveRetry = {
      retried: failed, batch: st2.batch, newRenderAttempts: m.slice(metricsBefore).map((x) => ({ label: x.label, ok: x.ok, ms: x.ms, injected: x.injected })),
      untouchedItemsUnchanged: itemsBefore.filter((i) => !failed.includes(i.label)).every((i) => { const a = itemsAfter.find((x) => x.row === i.row); return a.attempts === i.attempts && a.hasOutput === i.hasOutput }),
      retriedItemAttempts: itemsAfter.filter((i) => failed.includes(i.label)).map((i) => ({ row: i.row, label: i.label, status: i.status, attempts: i.attempts })),
    }
    log('selective retry', JSON.stringify(report.phases.selectiveRetry)); save()
  }
  if (Date.now() >= deadline) report.aborted = report.aborted ?? 'time budget reached'
  }

  const finalItems = await page.evaluate(() => window.__batch.items())
  const finalStatus = await page.evaluate(() => window.__batch.status())
  report.final = { batch: finalStatus.batch, paidGenerationRequestsCounted: finalStatus.paidCalls, storeErrors: finalStatus.errors, wallS: exportOnly ? report.final?.wallS : Math.round((Date.now() - startedAll) / 1000) }

  // ---- per-render metrics ----
  const metrics = await page.evaluate(() => window.__batch.metrics())
  const real = metrics.filter((m) => !m.injected && m.ok)
  const sorted = real.map((m) => m.ms).sort((a, b) => a - b)
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
  report.renderMetrics = {
    realRendersOk: real.length, injectedFailures: metrics.filter((m) => m.injected).length, cancelledOrFailedReal: metrics.filter((m) => !m.injected && !m.ok).length,
    ms: sorted.length ? { min: sorted[0], median: q(0.5), p90: q(0.9), max: sorted[sorted.length - 1], mean: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length) } : null,
    peakJsHeapMB: Math.round(Math.max(0, ...metrics.map((m) => m.heapAfter ?? 0)) / 1048576),
    peakRssMB: Math.max(0, ...report.samples.map((s) => s.rssMB ?? 0)),
    firstTenMeanMs: Math.round(real.slice(0, 10).reduce((a, m) => a + m.ms, 0) / Math.max(1, Math.min(10, real.length))),
    lastTenMeanMs: Math.round(real.slice(-10).reduce((a, m) => a + m.ms, 0) / Math.max(1, Math.min(10, real.length))),
    firstTenHeapMB: Math.round(real.slice(0, 10).reduce((a, m) => a + (m.heapAfter ?? 0), 0) / Math.max(1, Math.min(10, real.length)) / 1048576),
    lastTenHeapMB: Math.round(real.slice(-10).reduce((a, m) => a + (m.heapAfter ?? 0), 0) / Math.max(1, Math.min(10, real.length)) / 1048576),
    perRender: metrics.map((m) => ({ label: m.label, attempt: m.attempt, injected: m.injected, ok: m.ok, ms: m.ms, heapAfterMB: m.heapAfter === null ? null : Math.round(m.heapAfter / 1048576), bytes: m.bytes })),
  }
  save()

  // ---- download every completed MP4 from the page's IndexedDB store ----
  report.storeVerify = await page.evaluate(() => window.__batch.verifyStore())
  log('storeVerify', JSON.stringify({ n: report.storeVerify.length, bad: report.storeVerify.filter((v) => !v.ok) }))
  const files = []
  for (const it of finalItems.filter((i) => i.hasOutput)) {
    const key = `mp4-${it.row}`
    const meta = await page.evaluate(([l, u]) => window.__batch.uploadOutput(l, u), [it.label, `/__upload/${key}`])
    if (!meta) { files.push({ row: it.row, label: it.label, file: null }); continue }
    const buf = uploads.get(key); uploads.delete(key)
    const name = `${label}-${aspect.replace(':', 'x')}-${String(it.row).padStart(3, '0')}.mp4`
    writeFileSync(join(out, 'mp4', name), buf)
    files.push({ row: it.row, label: it.label, file: name, bytes: buf.length, sha256: sha(buf), manifestRef: meta.ref })
  }
  // ---- ffprobe + full decode of every file ----
  for (const f of files) {
    if (!f.file) continue
    const p = join(out, 'mp4', f.file)
    try {
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p]).toString())
      const v = probe.streams.find((s) => s.codec_type === 'video'), a = probe.streams.find((s) => s.codec_type === 'audio')
      f.probe = { container: probe.format.format_name, duration: Number(probe.format.duration), video: v && { codec: v.codec_name, w: v.width, h: v.height, fps: v.r_frame_rate, frames: v.nb_frames ?? null }, audio: a ? { codec: a.codec_name, rate: a.sample_rate } : null }
    } catch (e) { f.probe = { error: String(e).slice(0, 200) } }
    const dec = spawnSync('ffmpeg', ['-v', 'error', '-i', p, '-f', 'null', '-'], { encoding: 'utf8' })
    f.decodeOk = dec.status === 0 && dec.stderr.trim() === ''
    f.decodeErrors = f.decodeOk ? null : dec.stderr.slice(0, 200)
    f.playable = !!(f.probe?.video && f.probe.audio && f.probe.duration > 4 && f.decodeOk)
    f.matchesStoredHash = f.sha256 === f.manifestRef.sha256
  }
  const okFiles = files.filter((f) => f.playable)
  report.mp4 = {
    completedItemsInStore: files.length, filesDownloaded: files.filter((f) => f.file).length, playable: okFiles.length,
    distinctSha256: new Set(files.filter((f) => f.file).map((f) => f.sha256)).size, allMatchStoredHash: files.every((f) => f.matchesStoredHash),
    totalBytes: files.reduce((n, f) => n + (f.bytes ?? 0), 0), videoCodecs: [...new Set(okFiles.map((f) => `${f.probe.video.codec} ${f.probe.video.w}x${f.probe.video.h}`))], audioCodecs: [...new Set(okFiles.map((f) => f.probe.audio.codec))],
    durationRange: okFiles.length ? [Math.min(...okFiles.map((f) => f.probe.duration)), Math.max(...okFiles.map((f) => f.probe.duration))] : null,
    files: files.map(({ manifestRef, ...f }) => ({ ...f, manifestSha256: manifestRef?.sha256, manifestDurationSec: manifestRef?.durationSec, manifestSize: manifestRef ? `${manifestRef.width}x${manifestRef.height}` : null })),
  }
  log('mp4', JSON.stringify({ n: report.mp4.completedItemsInStore, playable: report.mp4.playable, distinct: report.mp4.distinctSha256 })); save()

  // ---- ZIP export, then verify it from outside the browser ----
  const exp = await page.evaluate((o) => window.__batch.exportZip(o), { capBytes: capMb * 1024 * 1024 })
  const zips = []
  for (let i = 0; i < exp.archives.length; i++) {
    const a = exp.archives[i]; const key = `zip-${i}`
    const chunks = await page.evaluate(([n, u]) => window.__batch.uploadArchive(n, u), [i, `/__upload/${key}`])
    const buf = Buffer.concat(Array.from({ length: chunks }, (_, c) => uploads.get(`${key}.${c}`))); for (let c = 0; c < chunks; c++) uploads.delete(`${key}.${c}`)
    const path = join(out, 'zip', a.name); writeFileSync(path, buf)
    const t = spawnSync('unzip', ['-t', path], { encoding: 'utf8' })
    const ex = join(out, 'zip', `x-${i}`); mkdirSync(ex, { recursive: true }); spawnSync('unzip', ['-o', '-q', path, '-d', ex])
    zips.push({ name: a.name, bytes: buf.length, sha256Browser: a.sha256, sha256File: sha(buf), unzipT: t.stdout.trim().split('\n').pop(), unzipTExit: t.status, extractedDir: ex, files: a.files })
  }
  const manifest = exp.manifest
  const verifyFiles = manifest.files.map((f) => {
    const z = zips.find((x) => x.name === f.archive); const p = z && join(z.extractedDir, f.file)
    const buf = p && existsSync(p) ? readFileSync(p) : null
    const direct = files.find((x) => x.row === f.row)
    return { row: f.row, file: f.file, archive: f.archive, present: !!buf, sha256Match: !!buf && sha(buf) === f.sha256, sizeMatch: !!buf && buf.length === f.bytes, ffprobeDuration: direct?.probe?.duration ?? null, manifestDuration: f.durationSec, durationClose: direct?.probe?.duration != null && f.durationSec != null && Math.abs(direct.probe.duration - f.durationSec) < 0.05, aspect: f.aspect, hasBrand: !!f.brand.businessName }
  })
  report.zip = {
    capMb, archives: zips.map(({ extractedDir, ...z }) => z), allUnzipTPass: zips.length > 0 && zips.every((z) => z.unzipTExit === 0 && /No errors detected/.test(z.unzipT)),
    manifestCounts: manifest.counts, manifestFilesChecked: verifyFiles.length, sha256AllMatch: verifyFiles.every((v) => v.sha256Match), sizeAllMatch: verifyFiles.every((v) => v.sizeMatch),
    manifestDurationMatchesFfprobe: verifyFiles.every((v) => v.durationClose), everyArchiveHasManifestAndReports: zips.every((z) => ['manifest.json', 'error-report.csv', 'usage-report.json'].every((n) => existsSync(join(z.extractedDir, n)))),
    usage: exp.usage, unreadable: exp.unreadable, oversize: exp.oversize, problemsInManifest: manifest.problems, errorReportCsv: exp.errorReport, verify: verifyFiles,
  }
  log('zip', JSON.stringify({ archives: report.zip.archives.map((a) => [a.name, a.bytes, a.unzipT]), sha256AllMatch: report.zip.sha256AllMatch, files: verifyFiles.length })); save()

  report.consoleErrors = consoleErrors.slice(0, 20)
  report.navigations = navigations
  report.sampleRequests = await page.evaluate(() => window.__batch.requests())
  report.finishedAt = new Date().toISOString()
  if (evidence) {
    mkdirSync(evidence, { recursive: true })
    writeFileSync(join(evidence, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    writeFileSync(join(evidence, 'usage-report.json'), JSON.stringify(exp.usage, null, 2) + '\n')
    writeFileSync(join(evidence, 'error-report.csv'), exp.errorReport)
  }
  save()
  log('DONE', JSON.stringify({ completed: report.final.batch.withSavedOutput, playable: report.mp4.playable, zipOk: report.zip.allUnzipTPass, wallS: report.final.wallS }))
} catch (e) {
  report.crashed = String(e?.stack ?? e).slice(0, 2000); report.navigations = navigations; report.viteLogTail = viteLog.slice(-1500); report.consoleErrors = consoleErrors.slice(0, 20); save(); console.error('CRASH', report.crashed)
}
await stop()
process.exit(report.crashed ? 3 : 0)
