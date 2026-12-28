#!/usr/bin/env node
/**
 * Real-render check. Starts a CORS asset server and the Vite dev server, opens the harness in headless Chromium, renders
 * the business rows through the REAL personalization renderer and saves every MP4 it gets. Then inspects them with ffprobe.
 * usage: node run.mjs --assets /tmp/rh-assets --out /tmp/rh-out --aspect 16:9 [--limit 10] [--label remix]
 */
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { cpSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, extname } from 'node:path'
import { createRequire } from 'node:module'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const assets = arg('assets', '/tmp/rh-assets'), out = arg('out', '/tmp/rh-out'), aspect = arg('aspect', '16:9')
const limit = Number(arg('limit', '10')), label = arg('label', 'host'), vitePort = Number(arg('vite', '5199')), assetPort = Number(arg('assetport', '8801'))
const masterFile = { '16:9': 'master-16x9.mp4', '9:16': 'master-9x16.mp4', '1:1': 'master-1x1.mp4' }[aspect]
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
mkdirSync(out, { recursive: true })

// Same-origin: the dev server's Content-Security-Policy refuses other localhost ports, so the inputs are copied under the harness folder.
const assetDir = join(import.meta.dirname, '_assets-defects')
rmSync(assetDir, { recursive: true, force: true }); cpSync(assets, assetDir, { recursive: true })
const assetServer = { close() { rmSync(assetDir, { recursive: true, force: true }) } }

const vite = spawn('npx', ['vite', '--port', String(vitePort), '--strictPort', '--host', '127.0.0.1'], { cwd: join(import.meta.dirname, '..', '..'), detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } })
let viteLog = ''; vite.stdout.on('data', (d) => { viteLog += d }); vite.stderr.on('data', (d) => { viteLog += d })
const stop = () => { try { process.kill(-vite.pid, 'SIGTERM') } catch {} assetServer.close() }
process.on('exit', stop)
for (let i = 0; i < 120 && !/Local:/.test(viteLog); i++) await new Promise((r) => setTimeout(r, 500))
if (!/Local:/.test(viteLog)) { console.error('vite did not start:\n' + viteLog.slice(-2000)); stop(); process.exit(2) }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
page.on('requestfailed', (r) => consoleErrors.push('reqfailed ' + r.url().slice(0,120) + ' ' + (r.failure()?.errorText||'')))
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 300)))
await page.goto(`http://localhost:${vitePort}/tools/postmill-render-harness/index.html`)
await page.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 180000 })
console.log('capabilities', JSON.stringify(await page.evaluate(() => window.__harness.capabilities())))
const base = `http://localhost:${vitePort}/tools/postmill-render-harness/_assets-defects`
const t0 = Date.now()
let summary; try { summary = await page.evaluate((o) => window.__harness.run(o), { csvUrl: `${base}/businesses.csv`, masterUrl: `${base}/${masterFile}`, aspect, limit, base }) } catch (e) { console.error(String(e).slice(0,300)); console.error(consoleErrors.join('\n')); await browser.close(); stop(); process.exit(3) }
const wall = Date.now() - t0
const report = []
for (const p of summary.projects) {
  const b64 = await page.evaluate((id) => window.__harness.getFile(id), p.id)
  if (!b64) { report.push({ ...p, file: null }); continue }
  const buf = Buffer.from(b64, 'base64')
  const name = `${label}-${aspect.replace(':', 'x')}-${String(p.rowIndex + 1).padStart(2, '0')}.mp4`
  writeFileSync(join(out, name), buf)
  let probe = null
  try { probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', join(out, name)]).toString()) } catch (e) { probe = { error: String(e).slice(0, 200) } }
  const v = probe?.streams?.find((s) => s.codec_type === 'video'), a = probe?.streams?.find((s) => s.codec_type === 'audio')
  report.push({ row: p.rowIndex + 1, business: p.label, file: name, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'),
    container: probe?.format?.format_name, duration: Number(probe?.format?.duration) || null, video: v && { codec: v.codec_name, w: v.width, h: v.height, fps: v.r_frame_rate }, audio: a ? { codec: a.codec_name } : null, renderMs: p.ms, state: p.state?.status })
}
const paid = await page.evaluate(() => window.__harness.paidCalls())
const reqs = await page.evaluate(() => window.__harness.requests())
const full = { label, aspect, limit, wallMs: wall, summary: { counts: summary.counts, buildCounts: summary.buildCounts, totalMs: summary.totalMs, memoryBytes: summary.memory }, paidGenerationRequests: paid, files: report, consoleErrors: consoleErrors.slice(0, 20), sampleRequests: reqs.slice(0, 30) }
writeFileSync(join(out, `${label}-${aspect.replace(':', 'x')}-report.json`), JSON.stringify(full, null, 2))
console.log(JSON.stringify({ counts: full.summary.counts, paid, wallMs: wall, files: report.map((r) => ({ f: r.file, b: r.bytes, d: r.duration, v: r.video, a: r.audio, ms: r.renderMs, s: r.state })) }, null, 1))
await browser.close(); stop(); process.exit(0)
