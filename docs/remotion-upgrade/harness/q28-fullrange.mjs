// slice final28: preview-vs-export mismatch over the WHOLE duration of one design at one ratio (every `step`-th frame), one browser per call.
// usage: PORT= CHROMIUM_PATH= node q28-fullrange.mjs <id> <aspect> <step> [out.txt]   -> prints `frame:pct` list and `WORST frame pct`
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [id, aspect, stepArg, outFile] = process.argv.slice(2), step = +stepArg
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
const out = []; let worst = { f: -1, v: -1 }
for (let frame = 0; frame < info.frames; frame += step) {
  await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
  const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
  const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
  if (!r.ok) { out.push(`${frame}:ERR`); continue }
  const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
  let diff = 0
  for (let k = 0; k < p.data.length; k += 4) if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) diff++
  const v = +(100 * diff / (p.width * p.height)).toFixed(2)
  if (v > worst.v) worst = { f: frame, v }
  out.push(`${frame}:${v}`)
}
const line = `${id} ${aspect} step${step} frames=${info.frames} WORST frame ${worst.f} ${worst.v}% | ${out.join(' ')}`
console.log(line); if (outFile) fs.appendFileSync(outFile, line + '\n')
await browser.close()
