#!/usr/bin/env node
/**
 * Paid-modes real-browser run (remix-new-editor). Drives the REAL durable host engine + REAL paid-generation hook in headless Chromium
 * (paid-host.html) and verifies what comes out with ffprobe and a full ffmpeg decode. Substitutes (see paid-host-main.ts): the Postmill window
 * is a local iframe, the token endpoint and the provider are local stand-ins (the provider is NOT a MuAPI model), uploads go to a local sink.
 *
 *   S1 Free (hook present, no spend)        -> 0 provider requests, every row rendered
 *   S2 Hybrid (one approved request)        -> 1 provider request reused by every row
 *   S3 Full AI (per-row prompts)            -> 1 request per row
 *   S4 Full over the approved max jobs      -> refused, 0 requests, 0 renders
 *   S5 Hybrid with no spend granted         -> refused (spend-not-authorized), 0 requests, 0 renders
 *   S6 Free: cancel mid-batch, retry the cancelled rows one by one
 *   S8 Hybrid, 2 rows x 3 aspect ratios    -> 1 request, 6 MP4 with the right frame sizes (text layout looked at per aspect)
 *   S7 Full: page reload mid-batch + resume -> no second payment, remaining rows render (persistent profile)
 *
 * usage: PLAYWRIGHT_PATH=<playwright module> node paid-run.mjs --out /tmp/paid-out --assets /tmp/bh-assets [--evidence <dir>] [--vite 5610] [--only S1,S2]
 * MP4s go to --out (keep it outside the repo). Nothing is extrapolated: every count in the report was measured in this run.
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const out = arg('out', '/tmp/paid-out'), assets = arg('assets', '/tmp/bh-assets'), evidence = arg('evidence', null)
const vitePort = Number(arg('vite', '5610'))
const only = new Set(arg('only', 'S1,S2,S3,S4,S5,S6,S7,S8').split(','))
const here = import.meta.dirname, repo = join(here, '..', '..')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const ORIGIN = `https://localhost:${vitePort}`
const PAGE = `${ORIGIN}/tools/postmill-render-harness/paid-host.html`
const report = { startedAt: new Date().toISOString(), repo: 'remix-new-editor', scenarios: {}, checks: [], consoleErrors: [], stand_ins: [
  'The "Postmill window" is a same-origin iframe driven with real bridge envelopes. It is NOT the Postmill dialog.',
  'The token endpoint is a local stand-in for the Netlify function (EdDSA, grants spend only when asked and within a ceiling). The page verifies the token with the real verifier.',
  'The provider is a local stand-in that returns a local picture. It is NOT a MuAPI model, and no real provider, key or network was used.',
  'Uploads go to a local sink, not the production uploader.'] }
const check = (name, pass, detail) => { report.checks.push({ name, pass: !!pass, detail: detail ?? null }); log(pass ? 'PASS' : 'FAIL', name, pass ? '' : JSON.stringify(detail ?? null).slice(0, 400)) }

rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'sink'), { recursive: true }); mkdirSync(join(out, 'frames'), { recursive: true })
// Throwaway self-signed certificate (kept in --out, never in the repo).
const tlsKey = join(out, 'tls-key.pem'), tlsCert = join(out, 'tls-cert.pem')
spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', tlsKey, '-out', tlsCert, '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' })
// Node's own fetch (provider-log reads) must accept it too.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'

// Real rows: the generated 100-business CSV; the product picture is left out of Hybrid/Full rows so there is something to generate.
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}
const table = parseCsv(readFileSync(join(assets, 'businesses.csv'), 'utf8').replaceAll('__BASE__', `${ORIGIN}/paid/assets`))
const head = table[0]
const COLS = { business_name: 'businessName', logo_url: 'logoUrl', product_image_url: 'productUrl', primary_color: 'primaryColor', accent_color: 'accentColor', headline: 'headline', offer: 'offer', cta: 'cta', phone: 'phone', website: 'website' }
const rowsFrom = (start, n, { product }) => table.slice(1 + start, 1 + start + n).map((r) => {
  const o = {}
  head.forEach((h, i) => { if (COLS[h] && (product || COLS[h] !== 'productUrl')) o[COLS[h]] = r[i] })
  return o
})
const fieldMapFor = (rows) => Object.fromEntries(Object.keys(rows[0]).map((k) => [k, k]))

const vite = spawn('npx', ['vite', '--config', join(here, 'vite.paid.config.mjs')], { cwd: repo, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none', PAID_PORT: String(vitePort), PAID_ASSETS: assets, PAID_OUT: out, PAID_TLS_KEY: tlsKey, PAID_TLS_CERT: tlsCert } })
let viteLog = ''; vite.stdout.on('data', (d) => { viteLog += d }); vite.stderr.on('data', (d) => { viteLog += d })
const stopVite = () => { try { process.kill(-vite.pid, 'SIGTERM') } catch { /* already gone */ } }
process.on('exit', stopVite)
for (let i = 0; i < 120; i++) { if (/Local:/.test(viteLog)) break; await sleep(500) }
if (!/Local:/.test(viteLog)) { console.error(viteLog); stopVite(); process.exit(2) }

const probe = (file) => {
  const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,duration', '-show_entries', 'format=duration,size', '-of', 'json', file], { encoding: 'utf8' })
  let j = {}; try { j = JSON.parse(p.stdout) } catch { /* handled below */ }
  const v = (j.streams || []).find((s) => s.codec_type === 'video'), a = (j.streams || []).find((s) => s.codec_type === 'audio')
  const dec = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' })
  const duration = Number(j.format?.duration ?? 0)
  return { file, bytes: statSync(file).size, video: v ? `${v.codec_name} ${v.width}x${v.height}` : null, audio: a ? a.codec_name : null, duration, decodeErrors: (dec.stderr || '').trim().length, decodeExit: dec.status,
    playable: !!v && !!a && duration > 4 && dec.status === 0 && !(dec.stderr || '').trim() }
}

async function newPage(browser, resume = false) {
  const page = await browser.newPage({ ignoreHTTPSErrors: true })
  page.on('console', (m) => { if (m.type() === 'error' && !/remotion\.pro|Failed to send usage event|Failed to load resource.*(403|net::)/i.test(m.text())) report.consoleErrors.push(m.text().slice(0, 300)) })
  page.on('pageerror', (e) => report.consoleErrors.push(String(e).slice(0, 300)))
  await page.goto(PAGE + (resume ? '?resume=1' : ''))
  await page.waitForFunction(() => document.getElementById('log')?.textContent === 'ready' || document.getElementById('log')?.textContent?.startsWith('FAILED'), null, { timeout: 120_000 })
  const t = await page.evaluate(() => document.getElementById('log').textContent)
  if (t !== 'ready') throw new Error(t)
  return page
}
const summarize = (inbox) => ({
  rowDone: inbox.filter((m) => m.type === 'row-done').map((m) => ({ row: m.payload.rowIndex, status: m.payload.status, delivery: m.payload.delivery?.kind ?? null })),
  errors: inbox.filter((m) => m.type === 'error').map((m) => ({ code: m.payload.code, message: String(m.payload.message ?? '').slice(0, 200) })),
  lastProgress: [...inbox].reverse().find((m) => m.type === 'progress')?.payload ?? null,
})
const doneCount = (s) => s.rowDone.filter((r) => r.status === 'done').length
const sinkFiles = () => readdirSync(join(out, 'sink')).filter((f) => f.endsWith('.mp4'))
const providerLog = () => JSON.parse(readFileSync(join(out, 'provider-log.json'), 'utf8').toString() || '[]')
const HYBRID = { kind: 'image', model: 'qa-standin-image', prompt: 'Bright storefront photo, product centered, clean background', target: 'productUrl', unitCostUsd: 0.04, aspectRatio: '16:9' }
const FULL = { kind: 'image', model: 'qa-standin-image', prompt: 'Product photo for {businessName}: {offer}', target: 'productUrl', unitCostUsd: 0.04, aspectRatio: '16:9' }

const browser = await chromium.launch()
try {
  const page = await newPage(browser)
  const S = report.scenarios
  const run = async (key, title, fn) => { if (!only.has(key)) return; log(key, title); const t0 = Date.now(); const filesBefore = sinkFiles().length; const callsBefore = await page.evaluate(() => window.__paid.providerCalls()); S[key] = { title }; try { await fn(S[key]) } catch (e) { S[key].error = String(e); check(`${key} ran`, false, String(e)) } S[key].seconds = Math.round((Date.now() - t0) / 1000); S[key].newMp4Files = sinkFiles().length - filesBefore; S[key].providerRequests = (await page.evaluate(() => window.__paid.providerCalls())) - callsBefore }
  const start = (o) => page.evaluate((o) => window.__paid.start(o), o)
  const inboxFrom = (n) => page.evaluate((n) => window.__paid.inbox().slice(n), n)
  const lenNow = () => page.evaluate(() => window.__paid.inboxLength())

  await run('S1', 'Free: zero provider requests even with the hook installed', async (s) => {
    const rows = rowsFrom(0, 4, { product: true }); const n0 = await lenNow()
    await start({ batchId: 'batch_free_000001', mode: 'free', rows, fieldMap: fieldMapFor(rows), approved: HYBRID, spend: { maxJobs: 5, maxSpendUsd: 1 } })
    Object.assign(s, summarize(await inboxFrom(n0)))
    s.modes = await page.evaluate(() => window.__paid.caps()?.modes)
    check('S1 free: 4 rows done', doneCount(s) === 4, s.rowDone)
  })

  await run('S2', 'Hybrid: one approved request reused by every row', async (s) => {
    const rows = rowsFrom(4, 3, { product: false }); const n0 = await lenNow()
    await start({ batchId: 'batch_hybrid_00001', mode: 'hybrid', rows, fieldMap: { ...fieldMapFor(rows), productUrl: 'productUrl' }, approved: HYBRID, spend: { maxJobs: 3, maxSpendUsd: 1 } })
    Object.assign(s, summarize(await inboxFrom(n0)))
    s.caps = await page.evaluate(() => ({ modes: window.__paid.caps()?.modes, spend: window.__paid.caps()?.spendAuthorization }))
    s.usage = (await page.evaluate(() => window.__paid.usages())).at(-1)
    check('S2 hybrid: 3 rows done', doneCount(s) === 3, s.rowDone)
  })

  await run('S3', 'Full AI: one request per row', async (s) => {
    const rows = rowsFrom(7, 3, { product: false }); const n0 = await lenNow()
    await start({ batchId: 'batch_full_0000001', mode: 'full', rows, fieldMap: { ...fieldMapFor(rows), productUrl: 'productUrl' }, approved: FULL, spend: { maxJobs: 3, maxSpendUsd: 1 } })
    Object.assign(s, summarize(await inboxFrom(n0)))
    s.usage = (await page.evaluate(() => window.__paid.usages())).at(-1)
    check('S3 full: 3 rows done', doneCount(s) === 3, s.rowDone)
  })

  await run('S4', 'Full over the approved max jobs: refused', async (s) => {
    const rows = rowsFrom(10, 4, { product: false }); const n0 = await lenNow()
    await start({ batchId: 'batch_over_0000001', mode: 'full', rows, fieldMap: { ...fieldMapFor(rows), productUrl: 'productUrl' }, approved: FULL, spend: { maxJobs: 2, maxSpendUsd: 1 } })
    Object.assign(s, summarize(await inboxFrom(n0)))
    check('S4 over limit: refused with generation-failed, nothing done', s.errors.some((e) => e.code === 'generation-failed') && doneCount(s) === 0, s)
  })

  await run('S5', 'Hybrid with no spend granted: refused', async (s) => {
    const rows = rowsFrom(14, 2, { product: false }); const n0 = await lenNow()
    await start({ batchId: 'batch_nospend_0001', mode: 'hybrid', rows, fieldMap: { ...fieldMapFor(rows), productUrl: 'productUrl' }, approved: HYBRID, spend: null })
    Object.assign(s, summarize(await inboxFrom(n0)))
    check('S5 no spend: refused with spend-not-authorized, nothing done', s.errors.some((e) => e.code === 'spend-not-authorized') && doneCount(s) === 0, s)
  })

  await run('S6', 'Free: cancel mid-batch, then retry the cancelled rows one by one', async (s) => {
    const rows = rowsFrom(16, 4, { product: true }); const n0 = await lenNow(); const id = 'batch_cancel_00001'
    await start({ batchId: id, mode: 'free', rows, fieldMap: fieldMapFor(rows), wait: false })
    await page.waitForFunction((n0) => window.__paid.inbox().slice(n0).filter((m) => m.type === 'row-done' && m.payload.status === 'done').length >= 1, n0, { timeout: 300_000 })
    await page.evaluate((id) => window.__paid.cancel(id), id)
    await page.waitForFunction((n0) => window.__paid.inbox().slice(n0).some((m) => m.type === 'progress' && ['cancelled', 'finished'].includes(m.payload.state)), n0, { timeout: 120_000 })
    let sum = summarize(await inboxFrom(n0))
    s.afterCancel = { done: doneCount(sum), statuses: sum.rowDone }
    const cancelledRows = sum.rowDone.filter((r) => r.status === 'cancelled').map((r) => r.row)
    s.cancelledRows = cancelledRows
    for (const r of cancelledRows) await page.evaluate(([id, r]) => window.__paid.retryRow(id, r), [id, r])
    await page.evaluate(() => window.__paid.flush())
    const batch = (await page.evaluate(() => window.__paid.batches())).find((b) => b.batchId === id)
    s.finalCounts = batch.counts
    s.items = batch.items.map((i) => ({ row: i.row, status: i.status, attempts: i.attempts, hasOutput: i.hasOutput }))
    check('S6 cancel kept finished rows and cancelled the rest', s.afterCancel.done >= 1 && cancelledRows.length >= 1, s.afterCancel)
    check('S6 retry finished every row, 4 saved files', batch.counts.done === 4 && batch.counts.withSavedOutput === 4, batch.counts)
  })
  await run('S8', 'Hybrid: 2 rows x 3 aspect ratios share one generated image', async (s) => {
    const rows = rowsFrom(24, 2, { product: false }); const n0 = await lenNow()
    await start({ batchId: 'batch_aspects_00001', mode: 'hybrid', rows, fieldMap: { ...fieldMapFor(rows), productUrl: 'productUrl' }, aspects: ['16:9', '9:16', '1:1'], approved: { ...HYBRID, prompt: 'Aspect-ratio test: shop front photo, soft daylight' }, spend: { maxJobs: 2, maxSpendUsd: 1 } })
    Object.assign(s, summarize(await inboxFrom(n0)))
    check('S8 aspects: 6 rows done (2 rows x 3 aspects)', doneCount(s) === 6, s.rowDone)
  })
  report.stand_in_note = 'S7 uses a persistent browser profile only because Chromium cannot read IndexedDB blobs after a reload in an ephemeral context (see evidence/batch-100).'
  await page.close()

  if (only.has('S7')) {
    log('S7 Full: reload mid-batch and resume (persistent profile)')
    const profile = join(out, 'profile'); mkdirSync(profile, { recursive: true })
    await browser.close().catch(() => {})
    const ctx = await chromium.launchPersistentContext(profile, { ignoreHTTPSErrors: true })
    const s = (report.scenarios.S7 = { title: 'Full: reload mid-batch, resume: no second payment' })
    const t0 = Date.now(); const filesBefore = sinkFiles().length
    const p1 = await ctx.newPage(); await p1.goto(PAGE)
    await p1.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 120_000 })
    const rows = rowsFrom(20, 4, { product: false }); const id = 'batch_reload_000001'
    const callsBefore = (await (await fetch(`${ORIGIN}/paid/provider-log`)).json()).length
    await p1.evaluate((o) => window.__paid.start(o), { batchId: id, mode: 'full', rows, fieldMap: { ...fieldMapFor(rows), productUrl: 'productUrl' }, approved: FULL, spend: { maxJobs: 4, maxSpendUsd: 1 }, wait: false })
    await p1.waitForFunction(() => window.__paid.inbox().filter((m) => m.type === 'row-done' && m.payload.status === 'done').length >= 2, null, { timeout: 300_000 })
    await p1.evaluate(() => window.__paid.flush())
    const before = (await p1.evaluate(() => window.__paid.batches())).find((b) => b.batchId === id)
    s.beforeReload = before.counts
    const callsMid = (await (await fetch(`${ORIGIN}/paid/provider-log`)).json()).length - callsBefore
    await p1.close()
    const p2 = await ctx.newPage(); await p2.goto(PAGE + '?resume=1')
    await p2.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 120_000 })
    // the resumed batch is reported to the iframe of the new page; wait until the store says every row is done
    for (let i = 0; i < 600; i++) {
      const b = (await p2.evaluate(() => window.__paid.batches())).find((b) => b.batchId === id)
      if (b && b.counts.done === 4) break
      await sleep(1000)
    }
    await p2.evaluate(() => window.__paid.flush())
    const after = (await p2.evaluate(() => window.__paid.batches())).find((b) => b.batchId === id)
    s.resumeReport = await p2.evaluate(() => window.__resumeReport)
    s.afterReload = after.counts; s.mode = after.mode; s.generation = after.generation
    s.items = after.items.map((i) => ({ row: i.row, status: i.status, interruptions: i.interruptions, hasOutput: i.hasOutput }))
    const callsEnd = (await (await fetch(`${ORIGIN}/paid/provider-log`)).json()).length - callsBefore
    s.providerRequestsBeforeReload = callsMid; s.providerRequestsTotal = callsEnd
    check('S7 reload: 4 of 4 saved after resume', after.counts.done === 4 && after.counts.withSavedOutput === 4, after.counts)
    check('S7 reload: the resume did not pay again (provider requests unchanged by the resume)', callsEnd === callsMid && callsEnd === 4, { callsMid, callsEnd })
    check('S7 reload: stored as full with the generation usage', after.mode === 'full' && after.generation?.providerCalls === 4, { mode: after.mode, generation: after.generation })
    s.seconds = Math.round((Date.now() - t0) / 1000); s.newMp4Files = sinkFiles().length - filesBefore
    await ctx.close()
  }

  // Provider requests per scenario come from the stand-in provider's own log (what a paid account would have been billed for).
  const plog = existsSync(join(out, 'provider-log.json')) ? providerLog() : []
  report.providerLog = plog.map((p) => ({ n: p.n, model: p.model, kind: p.kind, prompt: p.prompt.slice(0, 80) }))
  const ok = (k) => S[k] && !S[k].error
  if (ok('S1')) check('S1 free: 0 provider requests', S.S1.providerRequests === 0, S.S1.providerRequests)
  if (ok('S2')) { check('S2 hybrid: exactly 1 provider request for 3 rows', S.S2.providerRequests === 1 && S.S2.rowDone?.length === 3, S.S2.providerRequests); check('S2 hybrid: usage reports 1 call, 3 rows reused', S.S2.usage?.providerCalls === 1 && S.S2.usage?.rowsGenerated === 3, S.S2.usage) }
  if (ok('S3')) { check('S3 full: exactly 3 provider requests for 3 rows', S.S3.providerRequests === 3, S.S3.providerRequests); check('S3 full: usage reports 3 calls, estimate 0.12', S.S3.usage?.providerCalls === 3 && Math.abs(S.S3.usage?.estimatedSpendUsd - 0.12) < 1e-9, S.S3.usage) }
  if (ok('S8')) check('S8 aspects: exactly 1 provider request for 6 videos', S.S8.providerRequests === 1 && S.S8.newMp4Files === 6, { r: S.S8.providerRequests, f: S.S8.newMp4Files })
  if (ok('S4')) check('S4 over limit: 0 provider requests and 0 MP4 files', S.S4.providerRequests === 0 && S.S4.newMp4Files === 0, { r: S.S4.providerRequests, f: S.S4.newMp4Files })
  if (ok('S5')) check('S5 no spend: 0 provider requests and 0 MP4 files', S.S5.providerRequests === 0 && S.S5.newMp4Files === 0, { r: S.S5.providerRequests, f: S.S5.newMp4Files })

  // Verify every MP4 that exists on disk.
  const files = sinkFiles().sort()
  const probes = files.map((f) => probe(join(out, 'sink', f)))
  report.mp4 = { onDisk: files.length, playable: probes.filter((p) => p.playable).length, distinctSha256: new Set(files.map((f) => createHash('sha256').update(readFileSync(join(out, 'sink', f))).digest('hex'))).size, totalBytes: probes.reduce((a, p) => a + p.bytes, 0), files: probes.map((p) => ({ ...p, file: p.file.split('/').pop() })) }
  check('every MP4 on disk is playable (h264 + aac, > 4 s, full decode clean)', report.mp4.onDisk > 0 && report.mp4.playable === report.mp4.onDisk, report.mp4.files.filter((f) => !f.playable))
  // One frame per mode to look at.
  for (const [tag, pat] of [['free', 'batch_free_000001-row01'], ['hybrid', 'batch_hybrid_00001-row01'], ['full', 'batch_full_0000001-row01'], ['full-row3', 'batch_full_0000001-row03']]) {
    const f = files.find((x) => x.startsWith(pat)); if (!f) continue
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', '2.5', '-i', join(out, 'sink', f), '-frames:v', '1', join(out, 'frames', `${tag}.png`)])
  }
  const dims = { '16x9': '1920x1080', '9x16': '1080x1920', '1x1': '1080x1080' }
  const wrong = report.mp4.files.filter((f) => { const m = /-(16x9|9x16|1x1)\.mp4$/.exec(f.file); return m && !String(f.video).endsWith(dims[m[1]]) })
  check('every MP4 has the frame size of its aspect ratio', wrong.length === 0, wrong.map((f) => [f.file, f.video]))
  for (const a of ['16x9', '9x16', '1x1']) { const f = files.find((x) => x.startsWith('batch_aspects_00001-row01') && x.endsWith(`-${a}.mp4`)); if (f) { spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', '2.5', '-i', join(out, 'sink', f), '-frames:v', '1', join(out, 'frames', `aspect-${a}.png`)]); spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', '4.6', '-i', join(out, 'sink', f), '-frames:v', '1', join(out, 'frames', `aspect-${a}-end.png`)]) } }
  check('no unexpected console errors', report.consoleErrors.length === 0, report.consoleErrors)
  report.passed = report.checks.every((c) => c.pass)
  report.finishedAt = new Date().toISOString()
} finally {
  try { await browser.close() } catch { /* closed */ }
  stopVite()
  writeFileSync(join(out, 'paid-report.json'), JSON.stringify(report, null, 2))
  if (evidence) { mkdirSync(evidence, { recursive: true }); writeFileSync(join(evidence, 'paid-report.json'), JSON.stringify(report, null, 2)) }
}
log(report.passed ? 'ALL PASSED' : 'SOME CHECKS FAILED', `mp4 on disk ${report.mp4?.onDisk} playable ${report.mp4?.playable}`)
process.exit(report.passed ? 0 : 1)
