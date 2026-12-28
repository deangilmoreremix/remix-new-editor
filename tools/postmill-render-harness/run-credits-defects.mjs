#!/usr/bin/env node
/** usage: node run-credits-defects.mjs --assets /tmp/rh-assets --out /tmp/rh-defects/remix/credits [--vite 5331] */
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const assets = arg('assets', '/tmp/rh-assets'), out = arg('out', '/tmp/rh-defects/credits'), vitePort = Number(arg('vite', '5331'))
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
mkdirSync(out, { recursive: true })
const assetDir = join(import.meta.dirname, '_assets-credits-defects')
rmSync(assetDir, { recursive: true, force: true }); cpSync(assets, assetDir, { recursive: true })
const HARNESS_VITE_ARGS = process.env.HARNESS_VITE_CONFIG ? ['--config', process.env.HARNESS_VITE_CONFIG] : []
const vite = spawn('npx', ['vite', ...HARNESS_VITE_ARGS, '--port', String(vitePort), '--strictPort', '--host', '127.0.0.1'], { cwd: process.env.HARNESS_VITE_CWD || join(import.meta.dirname, '..', '..'), detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } })
let log = ''; vite.stdout.on('data', (d) => { log += d }); vite.stderr.on('data', (d) => { log += d })
const stop = () => { try { process.kill(-vite.pid, 'SIGTERM') } catch {} rmSync(assetDir, { recursive: true, force: true }) }
process.on('exit', stop)
for (let i = 0; i < 120 && !/Local:/.test(log); i++) await new Promise((r) => setTimeout(r, 500))
const browser = await chromium.launch()
const page = await browser.newPage()
page.on('pageerror', (e) => console.error('pageerror', String(e).slice(0, 400)))
page.on('console', (m) => { if (m.type() === 'error' && !/remotion.pro|ERR_TUNNEL/.test(m.text())) console.error('console.error', m.text().slice(0, 300)) })
await page.goto(`http://localhost:${vitePort}/tools/postmill-render-harness/credits-defects.html`)
await page.waitForFunction(() => document.getElementById('log')?.textContent === 'ready', null, { timeout: 90000 })
const masterUrl = `http://localhost:${vitePort}/tools/postmill-render-harness/_assets-credits-defects/master-16x9.mp4`
// ffprobe does not surface the iTunes-style description atom, so read it from the MP4's ilst box directly.
const ilstDescription = (buf) => {
  const i = buf.indexOf(Buffer.from([0xa9, 0x64, 0x65, 0x73]))
  if (i < 4) return null
  const size = buf.readUInt32BE(i - 4)
  const dataAtom = buf.subarray(i + 4, i - 4 + size)
  return dataAtom.subarray(16).toString('utf8')
}
const result = {}
for (const withProvenance of [true, false]) {
  const b64 = await page.evaluate((o) => window.__credits.run(o), { masterUrl, withProvenance })
  const file = join(out, `credits-${withProvenance ? 'with' : 'without'}.mp4`)
  writeFileSync(file, Buffer.from(b64, 'base64'))
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', file]).toString())
  result[withProvenance ? 'withProvenance' : 'withoutProvenance'] = { file, ffprobeTags: probe.format.tags ?? null, descriptionAtom: ilstDescription(Buffer.from(b64, 'base64')) }
}
writeFileSync(join(out, 'credits-report.json'), JSON.stringify(result, null, 2))
console.log(JSON.stringify(result, null, 2))
await browser.close(); stop(); process.exit(0)
