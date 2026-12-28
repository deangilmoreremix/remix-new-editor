#!/usr/bin/env node
/**
 * PM-17 (remix-new-editor) real-browser run. Drives the ORIGINAL upstream Postmill Bulk Create dialog (patched with
 * services/postmill/patches/0002-smartvideo-bulk-create-video-output.patch, built in a scratch copy) which talks over postMessage to
 * a host page of THIS repo (pm17-host.html: real host engine, real renderer, real IndexedDB batch store, local upload sink).
 *
 * Needs: Postmill backend + frontend already running (ports from the args), the assets dir from gen-assets.py, /tmp/pm17-remix/tls-*.pem.
 * usage: PLAYWRIGHT_PATH=<playwright module> node pm17-run.mjs --out /tmp/pm17-remix/out --evidence docs/postmill/evidence/pm17-remix
 *        [--vite 5700] [--pm 4300] [--env /tmp/pm17-remix/postmill/.env] [--assets /tmp/pm17-remix/assets] [--user <uuid>]
 * Everything it writes under --out stays out of git (MP4s). Screenshots + JSON go to --evidence.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const out = arg('out', '/tmp/pm17-remix/out'), evidence = arg('evidence', '/tmp/pm17-remix/evidence')
const vitePort = Number(arg('vite', '5700')), pmPort = Number(arg('pm', '4300'))
const envFile = arg('env', '/tmp/pm17-remix/postmill/.env'), assets = arg('assets', '/tmp/pm17-remix/assets')
const userId = arg('user', '11111111-2222-4333-8444-555555555555')
const failRow = arg('fail', 'Northwind Plumbing')
const reloadAfter = Number(arg('reload-after', '4')), cancelAfter = Number(arg('cancel-after', '2'))
const here = import.meta.dirname, repo = join(here, '..', '..')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const PM = `http://localhost:${pmPort}`, HOST_ORIGIN = `https://localhost:${vitePort}`
const shots = join(evidence, 'screenshots')
const report = { startedAt: new Date().toISOString(), steps: {}, errors: [] }
const note = (k, v) => { report.steps[k] = v; log(k, typeof v === 'string' ? v : JSON.stringify(v).slice(0, 400)) }

rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'mp4'), { recursive: true }); mkdirSync(shots, { recursive: true }); mkdirSync(evidence, { recursive: true })

// The CSV the dialog gets: the real 10-row businesses.csv from gen-assets.py with its __BASE__ placeholder pointed at the host origin.
const csvPath = join(out, 'businesses-pm17.csv')
writeFileSync(csvPath, readFileSync(join(assets, 'businesses.csv'), 'utf8').replaceAll('__BASE__', `${HOST_ORIGIN}/pm17-assets`))
note('csv', { path: csvPath, sha256: sha(readFileSync(csvPath)), sourceSha256: sha(readFileSync(join(assets, 'businesses.csv'))), rows: readFileSync(csvPath, 'utf8').trim().split('\n').length - 1 })

// ---- dev server (this repo's Vite, HTTPS, QA endpoints) ----
const vite = spawn('npx', ['vite', '--config', 'tools/postmill-render-harness/vite.pm17.config.mjs'], {
  cwd: repo, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, BROWSER: 'none', PM17_PORT: String(vitePort), PM17_ASSETS: assets, PM17_OUT: out, PM17_POSTMILL_ORIGIN: PM },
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
  headless: true, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 },
  args: ['--no-sandbox', '--no-proxy-server', '--enable-precise-memory-info'],
})
await ctx.addCookies([{ name: 'auth', value: authJwt, url: PM }])
const allRequests = []
ctx.on('request', (r) => allRequests.push(r.url()))
const PAID = /muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi/i
const consoleErrors = []

const hostUrl = `${HOST_ORIGIN}/tools/postmill-render-harness/pm17-host.html?resume=1&failOnce=${encodeURIComponent(failRow)}`
const host = ctx.pages()[0] ?? await ctx.newPage()
host.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('host: ' + m.text().slice(0, 300)) })
host.on('pageerror', (e) => consoleErrors.push('host pageerror: ' + String(e).slice(0, 300)))
const openHost = async () => { await host.goto(hostUrl); await host.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 }) }

try {
  await openHost()
  note('host-capabilities', await host.evaluate(() => window.__pm17.capabilities()))

  // ---- open Postmill from the host (window.open: Postmill's window.opener is the host) ----
  const popupP = ctx.waitForEvent('page')
  note('window-open', await host.evaluate((u) => window.__pm17.openPostmill(u), `${PM}/media/designer`))
  const pm = await popupP
  pm.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('postmill: ' + m.text().slice(0, 200)) })
  const pmRequests = []
  pm.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== PM || !/^\/(_next|static)/.test(u.pathname)) pmRequests.push(`${r.method()} ${u.origin === PM ? u.pathname : u.origin}`) })
  await pm.waitForLoadState('networkidle')
  await pm.setViewportSize({ width: 1440, height: 900 })
  // A design is only the vehicle for File > Bulk Create; the video path ignores its pixels.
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
  const dlg = pm.getByRole('dialog', { name: 'Bulk Create' })
  await pm.setViewportSize({ width: 1440, height: 1800 }) // tall enough that the whole dialog is in the screenshots

  // ---- the original dialog: Output selector, CSV upload, mapping, options ----
  note('output-radios-before', await dlg.locator('input[name=bulk-output]').evaluateAll((els) => els.map((e) => ({ v: e.value, checked: e.checked }))))
  await dlg.locator('input[name=bulk-output][value=video]').check()
  await pm.waitForTimeout(2500)
  await dlg.locator('input[type=file]').setInputFiles(csvPath)
  await pm.waitForTimeout(1200)
  await pm.screenshot({ path: `${shots}/01-dialog-options-before-start.png` })
  note('rows-loaded-text', (await dlg.innerText()).split('\n').filter((l) => /rows? loaded|data rows/i.test(l)))
  note('options-text', (await dlg.getByLabel('Personalized video options').innerText()).slice(0, 700))
  note('mode-radios', await dlg.locator('input[name=bulk-video-mode]').evaluateAll((els) => els.map((e) => ({ v: e.value, disabled: e.disabled, checked: e.checked }))))
  note('aspect-boxes', await dlg.locator('input[type=checkbox]').evaluateAll((els) => els.map((e) => ({ label: e.parentElement.innerText.trim(), checked: e.checked }))))
  note('master-options', await dlg.getByLabel('Master video').locator('option').allInnerTexts())
  note('auto-mapping', await dlg.locator('select[aria-label^="Column for"]').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.value])))

  // ---- Batch A: 10 rows, 16:9, Free. A page reload of the HOST in the middle; one row fails once (injected) and is retried from the dialog ----
  const startBtn = dlg.getByRole('button', { name: /^Create \d+ videos$/ })
  note('start-button', await startBtn.innerText())
  const tStart = Date.now()
  await startBtn.click()
  const renderedCount = async () => { const m = /(\d+) rendered/.exec(await dlg.innerText()); return m ? Number(m[1]) : 0 }
  for (let i = 0; i < 240 && (await renderedCount()) < 2; i++) await pm.waitForTimeout(500)
  await pm.screenshot({ path: `${shots}/02-dialog-mid-batch.png` })
  note('mid-dialog', (await dlg.innerText()).split('\n').filter((l) => /rendered|Rendering|%|·|Open video/.test(l)).slice(0, 14))
  for (let i = 0; i < 400 && (await renderedCount()) < reloadAfter; i++) await pm.waitForTimeout(250)
  const beforeReload = await dlg.innerText()
  note('before-reload', { rendered: await renderedCount(), lines: beforeReload.split('\n').filter((l) => /rendered ·/.test(l)) })
  await pm.screenshot({ path: `${shots}/03-dialog-before-host-reload.png` })
  const metricsBefore = await host.evaluate(() => window.__pm17.metrics())
  // The host page reloads while a row is rendering.
  await host.reload(); await host.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 })
  await host.waitForFunction(() => window.__resumeReport !== undefined, null, { timeout: 60000 })
  const resume = await host.evaluate(() => window.__resumeReport)
  note('resume-report', resume)
  await pm.screenshot({ path: `${shots}/04-dialog-after-host-reload.png` })
  // wait for the batch to finish (or fail on the injected row)
  let finishedText = ''
  for (let i = 0; i < 1200; i++) { finishedText = await dlg.innerText(); if (/Videos rendered/.test(finishedText)) break; await pm.waitForTimeout(500) }
  note('batchA-first-pass-seconds', Math.round((Date.now() - tStart) / 1000))
  await dlg.getByRole('button', { name: 'Retry' }).first().scrollIntoViewIfNeeded()
  await pm.screenshot({ path: `${shots}/05-dialog-first-pass-done-one-failed.png` })
  note('first-pass-dialog', finishedText.split('\n').filter((l) => /rendered ·|Retry|Row|·|fail|FAULT/i.test(l)).slice(0, 40))
  const retryBtns = dlg.getByRole('button', { name: 'Retry' })
  note('retry-buttons', await retryBtns.count())
  const rendersBeforeRetry = (await host.evaluate(() => window.__pm17.metrics())).filter((m) => m.ok).length
  const trafficBeforeRetry = (await host.evaluate(() => window.__pm17.traffic())).length
  await retryBtns.first().click()
  for (let i = 0; i < 400; i++) { if (/10 rendered · 0 failed/.test(await dlg.innerText())) break; await pm.waitForTimeout(500) }
  await pm.waitForTimeout(800)
  const list = dlg.locator('div[class*="max-h-[260px]"]').first()
  await list.evaluate((el) => { el.scrollTop = 0 })
  await pm.screenshot({ path: `${shots}/06-dialog-final-10-of-10-rows-1-7.png` })
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await pm.screenshot({ path: `${shots}/06-dialog-final-10-of-10-rows-4-10.png` })
  const finalText = await dlg.innerText()
  note('final-dialog', finalText.split('\n').filter((l) => /rendered ·|Retry|Row|·|Open video|Videos rendered/.test(l)).slice(0, 50))
  const rendersAfterRetry = (await host.evaluate(() => window.__pm17.metrics())).filter((m) => m.ok).length
  note('retry-rendered-count', { successfulRendersBefore: rendersBeforeRetry, after: rendersAfterRetry, retryMessages: (await host.evaluate(() => window.__pm17.traffic())).slice(trafficBeforeRetry).map((t) => `${t.dir}:${t.type}${t.state ? ':' + t.state : ''}${t.status ? ':' + t.status : ''}${t.row !== undefined ? '#' + t.row : ''}`) })

  // ---- links from the dialog ("Open video"), downloaded from the host origin exactly as a user's click would fetch them ----
  const links = await dlg.locator('a:has-text("Open video")').evaluateAll((els) => els.map((e) => ({ href: e.href, row: e.closest('div')?.innerText ?? '' })))
  note('open-links', links.map((l) => ({ href: l.href, row: l.row.replace(/\s+/g, ' ').slice(0, 80) })))
  const files = []
  for (const l of links) {
    const resp = await ctx.request.get(l.href)
    const buf = await resp.body()
    const name = l.href.split('/').pop()
    writeFileSync(join(out, 'mp4', name), buf)
    files.push({ name, url: l.href, status: resp.status(), contentType: resp.headers()['content-type'], bytes: buf.length, sha256: sha(buf), dialogRow: l.row.replace(/\s+/g, ' ').slice(0, 80) })
  }
  note('downloaded', files.length)
  // Open the first link in a tab: Chromium's own media player loads it (proves the served URL plays in a browser).
  const tab = await ctx.newPage()
  await tab.goto(links[0].href)
  await tab.waitForFunction(() => { const v = document.querySelector('video'); return !!v && v.readyState >= 3 }, null, { timeout: 30000 }).catch(() => {})
  const played = await tab.evaluate(async () => { const v = document.querySelector('video'); if (!v) return null; v.muted = true; try { await v.play() } catch {} await new Promise((r) => setTimeout(r, 1200)); return { readyState: v.readyState, duration: v.duration, w: v.videoWidth, h: v.videoHeight, currentTime: v.currentTime, error: v.error?.message ?? null } })
  note('browser-playback-of-open-link', played)
  await tab.screenshot({ path: `${shots}/07-open-video-link-in-browser.png` }); await tab.close()

  // ---- IndexedDB store: what the host persisted for batch A ----
  const batchesA = await host.evaluate(async () => { await window.__pm17.flush(); return window.__pm17.batches() })
  const batchA = batchesA[batchesA.length - 1]
  note('store-batchA', { batchId: batchA.batchId, counts: batchA.counts, items: batchA.items })
  const storeVerify = await host.evaluate((id) => window.__pm17.verifyStore(id), batchA.batchId)
  note('store-readback', { rows: storeVerify.length, allOk: storeVerify.every((x) => x.ok) })
  report.batchA = { batchId: batchA.batchId, files, storeVerify, items: batchA.items, links: links.map((l) => l.href) }

  // ---- Batch B: Cancel from the dialog mid-batch ----
  await dlg.getByRole('button', { name: 'Start another batch' }).click()
  await pm.waitForTimeout(2500)
  await dlg.locator('input[type=file]').setInputFiles(csvPath)
  await pm.waitForTimeout(1200)
  await pm.screenshot({ path: `${shots}/08-dialog-second-batch-ready.png` })
  const start2 = dlg.getByRole('button', { name: /^Create \d+ videos$/ })
  await start2.click()
  for (let i = 0; i < 240 && (await renderedCount()) < cancelAfter; i++) await pm.waitForTimeout(500)
  await pm.waitForTimeout(1500) // a render is in flight
  await pm.screenshot({ path: `${shots}/09-dialog-before-cancel.png` })
  const tCancel = Date.now()
  await dlg.getByRole('button', { name: 'Cancel', exact: true }).click()
  for (let i = 0; i < 120; i++) { if (/Rendering cancelled/.test(await dlg.innerText())) break; await pm.waitForTimeout(500) }
  await pm.waitForTimeout(1000)
  await pm.screenshot({ path: `${shots}/10-dialog-after-cancel.png` })
  note('after-cancel-dialog', { lines: (await dlg.innerText()).split('\n').filter((l) => /cancel|Cancel|rendered ·|Rendering|Videos|Open video/i.test(l)).slice(0, 25), secondsToCancel: (Date.now() - tCancel) / 1000 })
  const batchesB = await host.evaluate(async () => { await window.__pm17.flush(); return window.__pm17.batches() })
  const batchB = batchesB.find((b) => b.batchId !== batchA.batchId)
  note('store-batchB-after-cancel', { batchId: batchB?.batchId, counts: batchB?.counts, statuses: batchB?.items.map((i) => `${i.row}:${i.status}`) })
  // A reload now must NOT resurrect the cancelled batch.
  await host.reload(); await host.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 240000 })
  await host.waitForFunction(() => window.__resumeReport !== undefined, null, { timeout: 60000 })
  note('reload-after-cancel-resume-report', await host.evaluate(() => window.__resumeReport))

  // ---- "editable": stored rows -> projects -> JSON round trip; one real re-render of a different row with changed text ----
  note('editable-check', await host.evaluate((id) => window.__pm17.editable(id), batchA.batchId))
  const edit = await host.evaluate((id) => window.__pm17.reRender(id, 2, { headline: 'EDITED headline: spring special', offer: 'EDITED offer: 30% off this week', cta: 'EDITED call to action' }), batchA.batchId)
  note('re-render-edited-row3', edit)
  report.edited = edit

  // ---- paid-request counters ----
  const paidNetwork = allRequests.filter((u) => PAID.test(u))
  note('paid-requests', { pageFetchBoundary: await host.evaluate(() => window.__pm17.paidCalls()), networkLevel: paidNetwork.length, totalRequests: allRequests.length, paidUrls: paidNetwork.slice(0, 5) })
  report.postmillRequests = { bulkCreatePngEndpointCalls: pmRequests.filter((x) => /media\/designs\/bulk-(create|generate)/.test(x)).length, nonStatic: [...new Set(pmRequests)].slice(0, 60) }
  report.hosts = [...new Set(allRequests.map((u) => { try { return new URL(u).host } catch { return u.slice(0, 30) } }))].sort()
  report.metrics = await host.evaluate(() => window.__pm17.metrics())
  report.traffic = await host.evaluate(() => window.__pm17.traffic())
  report.hostEvents = await host.evaluate(() => window.__pm17.events())
  report.storeErrors = await host.evaluate(() => window.__pm17.storeErrors())
  report.batches = await host.evaluate(() => window.__pm17.batches())
  report.consoleErrors = consoleErrors.slice(0, 60)
} catch (e) {
  report.errors.push(String(e && e.stack || e).slice(0, 1500)); log('FAILED', e)
  try { await ctx.pages().at(-1)?.screenshot({ path: `${shots}/zz-failure.png` }) } catch {}
} finally {
  report.finishedAt = new Date().toISOString()
  writeFileSync(join(out, 'driver-report.json'), JSON.stringify(report, null, 2))
  try { cpSync(join(out, 'sink-log.json'), join(evidence, 'sink-log.json')) } catch {}
  await stop()
}
process.exit(report.errors.length ? 1 : 0)
