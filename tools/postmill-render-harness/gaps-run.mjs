#!/usr/bin/env node
/**
 * Dialog-gaps real-browser run (remix-new-editor). Drives the ORIGINAL upstream Postmill Bulk Create dialog (patch 0002, built in a scratch
 * copy) against a host page of THIS repo (gaps-host.html: real durable host engine, real renderer, real IndexedDB batch store, local sink).
 *
 *   A  cancel mid-batch, retry ONE cancelled row, then "Retry all failed or cancelled"             (gap 1)
 *   B  Download of a finished row: sink answers like Supabase (attachment URL, no CORS)            (gap 3)
 *   C  Download via a CORS fetch (sink with Access-Control-Allow-Origin: *)                        (gap 3)
 *   D  Download when the storage server allows neither: honest message, Open video still works     (gap 3)
 *   E  host page reloaded mid-batch WITHOUT resuming: dialog must not hang                         (gap 2)
 *   F  host page reloaded mid-batch WITH resume: dialog reattaches and finishes                    (gap 2)
 *
 * usage: PLAYWRIGHT_PATH=<playwright module> node gaps-run.mjs --out /tmp/pm-gaps/out --evidence docs/postmill/evidence/dialog-gaps
 *        [--vite 5600] [--pm 4600] [--env /tmp/pm-gaps/postmill/.env] [--assets /tmp/pm-gaps/assets] [--user <uuid>] [--only A,B]
 */
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const out = arg('out', '/tmp/pm-gaps/out'), evidence = arg('evidence', '/tmp/pm-gaps/evidence')
const vitePort = Number(arg('vite', '5600')), pmPort = Number(arg('pm', '4600'))
const envFile = arg('env', '/tmp/pm-gaps/postmill/.env'), assets = arg('assets', '/tmp/pm-gaps/assets')
const userId = arg('user', '11111111-2222-4333-8444-555555555555')
const relaxCsp = process.argv.includes('--relax-csp')
const only = new Set((arg('only', 'A,B,C,D,E,F')).split(','))
const here = import.meta.dirname, repo = join(here, '..', '..')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const PM = `http://localhost:${pmPort}`, HOST_ORIGIN = `https://localhost:${vitePort}`
const shots = join(evidence, 'screenshots')
const report = { startedAt: new Date().toISOString(), steps: {}, errors: [], checks: [] }
const note = (k, v) => { report.steps[k] = v; log(k, typeof v === 'string' ? v : JSON.stringify(v).slice(0, 500)) }
const check = (name, pass, detail) => { report.checks.push({ name, pass: !!pass, detail }); log(pass ? 'PASS' : 'FAIL', name, pass ? '' : JSON.stringify(detail ?? null).slice(0, 400)) }

rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'downloads'), { recursive: true }); mkdirSync(shots, { recursive: true })

// CSVs: the real 10-row businesses.csv (gen-assets.py) with its __BASE__ placeholder pointed at the host origin, and shorter cuts of it.
const full = readFileSync(join(assets, 'businesses.csv'), 'utf8').replaceAll('__BASE__', `${HOST_ORIGIN}/pm17-assets`)
const lines = full.trimEnd().split('\n')
const csv = (n) => { const p = join(out, `rows-${n}.csv`); writeFileSync(p, [lines[0], ...lines.slice(1, 1 + n)].join('\n') + '\n'); return p }
const csv10 = csv(10), csv2 = csv(2), csv4 = csv(4), csv6 = csv(6)
note('csv', { sourceSha256: sha(readFileSync(join(assets, 'businesses.csv'))), rows: lines.length - 1 })

const vite = spawn('npx', ['vite', '--config', 'tools/postmill-render-harness/vite.gaps.config.mjs'], {
  cwd: repo, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, BROWSER: 'none', PM17_PORT: String(vitePort), PM17_ASSETS: assets, PM17_OUT: out, PM17_POSTMILL_ORIGIN: PM },
})
let viteLog = ''; vite.stdout.on('data', (d) => { viteLog += d }); vite.stderr.on('data', (d) => { viteLog += d })
let ctx = null
const stop = async () => { try { await ctx?.close() } catch {} try { process.kill(-vite.pid, 'SIGTERM') } catch {} }
process.on('exit', () => { try { process.kill(-vite.pid, 'SIGTERM') } catch {} })
for (let i = 0; i < 240 && !/Local:/.test(viteLog); i++) await sleep(500)
if (!/Local:/.test(viteLog)) { console.error('vite did not start:\n' + viteLog.slice(-2500)); await stop(); process.exit(2) }

const secret = /JWT_SECRET="?([^"\n]+)"?/.exec(readFileSync(envFile, 'utf8'))[1]
const jsonwebtoken = require(join(envFile.replace(/\/\.env$/, ''), 'node_modules/jsonwebtoken'))
const authJwt = jsonwebtoken.sign({ id: userId }, secret, { expiresIn: '1d', algorithm: 'HS256' })

ctx = await chromium.launchPersistentContext(join(out, 'profile'), {
  headless: true, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 }, acceptDownloads: true,
  args: ['--no-sandbox', '--no-proxy-server', '--enable-precise-memory-info', ...(relaxCsp ? ['--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessForNavigations,BlockInsecurePrivateNetworkRequests'] : [])],
})
await ctx.addCookies([{ name: 'auth', value: authJwt, url: PM }])
if (relaxCsp) {
  // QA rig only: add the host origin to the Postmill document's CSP connect-src, to show what the fetch->blob path does when Postmill's CSP allows the storage origin.
  await ctx.route(`${PM}/**`, async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue()
    const r = await route.fetch(); const h = { ...r.headers() }
    for (const k of Object.keys(h)) if (k.toLowerCase() === 'content-security-policy') h[k] = h[k].replace('connect-src ', `connect-src ${HOST_ORIGIN} `)
    await route.fulfill({ response: r, headers: h })
  })
}
const allRequests = []
ctx.on('request', (r) => allRequests.push(r.url()))
const PAID = /muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi/i
const consoleErrors = []
const downloads = []
ctx.on('page', (p) => p.on('download', (d) => downloads.push(d)))

const hostUrl = (resume) => `${HOST_ORIGIN}/tools/postmill-render-harness/gaps-host.html?resume=${resume ? 1 : 0}`
const host = ctx.pages()[0] ?? await ctx.newPage()
host.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('host: ' + m.text().slice(0, 300)) })
host.on('pageerror', (e) => consoleErrors.push('host pageerror: ' + String(e).slice(0, 300)))
const openHost = async (resume) => { await host.goto(hostUrl(resume)); await host.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 }) }
const probe = (file) => {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString())
  const v = j.streams.find((s) => s.codec_type === 'video'), a = j.streams.find((s) => s.codec_type === 'audio')
  let decode = 'ok'
  try { execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] }) } catch (e) { decode = String(e.stderr || e).slice(0, 200) }
  return { video: v && `${v.codec_name} ${v.width}x${v.height}`, audio: a && `${a.codec_name} ${a.sample_rate}Hz`, duration: Number(j.format.duration), bytes: Number(j.format.size), decode }
}

let pm = null, dlg = null
const text = async () => (await dlg.innerText())
const rowLines = async () => dlg.locator('div[class*="max-h-[260px]"] > div').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
const waitText = async (re, ms = 240000) => { const t0 = Date.now(); for (;;) { const t = await text(); if (re.test(t)) return t; if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${re}; dialog says: ${t.slice(-600)}`); await pm.waitForTimeout(250) } }
const renderedCount = async () => { const m = /(\d+) rendered/.exec(await text()); return m ? Number(m[1]) : 0 }
const shot = async (name) => { await pm.waitForTimeout(500); await pm.screenshot({ path: `${shots}/${name}.png` }) }
const scrollList = async (to) => dlg.locator('div[class*="max-h-[260px]"]').first().evaluate((el, t) => { el.scrollTop = t === 'end' ? el.scrollHeight : 0 }, to)
const startAnother = async (file, label) => {
  const again = dlg.getByRole('button', { name: /^Start (another|a new) batch$/ })
  if (await again.count()) await again.click()
  await dlg.getByLabel('Master video').waitFor({ timeout: 20000 })
  await dlg.locator('input[type=file]').setInputFiles(file)
  await pm.waitForTimeout(1200)
  const btn = dlg.getByRole('button', { name: /^Create \d+ videos$/ })
  note(`${label}-start-button`, await btn.innerText())
  await btn.click()
}
const okRenders = async () => (await host.evaluate(() => window.__gaps.metrics())).filter((m) => m.ok)
const oneBatchMetricsCheck = async (label, expectedLabels) => {
  const ok = await okRenders(); const counts = {}
  for (const m of ok) counts[m.label] = (counts[m.label] ?? 0) + 1
  return counts
}

try {
  await openHost(false)
  await host.evaluate(() => window.__gaps.setSinkMode('supa'))

  // ---- open Postmill from the host, create the vehicle design, open File > Bulk Create (as pm17-run.mjs) ----
  const popupP = ctx.waitForEvent('page')
  await host.evaluate((u) => window.__gaps.openPostmill(u), `${PM}/media/designer`)
  pm = await popupP
  pm.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('postmill: ' + m.text().slice(0, 300)) })
  pm.on('dialog', (d) => { report.errors.push(`UNEXPECTED browser alert/confirm: ${d.message()}`); d.dismiss() })
  const pmRequests = []
  pm.on('response', (r) => { if (r.status() >= 400) consoleErrors.push(`postmill http ${r.status()} ${r.request().method()} ${r.url().slice(0, 120)}`) })
  pm.on('requestfailed', (r) => consoleErrors.push(`postmill requestfailed ${r.url().slice(0, 120)} ${r.failure()?.errorText}`))
  pm.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== PM || !/^\/(_next|static)/.test(u.pathname)) pmRequests.push(`${r.method()} ${u.origin === PM ? u.pathname : u.origin}`) })
  await pm.waitForLoadState('networkidle')
  await pm.setViewportSize({ width: 1440, height: 900 })
  await pm.getByText('New Photo', { exact: true }).click()
  await pm.locator('.z-400').getByText('Instagram Post', { exact: true }).click()
  await pm.locator('.z-400 button').filter({ hasText: /^Create/ }).last().click()
  await pm.waitForTimeout(1500)
  await pm.mouse.click(379, 269); await pm.waitForTimeout(300); await pm.mouse.click(700, 330); await pm.waitForTimeout(800)
  await pm.mouse.dblclick(717, 338); await pm.waitForTimeout(500); await pm.keyboard.press('Control+a'); await pm.keyboard.type('{{business_name}}')
  await pm.mouse.click(950, 700); await pm.waitForTimeout(500)
  await pm.getByText('File', { exact: true }).first().click()
  await pm.getByText(/^Bulk Create/).first().click()
  await pm.waitForTimeout(800)
  dlg = pm.getByRole('dialog', { name: 'Bulk Create' })
  await pm.setViewportSize({ width: 1440, height: 1800 })
  await dlg.locator('input[name=bulk-output][value=video]').check()
  await dlg.getByLabel('Master video').waitFor({ timeout: 20000 })

  // ===== A: cancel, retry ONE cancelled row, retry ALL =====
  if (only.has('A')) {
    await dlg.locator('input[type=file]').setInputFiles(csv10)
    await pm.waitForTimeout(1200)
    await dlg.getByRole('button', { name: /^Create \d+ videos$/ }).click()
    for (let i = 0; i < 480 && (await renderedCount()) < 3; i++) await pm.waitForTimeout(250)
    await pm.waitForTimeout(1500) // a render is in flight
    await shot('01-A-mid-batch-3-rendered')
    await dlg.getByRole('button', { name: 'Cancel', exact: true }).click()
    await waitText(/Rendering cancelled/, 60000)
    await pm.waitForTimeout(800)
    const afterCancel = await rowLines()
    note('A-after-cancel-rows', afterCancel)
    note('A-after-cancel-counts', (await text()).split('\n').filter((l) => /rendered ·/.test(l)))
    const retryBtns = await dlg.getByRole('button', { name: 'Retry', exact: true }).count()
    const cancelledRows = afterCancel.filter((l) => /Cancelled/.test(l)).length
    await scrollList('end'); await shot('02-A-cancelled-rows-have-Retry')
    check('A1 every cancelled row has a Retry button', retryBtns === cancelledRows && cancelledRows >= 6, { retryBtns, cancelledRows })
    check('A2 a Retry all button is offered with the right count', await dlg.getByRole('button', { name: new RegExp(`^Retry all failed or cancelled \\(${cancelledRows}\\)$`) }).count() === 1, { cancelledRows })
    const okBefore = await okRenders()
    const doneBefore = new Set(okBefore.map((m) => m.label))
    const storeBefore = (await host.evaluate(async () => { await window.__gaps.flush(); return window.__gaps.batches() })).at(-1)
    note('A-store-after-cancel', storeBefore.items.map((i) => `${i.row}:${i.status}:a${i.attempts}`))
    // retry ONE: the 5th row
    const row5 = dlg.locator('div[class*="max-h-[260px]"] > div').filter({ hasText: /^Row 5 / })
    await row5.getByRole('button', { name: 'Retry', exact: true }).click()
    await pm.waitForTimeout(400)
    note('A-row5-right-after-click', (await rowLines())[4])
    await waitText(/Videos rendered/, 120000)
    for (let i = 0; i < 240 && (await okRenders()).length < okBefore.length + 1; i++) await pm.waitForTimeout(250)
    await pm.waitForTimeout(800)
    const afterOne = await okRenders()
    const newOnes = afterOne.slice(okBefore.length).map((m) => m.label)
    note('A-after-single-retry', { newlyRendered: newOnes, rows: await rowLines() })
    await scrollList('end'); await shot('03-A-one-cancelled-row-retried')
    check('A3 retrying one cancelled row renders exactly that row (not a finished one, not the others)', newOnes.length === 1 && !doneBefore.has(newOnes[0]) && /Row 5 .*Open video/.test((await rowLines())[4]), { newOnes })
    check('A4 the other cancelled rows stay cancelled with their own Retry', (await dlg.getByRole('button', { name: 'Retry', exact: true }).count()) === cancelledRows - 1, { count: await dlg.getByRole('button', { name: 'Retry', exact: true }).count() })
    // retry ALL
    await dlg.getByRole('button', { name: /^Retry all failed or cancelled/ }).click()
    await pm.waitForTimeout(400)
    note('A-right-after-retry-all', (await rowLines()).filter((l) => /Waiting|Cancelled|%/.test(l)).length + ' rows not finished')
    await shot('04-A-retry-all-waiting-rows')
    await waitText(/10 rendered · 0 failed · 0 waiting/, 360000)
    await pm.waitForTimeout(800)
    await scrollList('start'); await shot('05-A-all-10-rendered-rows-1-7')
    await scrollList('end'); await shot('05-A-all-10-rendered-rows-4-10')
    const counts = await oneBatchMetricsCheck()
    note('A-successful-renders-per-row', counts)
    check('A5 after retry-all all 10 rows are done, each rendered successfully EXACTLY once (no finished row re-rendered)', Object.keys(counts).length === 10 && Object.values(counts).every((n) => n === 1), counts)
    const storeAfter = (await host.evaluate(async () => { await window.__gaps.flush(); return window.__gaps.batches() })).at(-1)
    note('A-store-final', storeAfter.items.map((i) => `${i.row}:${i.status}:a${i.attempts}`))
    check('A6 the batch store holds 10 done items with outputs; retried items counted attempts', storeAfter.counts.done === 10 && storeAfter.counts.withSavedOutput === 10 && storeAfter.items.slice(0, 3).every((i) => i.attempts === 1), storeAfter.counts)
    report.batchA = { batchId: storeAfter.batchId, items: storeAfter.items }

    // ===== B: Download, sink behaves like Supabase (attachment URL, no CORS) =====
    if (only.has('B')) {
      const dl = dlg.getByRole('link', { name: 'Download', exact: true })
      const nLinks = await dl.count()
      const hrefs = await dl.evaluateAll((els) => els.map((e) => ({ href: e.href, target: e.target, rel: e.rel, download: e.getAttribute('download') })))
      note('B-download-links', hrefs.slice(0, 2))
      await scrollList('start'); await shot('06-B-Download-and-Open-links')
      check('B1 every finished row has a Download link whose href is the storage attachment URL', nLinks === 10 && hrefs.every((h) => /\/storage\/v1\/object\/public\/personalization-assets\/.+\?download=[A-Za-z0-9._-]+\.mp4$/.test(h.href) && h.target === '_blank'), { nLinks, first: hrefs[0] })
      // the same URL, requested from the Postmill origin as a script: a CORS fetch is refused (so only the attachment link can work here)
      const cors = await pm.evaluate(async (u) => { try { const r = await fetch(u, { mode: 'cors' }); return `unexpected ${r.status}` } catch (e) { return String(e) } }, hrefs[0].href)
      await pm.waitForTimeout(300)
      const csp = consoleErrors.filter((e) => /Content Security Policy|connect-src/i.test(e)).slice(-1)
      note('B-direct-fetch-from-postmill-origin', { result: cors, console: csp })
      check('B2 a script on the Postmill origin cannot fetch that URL (blocked here by Postmill\'s CSP connect-src, and the sink sends no CORS headers either), so the attachment link is what makes it work', relaxCsp || /Failed to fetch|NetworkError|CORS/i.test(cors), { cors, csp })
      const before = downloads.length
      await dl.nth(0).click()
      for (let i = 0; i < 80 && downloads.length === before; i++) await pm.waitForTimeout(250)
      const d = downloads[before]
      check('B3 clicking Download starts a browser download', !!d, { downloads: downloads.length })
      if (d) {
        const file = join(out, 'downloads', `B-${d.suggestedFilename()}`)
        await d.saveAs(file)
        const bytes = readFileSync(file)
        const name = new URL(hrefs[0].href).pathname.split('/').pop()
        const sinkSha = sha(readFileSync(join(out, 'sink', name)))
        const p = probe(file)
        note('B-downloaded-file', { suggestedFilename: d.suggestedFilename(), url: d.url().replace(/\?.*/, '?…'), sha256: sha(bytes), sinkSha256: sinkSha, ...p })
        check('B4 the downloaded file is the exact file the sink stored (sha256) and is named after the row', sha(bytes) === sinkSha && /^Bright-Smile-Dental-16x9\.mp4$/.test(d.suggestedFilename()), { name: d.suggestedFilename() })
        check('B5 ffprobe + full decode: H.264 + AAC, ~5 s, decode clean', /h264 1920x1080/.test(p.video) && /aac/.test(p.audio) && p.duration > 4 && p.decode === 'ok', p)
      }
    }
  }

  // ===== C: Download through a CORS fetch (sink answers with CORS headers, no attachment URL) =====
  if (only.has('C')) {
    await host.evaluate(() => window.__gaps.setSinkMode('cors'))
    await startAnother(csv2, 'C')
    await waitText(/2 rendered · 0 failed · 0 waiting/, 180000)
    await pm.waitForTimeout(800)
    check('C1 with no attachment URL the row shows a Download BUTTON (CORS fetch path) next to Open video', (await dlg.getByRole('button', { name: 'Download', exact: true }).count()) === 2 && (await dlg.getByRole('link', { name: 'Download', exact: true }).count()) === 0, await rowLines())
    const before = downloads.length
    const probeHref = await dlg.getByRole('link', { name: 'Open video' }).first().getAttribute('href')
    const corsProbe = await pm.evaluate(async (u) => { try { const r = await window.fetch(u, { mode: 'cors' }); return { status: r.status, acao: r.headers.get('access-control-allow-origin'), bytes: (await r.blob()).size } } catch (e) { return { error: String(e) } } }, probeHref)
    note(`C-direct-cors-probe-from-postmill-origin (${relaxCsp ? 'CSP relaxed by the rig' : 'real Postmill CSP'})`, corsProbe)
    await dlg.getByRole('button', { name: 'Download', exact: true }).first().click()
    for (let i = 0; i < 40 && downloads.length === before; i++) await pm.waitForTimeout(250)
    const d = downloads[before]
    if (relaxCsp) {
      await shot('07-C-Download-button-cors-sink-csp-relaxed')
      check('C2 [CSP relaxed by the rig, sink sends CORS] clicking Download saves a file fetched cross-origin', !!d, { dialogSays: (await text()).slice(-400) })
      if (d) {
        const file = join(out, 'downloads', `C-${d.suggestedFilename()}`)
        await d.saveAs(file)
        const sinkName = probeHref.split('/').pop()
        const p = probe(file)
        note('C-downloaded-file', { suggestedFilename: d.suggestedFilename(), sha256: sha(readFileSync(file)), sinkSha256: sha(readFileSync(join(out, 'sink', sinkName))), ...p })
        check('C3 downloaded bytes == stored bytes; named after the row; ffprobe H.264 + AAC, decode clean', sha(readFileSync(file)) === sha(readFileSync(join(out, 'sink', sinkName))) && d.suggestedFilename() === 'Bright-Smile-Dental-16x9.mp4' && /h264/.test(p.video) && /aac/.test(p.audio) && p.decode === 'ok', { name: d.suggestedFilename(), ...p })
      }
    } else {
      await pm.waitForTimeout(500)
      const t = await text()
      await shot('07-C-cors-sink-but-real-CSP-blocks')
      check('C2 [real Postmill CSP, sink sends CORS] the fetch is blocked by Postmill CSP connect-src: dialog says so, no download, Open video remains', /blocked this download/.test(t) && !d && (await dlg.getByRole('link', { name: 'Open video' }).count()) === 2, { dialogSays: t.slice(-300), corsProbe })
      note('C-csp-console', consoleErrors.filter((e) => /Content Security Policy|connect-src/i.test(e)).slice(-1))
    }
  }

  // ===== D: neither CORS nor an attachment URL =====
  if (only.has('D')) {
    await host.evaluate(() => window.__gaps.setSinkMode('plain'))
    await startAnother(csv2, 'D')
    await waitText(/2 rendered · 0 failed · 0 waiting/, 180000)
    await pm.waitForTimeout(800)
    const before = downloads.length
    await dlg.getByRole('button', { name: 'Download', exact: true }).first().click()
    await pm.waitForTimeout(2500)
    const t = await text()
    await shot('08-D-Download-blocked-Open-video-remains')
    check('D1 the dialog says plainly that the storage server does not allow downloading, and starts no download', /blocked this download/.test(t) && downloads.length === before, { downloads: downloads.length - before })
    const open = dlg.getByRole('link', { name: 'Open video', exact: true }).first()
    const href = await open.getAttribute('href')
    const tab = await ctx.newPage()
    await tab.goto(href)
    await tab.waitForFunction(() => { const v = document.querySelector('video'); return !!v && v.readyState >= 3 }, null, { timeout: 30000 }).catch(() => {})
    const played = await tab.evaluate(() => { const v = document.querySelector('video'); return v ? { readyState: v.readyState, w: v.videoWidth, h: v.videoHeight, duration: v.duration } : null })
    await tab.close()
    check('D2 Open video still opens the file and the browser plays it', played && played.readyState >= 3 && played.w === 1920, played)
  }

  // ===== E: host reloaded mid-batch, NOT resumed =====
  if (only.has('E')) {
    await host.evaluate(() => window.__gaps.setSinkMode('supa'))
    await startAnother(csv6, 'E')
    for (let i = 0; i < 480 && (await renderedCount()) < 2; i++) await pm.waitForTimeout(250)
    await pm.waitForTimeout(1200)
    await shot('09-E-before-host-reload')
    const t0 = Date.now()
    await openHost(false) // the host window is reloaded (resume disabled on this page: the engine does not pick the batch up)
    const seen = []
    let reconnectShot = false, lost = null
    for (let i = 0; i < 300; i++) {
      const t = await text()
      const phase = /This batch stopped/.test(t) ? 'lost' : /Reconnecting to SmartVideo/.test(t) ? 'reconnecting' : /Rendering videos one at a time/.test(t) ? 'running' : /Videos rendered/.test(t) ? 'finished' : 'other'
      if (seen.at(-1)?.phase !== phase) seen.push({ phase, atSec: Math.round((Date.now() - t0) / 100) / 10 })
      if (phase === 'reconnecting' && !reconnectShot) { reconnectShot = true; await shot('10-E-reconnecting') }
      if (phase === 'lost') { lost = t; break }
      await pm.waitForTimeout(250)
    }
    note('E-phases-seen', seen)
    check('E1 after a host reload the dialog leaves "running" (Reconnecting, then a stopped state) instead of hanging on a frozen row', !!lost && seen.some((s) => s.phase === 'reconnecting'), seen)
    if (lost) {
      await scrollList('end'); await shot('11-E-lost-window-restarted')
      const rows = await rowLines()
      check('E2 it says "The SmartVideo window restarted; this batch is no longer running there."', /The SmartVideo window restarted; this batch is no longer running there\./.test(lost), lost.slice(-500))
      check('E3 no Cancel button, no "No such batch." anywhere, finished rows keep their links, the frozen row says Interrupted', !(await dlg.getByRole('button', { name: 'Cancel', exact: true }).count()) && !/No such batch/.test(lost) && rows.some((r) => /Open video/.test(r)) && rows.some((r) => /Interrupted/.test(r)), rows)
      await dlg.getByRole('button', { name: 'Start a new batch' }).click()
      await dlg.getByLabel('Master video').waitFor({ timeout: 20000 })
      await pm.waitForTimeout(800)
      check('E4 "Start a new batch" returns to a usable dialog (Create button enabled)', await dlg.getByRole('button', { name: /^Create \d+ videos$/ }).isEnabled(), await text())
      await shot('12-E-new-batch-ready')
      await dlg.getByRole('button', { name: /^Create \d+ videos$/ }).click()
      await waitText(/6 rendered · 0 failed · 0 waiting/, 360000)
      check('E5 the new batch renders to completion', true)
    }
  }

  // ===== F: host reloaded mid-batch, WITH resume: reattach =====
  if (only.has('F')) {
    if (!only.has('E')) { /* nothing */ }
    if (await dlg.getByRole('button', { name: /^Start (another|a new) batch$/ }).count()) await startAnother(csv6, 'F')
    for (let i = 0; i < 480 && (await renderedCount()) < 2; i++) await pm.waitForTimeout(250)
    await pm.waitForTimeout(1200)
    const t0 = Date.now()
    const metricsBefore = (await host.evaluate(() => window.__gaps.metrics())).filter((m) => m.ok).length
    await openHost(true) // reload WITH resumeUnfinished
    await host.waitForFunction(() => window.__resumeReport !== undefined, null, { timeout: 60000 })
    const resume = await host.evaluate(() => window.__resumeReport)
    note('F-resume-report', { resumed: resume.resumed ? { batchId: resume.resumed.batchId, doneItems: resume.resumed.doneItems, pendingItems: resume.resumed.pendingItems } : resume })
    const seen = []
    let shotDone = false
    for (let i = 0; i < 1200; i++) {
      const t = await text()
      const phase = /This batch stopped/.test(t) ? 'lost' : /Reconnecting to SmartVideo/.test(t) ? 'reconnecting' : /Rendering videos one at a time/.test(t) ? 'running' : /Videos rendered/.test(t) ? 'finished' : 'other'
      if (seen.at(-1)?.phase !== phase) seen.push({ phase, atSec: Math.round((Date.now() - t0) / 100) / 10 })
      if (phase === 'reconnecting' && !shotDone) { shotDone = true; await shot('13-F-reconnecting-then-resumed') }
      if (phase === 'finished') break
      await pm.waitForTimeout(250)
    }
    note('F-phases-seen', seen)
    const finalText = await text()
    check('F1 the host resumed the same batch; the dialog reattached and finished: 6 rendered, never "This batch stopped"', !!resume.resumed && seen.at(-1)?.phase === 'finished' && !seen.some((s) => s.phase === 'lost') && /6 rendered · 0 failed · 0 waiting/.test(finalText), { seen, resume: !!resume.resumed })
    await scrollList('end'); await shot('14-F-resumed-and-finished')
    const batch = (await host.evaluate(async () => { await window.__gaps.flush(); return window.__gaps.batches() })).at(-1)
    note('F-store', batch.items.map((i) => `${i.row}:${i.status}:a${i.attempts}:i${i.interruptions}`))
    const rendersNow = (await host.evaluate(() => window.__gaps.metrics())).filter((m) => m.ok).length
    note('F-renders-after-reload-page', { successfulOnThisPage: rendersNow, metricsBeforeReloadOnPriorPage: metricsBefore })
    check('F2 finished rows were not rendered again after the reload (only the rest rendered on the new page)', rendersNow <= 6 - 2 + 1 && batch.counts.done === 6, { rendersNow, counts: batch.counts })
  }

  const paidNetwork = allRequests.filter((u) => PAID.test(u))
  note('paid-requests', { pageFetchBoundary: await host.evaluate(() => window.__gaps.paidCalls()), networkLevel: paidNetwork.length, totalRequests: allRequests.length })
  report.postmillPngEndpointCalls = pmRequests.filter((x) => /media\/designs\/bulk-(create|generate)/.test(x)).length
  report.hosts = [...new Set(allRequests.map((u) => { try { return new URL(u).host } catch { return u.slice(0, 30) } }))].sort()
  report.traffic = await host.evaluate(() => window.__gaps.traffic())
  report.consoleErrors = consoleErrors.slice(0, 60)
} catch (e) {
  report.errors.push(String(e && e.stack || e).slice(0, 1800)); log('FAILED', e); report.consoleErrors = consoleErrors.slice(0, 60); log(JSON.stringify(consoleErrors.slice(0, 12)))
  try { await pm?.screenshot({ path: `${shots}/zz-failure.png` }) } catch {}
} finally {
  report.finishedAt = new Date().toISOString()
  report.summary = { passed: report.checks.filter((c) => c.pass).length, failed: report.checks.filter((c) => !c.pass).length }
  writeFileSync(join(out, 'driver-report.json'), JSON.stringify(report, null, 2))
  await stop()
}
process.exit(report.errors.length || report.summary.failed ? 1 : 0)
