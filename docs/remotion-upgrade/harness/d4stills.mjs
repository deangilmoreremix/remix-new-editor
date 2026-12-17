// Usage: PORT=5342 CHROMIUM_PATH=... node d4stills.mjs <outDir> <id,id> <aspect,aspect> [--frames 20,60,100] [--data medium] [--noprev 1]
// Renders each design x aspect at the given frames through the REAL export path (captureCompositionFrame) and the real preview screenshot, support check NOT applied.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
const argv = process.argv.slice(2)
const outDir = argv[0]; fs.mkdirSync(outDir, { recursive: true })
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d }
const ids = argv[1].split(','), aspects = argv[2].split(',')
const data = opt('data', 'medium'), noprev = opt('noprev', '0') === '1'
const PORT = process.env.PORT ?? 5342
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 2200 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const out = []
for (const id of ids) for (const aspect of aspects) {
  const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect, data })
  if (!info) { console.log('unknown', id); continue }
  const frames = opt('frames', '') ? opt('frames', '').split(',').map(Number) : [Math.round(info.restFrame)]
  for (const frame of frames) {
    const base = `${id}-${aspect.replace(':', 'x')}-${data}-f${frame}`
    let pdiff = null
    const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, data, frame })
    if (!r.ok) { console.log(base, 'ERR', r.error); continue }
    const eb = Buffer.from(r.png, 'base64'); fs.writeFileSync(path.join(outDir, base + '-export.png'), eb)
    if (!noprev) {
      await page.evaluate((c) => window.__cmpMount(c), { id, aspect, data, frame })
      const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
      const e = PNG.sync.read(eb); let diff = 0
      for (let k = 0; k < p.data.length; k += 4) if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) diff++
      pdiff = +(100 * diff / (p.width * p.height)).toFixed(2)
      fs.writeFileSync(path.join(outDir, base + '-preview.png'), PNG.sync.write(p))
    }
    console.log(base, info.width + 'x' + info.height, 'frames', info.frames, 'rest', info.restFrame, pdiff === null ? '' : 'diff% ' + pdiff)
    out.push({ id, aspect, data, frame, diffPct: pdiff })
  }
}
fs.writeFileSync(path.join(outDir, `d4stills-${ids.join('+').slice(0, 40)}.json`), JSON.stringify(out, null, 1))
await browser.close()
