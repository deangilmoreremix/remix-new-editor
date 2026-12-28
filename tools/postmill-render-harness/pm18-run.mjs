#!/usr/bin/env node
/**
 * PM-18 (remix-new-editor) real-browser run: 100 businesses through the ORIGINAL upstream Postmill Bulk Create dialog
 * (patched with the carried patches, built in a scratch copy) -> host page of THIS repo (pm18-host.html: real durable host engine,
 * real in-browser renderer, real IndexedDB batch store, local upload sink) -> 100 projects and 100 MP4s -> ZIP export.
 *
 * Scenarios, all on the ONE 100-row batch (state machine below):
 *   a  Cancel at ~20 rendered, then the dialog's "Retry all failed or cancelled" continues it (finished rows must not be rendered again)
 *   b  Host page reload at ~45 rendered with resume (dialog reattaches, finished rows are not rendered again)
 *   c  one injected failure (label INJECTED FAULT) on row <inject-row>, retried selectively from the dialog
 *   d  Download of one finished row from the dialog
 * Sampling every ~60 s: Chromium process-tree RSS/PSS, JS heap of the host page and of the dialog page, IndexedDB usage/quota.
 *
 * usage: PLAYWRIGHT_PATH=<playwright module> node pm18-run.mjs --out /tmp/pm18-remix/out --evidence docs/postmill/evidence/pm18-remix
 *        [--vite 5900] [--pm 4700] [--env /tmp/pm18-remix/postmill/.env] [--assets /tmp/pm18-remix/assets] [--user <uuid>]
 *        [--cancel-at 20] [--reload-at 45] [--inject-row 70] [--cap-mb 100] [--export-only <batchId>]
 * Everything under --out (MP4s, ZIPs, profile) stays out of git. Screenshots + JSON go to --evidence.
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const out = arg('out', '/tmp/pm18-remix/out'), evidence = arg('evidence', '/tmp/pm18-remix/evidence')
const vitePort = Number(arg('vite', '5900')), pmPort = Number(arg('pm', '4700'))
const envFile = arg('env', '/tmp/pm18-remix/postmill/.env'), assets = arg('assets', '/tmp/pm18-remix/assets')
const userId = arg('user', '11111111-2222-4333-8444-555555555555')
const cancelAt = Number(arg('cancel-at', '20')), reloadAt = Number(arg('reload-at', '45')), injectRow = Number(arg('inject-row', '70'))
const capMb = Number(arg('cap-mb', '100')), nRows = Number(arg('rows', '100'))
const exportOnly = arg('export-only', '')
const sampleEveryMs = Number(arg('sample-ms', '60000'))
const here = import.meta.dirname, repo = join(here, '..', '..')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const PM = `http://localhost:${pmPort}`, HOST_ORIGIN = `https://localhost:${vitePort}`
const shots = join(evidence, 'screenshots')
const report = { startedAt: new Date().toISOString(), params: { cancelAt, reloadAt, injectRow, capMb, exportOnly: exportOnly || null }, steps: {}, scenarios: {}, timeline: [], samples: [], errors: [] }
const note = (k, v) => { report.steps[k] = v; log(k, typeof v === 'string' ? v : JSON.stringify(v).slice(0, 500)) }
const save = () => writeFileSync(join(out, exportOnly ? 'driver-report-export.json' : 'driver-report.json'), JSON.stringify(report, null, 2))

if (!exportOnly) rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'mp4'), { recursive: true }); mkdirSync(join(out, 'zip'), { recursive: true }); mkdirSync(join(out, 'downloads'), { recursive: true }); mkdirSync(shots, { recursive: true }); mkdirSync(evidence, { recursive: true })

// ---- the CSV the dialog gets: the real 100-row businesses.csv from gen-assets.py with __BASE__ pointed at the host origin ----
const csvPath = join(out, 'businesses-pm18.csv')
if (!exportOnly) writeFileSync(csvPath, readFileSync(join(assets, 'businesses.csv'), 'utf8').trimEnd().split('\n').slice(0, 1 + nRows).join('\n').replaceAll('__BASE__', `${HOST_ORIGIN}/pm18-assets`) + '\n')
const csvText = readFileSync(existsSync(csvPath) ? csvPath : join(assets, 'businesses.csv'), 'utf8')
const csvLines = csvText.trimEnd().split('\n')
const parseName = (line) => /^("([^"]*)"|[^,]*)/.exec(line)[2] ?? /^[^,]*/.exec(line)[0]
const injectLabel = parseName(csvLines[injectRow]) // csvLines[0] is the header
note('csv', { path: csvPath, sha256: sha(Buffer.from(csvText)), sourceSha256: sha(readFileSync(join(assets, 'businesses.csv'))), rows: csvLines.length - 1, injectRow, injectLabel })

// ---- dev server (this repo's Vite, HTTPS, QA endpoints) ----
const vite = spawn('npx', ['vite', '--config', 'tools/postmill-render-harness/vite.pm18.config.mjs'], {
  cwd: repo, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, BROWSER: 'none', PM18_PORT: String(vitePort), PM18_ASSETS: assets, PM18_OUT: out, PM18_POSTMILL_ORIGIN: PM, PM18_TLS_KEY: '/tmp/pm18-remix/tls-key.pem', PM18_TLS_CERT: '/tmp/pm18-remix/tls-cert.pem' },
})
let viteLog = ''; vite.stdout.on('data', (d) => { viteLog += d }); vite.stderr.on('data', (d) => { viteLog += d })
let ctx = null
const stop = async () => { try { await ctx?.close() } catch {} try { process.kill(-vite.pid, 'SIGTERM') } catch {} }
process.on('exit', () => { try { process.kill(-vite.pid, 'SIGTERM') } catch {} })
for (let i = 0; i < 240 && !/Local:/.test(viteLog); i++) await sleep(500)
if (!/Local:/.test(viteLog)) { console.error('vite did not start:\n' + viteLog.slice(-2500)); await stop(); process.exit(2) }

// ---- throwaway session fixture for the LOCAL Postmill (dev only; the secret is read from the scratch .env and never printed) ----
const secret = /JWT_SECRET="?([^"\n]+)"?/.exec(readFileSync(envFile, 'utf8'))[1]
const jsonwebtoken = require(join(envFile.replace(/\/\.env$/, ''), 'node_modules/jsonwebtoken'))
const authJwt = jsonwebtoken.sign({ id: userId }, secret, { expiresIn: '1d', algorithm: 'HS256' })

const profile = join(out, 'profile') // persistent, disk-backed (an incognito-like context cannot read IndexedDB blobs after a reload)
ctx = await chromium.launchPersistentContext(profile, {
  headless: true, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 }, acceptDownloads: true,
  args: ['--no-sandbox', '--no-proxy-server', '--enable-precise-memory-info'],
})
await ctx.addCookies([{ name: 'auth', value: authJwt, url: PM }])
const allRequests = []
ctx.on('request', (r) => allRequests.push(r.url()))
const PAID = /muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi/i
const consoleErrors = []
const downloads = []
ctx.on('page', (p) => p.on('download', (d) => downloads.push(d)))

const hostUrl = `${HOST_ORIGIN}/tools/postmill-render-harness/pm18-host.html?resume=1&failOnce=${encodeURIComponent(injectLabel)}`
const host = ctx.pages()[0] ?? await ctx.newPage()
host.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('host: ' + m.text().slice(0, 300)) })
host.on('pageerror', (e) => consoleErrors.push('host pageerror: ' + String(e).slice(0, 300)))
const openHost = async () => { await host.goto(hostUrl); await host.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 }) }
const withTimeout = (p, ms, dflt = null) => Promise.race([p, new Promise((r) => setTimeout(() => r(dflt), ms))])

// ---- process memory: RSS and PSS of the browser's process tree (ps + /proc) ----
function procTree() {
  const rows = spawnSync('ps', ['-eo', 'pid=,ppid=,rss=,args='], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
    .map((l) => { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l); return m && { pid: +m[1], ppid: +m[2], rss: +m[3], args: m[4] } }).filter(Boolean)
  const roots = rows.filter((r) => r.args.includes(`--user-data-dir=${profile}`) && !/--type=/.test(r.args))
  const seen = new Set(roots.map((r) => r.pid)); let grew = true
  while (grew) { grew = false; for (const r of rows) if (!seen.has(r.pid) && seen.has(r.ppid)) { seen.add(r.pid); grew = true } }
  const mine = rows.filter((r) => seen.has(r.pid))
  const pss = (pid) => { try { return Number(/Pss:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]) } catch { return 0 } }
  const detail = mine.map((r) => ({ pid: r.pid, type: /--type=([\w-]+)/.exec(r.args)?.[1] ?? 'browser', rssMB: Math.round(r.rss / 1024), pssMB: Math.round(pss(r.pid) / 1024) }))
  return { procs: detail.length, rssMB: detail.reduce((n, d) => n + d.rssMB, 0), pssMB: detail.reduce((n, d) => n + d.pssMB, 0), top: detail.sort((a, b) => b.rssMB - a.rssMB).slice(0, 4) }
}

const uploads = new Map()
let pm = null, dlg = null
const text = async () => (await dlg.innerText())
const COUNTS_RE = /(\d+) rendered · (\d+) failed · (\d+) waiting/
const counts = (t) => { const m = COUNTS_RE.exec(t); return m ? { rendered: +m[1], failed: +m[2], waiting: +m[3] } : null }
const rowLines = async () => dlg.locator('div[class*="max-h-[260px]"] > div').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
const shot = async (name) => { await pm.waitForTimeout(400); await pm.screenshot({ path: `${shots}/${name}.png` }) }
const scrollList = async (to) => dlg.locator('div[class*="max-h-[260px]"]').first().evaluate((el, t) => { el.scrollTop = t === 'end' ? el.scrollHeight : t === 'mid' ? el.scrollHeight / 2 : 0 }, to)
const hostMetrics = () => host.evaluate(() => window.__pm18.metrics())
const okCounts = (metrics) => { const c = {}; for (const m of metrics) if (m.ok && !m.injected) c[m.label] = (c[m.label] ?? 0) + 1; return c }

async function sample(tag) {
  const t = Math.round((Date.now() - tStart) / 1000)
  const proc = procTree()
  const hostMem = await withTimeout(host.evaluate(() => window.__pm18.memory()), 8000)
  const pmMem = await withTimeout(pm.evaluate(() => { const m = performance.memory; return m ? { used: m.usedJSHeapSize, total: m.totalJSHeapSize } : null }), 8000)
  const storage = await withTimeout(host.evaluate(() => window.__pm18.storage()), 8000)
  const c = counts(await text().catch(() => '')) ?? {}
  const s = { t, tag, ...c, rssMB: proc.rssMB, pssMB: proc.pssMB, procs: proc.procs, top: proc.top, hostHeapMB: hostMem ? Math.round(hostMem.used / 1048576) : null, hostHeapTotalMB: hostMem ? Math.round(hostMem.total / 1048576) : null, dialogHeapMB: pmMem ? Math.round(pmMem.used / 1048576) : null, idbMB: storage?.indexedDB != null ? Math.round(storage.indexedDB / 1048576) : null, usageMB: storage?.usage != null ? Math.round(storage.usage / 1048576) : null, quotaMB: storage?.quota != null ? Math.round(storage.quota / 1048576) : null }
  report.samples.push(s); log('sample', JSON.stringify({ ...s, top: undefined })); save()
}

let tStart = Date.now()
try {
  if (!exportOnly) {
    await openHost()
    note('host-capabilities', await host.evaluate(() => window.__pm18.capabilities()))

    // ---- open Postmill from the host (window.open: Postmill's window.opener is the host), vehicle design, File > Bulk Create ----
    const popupP = ctx.waitForEvent('page')
    note('window-open', await host.evaluate((u) => window.__pm18.openPostmill(u), `${PM}/media/designer`))
    pm = await popupP
    pm.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('postmill: ' + m.text().slice(0, 200)) })
    pm.on('dialog', (d) => { report.errors.push(`UNEXPECTED browser alert/confirm: ${d.message()}`); d.dismiss() })
    const pmRequests = []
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

    note('output-radios-before', await dlg.locator('input[name=bulk-output]').evaluateAll((els) => els.map((e) => ({ v: e.value, checked: e.checked }))))
    await dlg.locator('input[name=bulk-output][value=video]').check()
    await pm.waitForTimeout(2500)

    // ---- the dialog's row cap: a 201-row CSV is refused, then the real 100-row CSV is accepted ----
    const over = join(out, 'businesses-201-rows.csv')
    writeFileSync(over, [csvLines[0], ...Array.from({ length: 201 }, (_, i) => csvLines[1 + (i % (csvLines.length - 1))])].join('\n') + '\n')
    await dlg.locator('input[type=file]').setInputFiles(over)
    await pm.waitForTimeout(1500)
    const overText = await text()
    note('cap-check-201-rows', { sawLimitMessage: /limited to 200 data rows/.test(overText), line: overText.split('\n').filter((l) => /200|limit|rows/i.test(l)).slice(0, 4), createButtons: await dlg.getByRole('button', { name: /^Create \d+ videos$/ }).count() })
    await shot('00-cap-201-rows-refused')
    await dlg.locator('input[type=file]').setInputFiles(csvPath)
    await pm.waitForTimeout(2000)
    await shot('01-dialog-100-rows-options-before-start')
    note('rows-loaded-text', (await text()).split('\n').filter((l) => /rows? loaded|data rows|limited to/i.test(l)))
    note('options-text', (await dlg.getByLabel('Personalized video options').innerText()).slice(0, 700))
    note('mode-radios', await dlg.locator('input[name=bulk-video-mode]').evaluateAll((els) => els.map((e) => ({ v: e.value, disabled: e.disabled, checked: e.checked }))))
    note('aspect-boxes', await dlg.locator('input[type=checkbox]').evaluateAll((els) => els.map((e) => ({ label: e.parentElement.innerText.trim(), checked: e.checked }))))
    note('master-options', await dlg.getByLabel('Master video').locator('option').allInnerTexts())
    note('auto-mapping', await dlg.locator('select[aria-label^="Column for"]').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.value])))
    const startBtn = dlg.getByRole('button', { name: /^Create \d+ videos$/ })
    note('start-button', await startBtn.innerText())

    // ---- START, then the state machine ----
    tStart = Date.now()
    await startBtn.click()
    let state = 'run1', lastRendered = -1, lastSample = Date.now(), lastProgressAt = Date.now(), lastSig = ''
    const S = report.scenarios
    const hostHandle = async () => ({ metrics: await hostMetrics(), batches: await host.evaluate(async () => { await window.__pm18.flush(); return window.__pm18.batches() }) })
    for (let guard = 0; guard < 200000; guard++) {
      await pm.waitForTimeout(600)
      const t = await text().catch(() => '')
      const c = counts(t)
      const sig = c ? `${c.rendered}/${c.failed}/${c.waiting}` : t.slice(0, 40)
      if (sig !== lastSig) { lastSig = sig; lastProgressAt = Date.now(); report.timeline.push({ t: Math.round((Date.now() - tStart) / 1000), state, ...(c ?? {}), head: t.split('\n').filter((l) => /rendered|Rendering|cancelled|Reconnecting|stopped|Interrupted|Videos/i.test(l)).slice(0, 3) }) }
      if (c && c.rendered !== lastRendered) { lastRendered = c.rendered }
      if (Date.now() - lastSample >= sampleEveryMs) { lastSample = Date.now(); await sample(state).catch((e) => log('sample failed', String(e).slice(0, 120))) }
      if (Date.now() - lastProgressAt > 15 * 60 * 1000) throw new Error(`no progress for 15 min in state ${state}; dialog says: ${t.slice(-500)}`)
      if (Date.now() - tStart > 150 * 60 * 1000) throw new Error('150 min budget exceeded')

      if (state === 'run1' && c && c.rendered >= cancelAt) {
        await shot('02-dialog-mid-batch-before-cancel')
        const tc = Date.now()
        S.a = { renderedWhenCancelClicked: c.rendered, midLines: (await rowLines()).filter((l) => /%/.test(l)).slice(0, 2) }
        await dlg.getByRole('button', { name: 'Cancel', exact: true }).click()
        for (let i = 0; i < 120; i++) { if (/Rendering cancelled/.test(await text())) break; await pm.waitForTimeout(500) }
        await pm.waitForTimeout(1000)
        const tt = await text(), cc = counts(tt)
        const h = await hostHandle()
        S.a.secondsToCancelled = (Date.now() - tc) / 1000
        S.a.afterCancel = { dialog: cc, title: tt.split('\n').filter((l) => /cancel/i.test(l)).slice(0, 3), store: h.batches.at(-1).counts, okRenderedLabels: Object.keys(okCounts(h.metrics)).length, retryAllButton: (await dlg.getByRole('button', { name: /^Retry all failed or cancelled/ }).allInnerTexts()), perRowRetryButtons: await dlg.getByRole('button', { name: 'Retry', exact: true }).count() }
        S.a.okMetricsAtCancel = okCounts(h.metrics); S.a.attemptsAtCancel = Object.fromEntries(h.batches.at(-1).items.filter((i) => i.status === 'done').map((i) => [i.label, i.attempts]))
        await scrollList('end'); await shot('03-dialog-cancelled-with-retry-all')
        state = 'cancelled'
        continue
      }
      if (state === 'cancelled') {
        const btn = dlg.getByRole('button', { name: /^Retry all failed or cancelled/ })
        S.a.retryAllClickedAt = Math.round((Date.now() - tStart) / 1000)
        await btn.click()
        S.a.afterRetryClick = counts(await text())
        state = 'run2'
        continue
      }
      if (state === 'run2' && c && c.rendered >= reloadAt) {
        await scrollList('start'); await shot('04-dialog-before-host-reload')
        const h = await hostHandle()
        const doneBefore = h.batches.at(-1).items.filter((i) => i.status === 'done').map((i) => i.label)
        S.b = { renderedWhenReloaded: c.rendered, storeBefore: h.batches.at(-1).counts, doneLabelsBefore: doneBefore, okMetricsBefore: okCounts(h.metrics), runningLines: (await rowLines()).filter((l) => /%|Rendering/.test(l)).slice(0, 2) }
        const tr = Date.now()
        await host.reload()
        await host.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 })
        await host.waitForFunction(() => window.__resumeReport !== undefined, null, { timeout: 60000 })
        S.b.resumeReport = await host.evaluate(() => window.__resumeReport)
        S.b.hostReadySeconds = (Date.now() - tr) / 1000
        const seen = new Set()
        for (let i = 0; i < 40; i++) { const tt = await text(); for (const k of ['Reconnecting', 'no longer running', 'stopped', 'Interrupted']) if (tt.includes(k)) seen.add(k); if (i === 3) await shot('05-dialog-after-host-reload'); await pm.waitForTimeout(500); if (counts(tt) && counts(tt).rendered > c.rendered) break }
        S.b.dialogMessagesSeenWithin20s = [...seen]
        S.b.dialogAfter = counts(await text())
        state = 'run3'
        continue
      }
      if ((state === 'run3' || state === 'run2') && /Videos rendered/.test(t) && c && c.waiting === 0) {
        // first pass over: expect 99 rendered + 1 failed (the injected row)
        await pm.waitForTimeout(800)
        const tt = await text(), cc = counts(tt)
        const lines = await rowLines()
        const failedLine = lines.find((l) => /INJECTED|failed|Failed/i.test(l)) ?? null
        S.c = { firstPassDialog: cc, failedRowLine: failedLine, retryButtons: await dlg.getByRole('button', { name: 'Retry', exact: true }).count(), firstPassSeconds: Math.round((Date.now() - tStart) / 1000) }
        await scrollList('end'); await shot('06-dialog-first-pass-99-rendered-1-failed')
        const h = await hostHandle()
        S.c.okMetricsBeforeRetry = Object.keys(okCounts(h.metrics)).length
        S.c.okRenderCountBefore = h.metrics.filter((m) => m.ok && !m.injected).length
        S.c.injectedMetrics = h.metrics.filter((m) => m.injected)
        const trafficBefore = (await host.evaluate(() => window.__pm18.traffic())).length
        await dlg.getByRole('button', { name: 'Retry', exact: true }).first().click()
        for (let i = 0; i < 400; i++) { if (new RegExp(`${csvLines.length - 1} rendered · 0 failed · 0 waiting`).test(await text())) break; await pm.waitForTimeout(500) }
        await pm.waitForTimeout(1500)
        S.c.afterRetryDialog = counts(await text())
        const h2 = await hostHandle()
        S.c.okRenderCountAfter = h2.metrics.filter((m) => m.ok && !m.injected).length
        S.c.retryMessages = (await host.evaluate(() => window.__pm18.traffic())).slice(trafficBefore).map((x) => `${x.dir}:${x.type}${x.state ? ':' + x.state : ''}${x.status ? ':' + x.status : ''}${x.row !== undefined ? '#' + x.row : ''}`).slice(0, 12)
        state = 'done'
        break
      }
    }
    const wallS = Math.round((Date.now() - tStart) / 1000)
    note('batch-wall-seconds', wallS)
    await sample('final')
    await scrollList('start'); await shot('07-dialog-final-100-of-100-rows-1')
    await scrollList('mid'); await shot('07-dialog-final-100-of-100-middle')
    await scrollList('end'); await shot('07-dialog-final-100-of-100-last-rows')
    note('final-dialog', (await text()).split('\n').filter((l) => /rendered ·|Videos rendered|Start another/.test(l)).slice(0, 8))

    // ---- every link in the dialog: Open video + Download ----
    const open = await dlg.locator('a:has-text("Open video")').evaluateAll((els) => els.map((e) => e.href))
    const dl = await dlg.getByRole('link', { name: 'Download', exact: true }).evaluateAll((els) => els.map((e) => ({ href: e.href, target: e.target })))
    note('links', { open: open.length, download: dl.length, firstDownload: dl[0] })
    report.links = { open, download: dl.map((d) => d.href) }
    const files = []
    for (const href of open) {
      const resp = await ctx.request.get(href); const buf = await resp.body(); const name = href.split('/').pop()
      writeFileSync(join(out, 'mp4', name), buf)
      files.push({ name, url: href, status: resp.status(), contentType: resp.headers()['content-type'], bytes: buf.length, sha256: sha(buf) })
    }
    note('downloaded-from-open-links', { n: files.length, ok200: files.filter((f) => f.status === 200).length, distinct: new Set(files.map((f) => f.sha256)).size })
    report.openLinkFiles = files

    // ---- scenario d: click Download on one finished row in the dialog ----
    await scrollList('mid')
    const dRow = dlg.locator('div[class*="max-h-[260px]"] > div').nth(Math.min(49, csvLines.length - 2))
    const dRowText = (await dRow.innerText()).replace(/\s+/g, ' ')
    const before = downloads.length
    await dRow.getByRole('link', { name: 'Download', exact: true }).click()
    for (let i = 0; i < 80 && downloads.length === before; i++) await pm.waitForTimeout(250)
    const d = downloads[before]
    S.d = { rowText: dRowText.slice(0, 120), started: !!d }
    if (d) {
      const file = join(out, 'downloads', d.suggestedFilename()); await d.saveAs(file)
      const bytes = readFileSync(file)
      S.d.suggestedFilename = d.suggestedFilename(); S.d.bytes = bytes.length; S.d.sha256 = sha(bytes)
      S.d.matchesOpenLinkFile = files.some((f) => f.sha256 === S.d.sha256)
      S.d.downloadUrl = d.url().replace(/\?.*/, '?download=…')
    }
    await shot('08-dialog-download-clicked')

    // ---- IndexedDB store: what the host persisted ----
    const batches = await host.evaluate(async () => { await window.__pm18.flush(); return window.__pm18.batches() })
    const batch = batches[batches.length - 1]
    note('store-batch', { batchId: batch.batchId, counts: batch.counts })
    const storeVerify = await host.evaluate((id) => window.__pm18.verifyStore(id), batch.batchId)
    note('store-readback', { rows: storeVerify.length, allOk: storeVerify.every((x) => x.ok) })
    report.batch = { batchId: batch.batchId, items: batch.items, storeVerify }
    report.finalMetrics = await hostMetrics()
    report.persistenceErrors = await host.evaluate(() => window.__pm18.flush())
    report.storeErrors = await host.evaluate(() => window.__pm18.storeErrors())
    report.pmNonStatic = [...new Set(pmRequests)].slice(0, 60)
    report.bulkCreatePngEndpointCalls = pmRequests.filter((x) => /media\/designs\/bulk-(create|generate)/.test(x)).length
    report.traffic = await host.evaluate(() => window.__pm18.traffic())
  } else {
    await openHost()
  }

  // =================== editable check, one edited re-render, ZIP export (also --export-only) ===================
  const batchId = exportOnly || report.batch.batchId
  note('editable-check', await host.evaluate((id) => window.__pm18.editable(id), batchId))
  report.projectSummaries = await host.evaluate((id) => window.__pm18.projectSummaries(id), batchId)
  const editRow = Math.min(42, csvLines.length - 1)
  const edit = await host.evaluate(([id, r]) => window.__pm18.reRender(id, r, { headline: 'EDITED headline: spring special', offer: 'EDITED offer: 30% off this week', cta: 'EDITED call to action' }), [batchId, editRow - 1])
  note('re-render-edited-row', { row: editRow, ...edit })
  report.edited = { row: editRow, ...edit }

  const paidNetwork = allRequests.filter((u) => PAID.test(u))
  const exp = await host.evaluate(([id, o]) => window.__pm18.exportZip(id, o), [batchId, { capBytes: capMb * 1024 * 1024, paidGenerationRequests: paidNetwork.length }])
  await host.route('**/__upload/**', async (route) => { const req = route.request(); uploads.set(decodeURIComponent(new URL(req.url()).pathname.split('/__upload/')[1]), req.postDataBuffer()); await route.fulfill({ status: 200, body: 'ok' }) })
  const zips = []
  for (let i = 0; i < exp.archives.length; i++) {
    const a = exp.archives[i]; const key = `zip-${i}`
    const chunks = await host.evaluate(([n, u]) => window.__pm18.uploadArchive(n, u), [i, `/__upload/${key}`])
    const buf = Buffer.concat(Array.from({ length: chunks }, (_, c) => uploads.get(`${key}.${c}`))); for (let c = 0; c < chunks; c++) uploads.delete(`${key}.${c}`)
    const path = join(out, 'zip', a.name); writeFileSync(path, buf)
    zips.push({ name: a.name, bytes: buf.length, sha256Browser: a.sha256, sha256File: sha(buf), files: a.files })
  }
  note('zip', zips.map((z) => [z.name, z.bytes, z.files]))
  report.zip = { archives: zips, manifest: exp.manifest, usage: exp.usage, errorReport: exp.errorReport, unreadable: exp.unreadable, oversize: exp.oversize }
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(exp.manifest, null, 2) + '\n')
  writeFileSync(join(out, 'usage-report.json'), JSON.stringify(exp.usage, null, 2) + '\n')
  writeFileSync(join(out, 'error-report.csv'), exp.errorReport)

  note('paid-requests', { pageFetchBoundary: await host.evaluate(() => window.__pm18.paidCalls()), networkLevel: paidNetwork.length, totalRequests: allRequests.length, paidUrls: paidNetwork.slice(0, 5) })
  report.hosts = [...new Set(allRequests.map((u) => { try { return new URL(u).host } catch { return u.slice(0, 30) } }))].sort()
  report.consoleErrors = consoleErrors.slice(0, 80)
  report.hostEvents = (await host.evaluate(() => window.__pm18.events())).slice(-40)
} catch (e) {
  report.errors.push(String(e && e.stack || e).slice(0, 1500)); log('FAILED', e)
  try { await (pm ?? host).screenshot({ path: `${shots}/zz-failure.png` }) } catch {}
} finally {
  report.finishedAt = new Date().toISOString()
  report.networkPaidCount = allRequests.filter((u) => PAID.test(u)).length
  report.networkRequestCount = allRequests.length
  save()
  try { cpSync(join(out, 'sink-log.json'), join(evidence, 'sink-log.json')) } catch {}
  await stop()
}
process.exit(report.errors.length ? 1 : 0)
