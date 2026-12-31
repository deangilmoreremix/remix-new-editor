// Usage: PORT=5173 node prefsmatrix.mjs <outDir>  - real exports driven by saved export PREFS (the customer's settings), then ffprobe them separately.
import { chromium } from 'playwright'
import fs from 'node:fs'
const outDir = process.argv[2]
fs.mkdirSync(outDir, { recursive: true })
const c = { id: 'prefs', aspect: '16:9', brand: { businessName: 'Smith & Sons Plumbing', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' } }
const cases = [
  ['auto-default', {}],
  ['mp4-h264', { format: 'mp4' }],
  ['auto-av1', { codec: 'av1' }],
  ['webm-av1', { format: 'webm', codec: 'av1' }],
  ['webm-vp8', { format: 'webm', codec: 'vp8' }],
  ['mkv-default', { format: 'mkv' }],
  ['mkv-vp9', { format: 'mkv', codec: 'vp9' }],
  ['mov-default', { format: 'mov' }],
  ['mov-av1-720p-2500k', { format: 'mov', codec: 'av1', resolution: '720p', bitrateKbps: 2500 }],
  ['auto-hevc', { codec: 'h265' }],
  ['mp4-hevc', { format: 'mp4', codec: 'h265' }],
  ['mov-hevc-4mbps', { format: 'mov', codec: 'h265', bitrateKbps: 4000 }],
  ['mp4-transparent', { format: 'mp4', transparent: true }],
  ['webm-transparent', { format: 'webm', transparent: true }],
  ['mkv-transparent', { format: 'mkv', transparent: true }],
  ['webm-h264-stored', { format: 'webm', codec: 'h264' }],
]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5173}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const support = await page.evaluate(() => window.__probeSupport())
fs.writeFileSync(`${outDir}/support-probe.json`, JSON.stringify(support, null, 2))
console.log('support', JSON.stringify(support))
const results = {}
for (const [name, prefs] of cases) {
  const r = await page.evaluate(([cc, p]) => window.__exportPrefs(cc, p), [c, { resolution: 'source', quality: 'default', ...prefs }])
  const { b64, ...rest } = r
  results[name] = rest
  if (r.ok) fs.writeFileSync(`${outDir}/${name}.${r.ext}`, Buffer.from(b64, 'base64'))
  console.log(name, JSON.stringify({ options: rest.options, ok: rest.ok, ext: rest.ext, bytes: rest.bytes, error: rest.error }))
}
fs.writeFileSync(`${outDir}/results.json`, JSON.stringify(results, null, 2))
await browser.close()
