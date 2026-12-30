// final50: preview vs export worst frame per design. usage: PORT= CHROMIUM_PATH= node q50-sweep.mjs <aspect> <frames f1,f2,..> <ids.json> [flag=spaceoff] [only=id1,id2]
// one line per design: id  f:%...  moves=<boxes snapped in a rotated layer's space>
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [aspect, framesArg, idsFile, ...flags] = process.argv.slice(2)
const frames = framesArg.split(',').map(Number)
let ids = JSON.parse(fs.readFileSync(idsFile, 'utf8'))
const only = flags.find((f) => f.startsWith('only='))?.slice(5); if (only) ids = only.split(',')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
if (flags.includes('spaceoff')) await page.evaluate(() => window.__spaceSnap(false))
for (const id of ids) {
  try {
    const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
    if (!info) { console.log(id, 'unknown'); continue }
    await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
    const out = []; const m0 = await page.evaluate(() => window.__spaceMoves())
    for (const frame of frames) {
      if (frame >= info.frames) continue
      if (flags.includes('scan')) { const r0 = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame }); out.push(`${frame}:${r0.ok ? 'ok' : 'ERR'}`); continue }
      await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
      const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
      const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
      if (!r.ok) { out.push(`${frame}:ERR`); continue }
      const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
      let n = 0; if (e.width === p.width && e.height === p.height) for (let k = 0; k < p.data.length; k += 4) { if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) n++ }
      out.push(`${frame}:${(100 * n / (p.width * p.height)).toFixed(2)}`)
    }
    const m1 = await page.evaluate(() => window.__spaceMoves())
    console.log(id.padEnd(34), out.join(' '), 'moves=' + (m1 - m0))
  } catch (err) { console.log(id, 'ERR', String(err).slice(0, 80)) }
}
await browser.close()
