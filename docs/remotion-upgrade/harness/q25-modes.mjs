// frames: a comma list, or `auto4` / `auto8` = n frames spread over the whole duration (like tplfix-compare --span full --n N)
// Usage: PORT=5427 CHROMIUM_PATH=... node q25-modes.mjs <id> <aspect> <frames,comma> <mode1,mode2,...>
// Slice final25: preview vs export mismatch of one design for each mode (dom = the export-only corrections of this slice off - canvas masonry cards, local text snap -, anything else = on).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [id, aspect, framesArg, modesArg] = process.argv.slice(2)
let frames = framesArg.split(',').map(Number); const modes = (modesArg ?? '').split(',')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5427}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
if (process.env.RASTER === '1') await page.evaluate(() => window.__useRasterFixtures(true))
if (process.env.NOPIC === '1') await page.evaluate(() => window.__noFixtures())
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
if (framesArg.startsWith('auto')) { const n = Number(framesArg.slice(4)) || 4; frames = Array.from({ length: n }, (_, i) => Math.round(((info.frames - 1) * (i + 0.5)) / n)) } // same sampling as `tplfix-compare --span full --n <n>`
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
for (const mode of modes) {
  await page.evaluate((m) => { window.__masonryCanvas(m !== "dom"); window.__localSnap(m !== "dom"); window.__premul(m !== "dom"); window.__pixAlign(m !== "dom"); window.__boxSnap(m !== "dom" && m !== "text") }, mode)
  const out = []
  for (const frame of frames) {
    await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
    const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
    const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
    const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
    let diff = 0
    for (let k = 0; k < p.data.length; k += 4) if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) diff++
    if (process.env.OUT) { fs.mkdirSync(process.env.OUT, { recursive: true }); fs.writeFileSync(`${process.env.OUT}/${mode || 'none'}-f${frame}-preview.png`, PNG.sync.write(p)); fs.writeFileSync(`${process.env.OUT}/${mode || 'none'}-f${frame}-export.png`, PNG.sync.write(e)) }
    out.push(`${frame}:${(100 * diff / (p.width * p.height)).toFixed(2)}%`)
  }
  console.log((mode || '(none)').padEnd(14), out.join(' '))
}
await browser.close()
