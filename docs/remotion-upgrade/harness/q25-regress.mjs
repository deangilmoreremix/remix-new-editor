// Slice final25: regression check. For a seeded random sample of designs (+ the ones named in EXTRA), preview-vs-export mismatch with the corrections of this slice off ("dom") and on ("on").
// usage: PORT=.. CHROMIUM_PATH=.. node q25-regress.mjs <aspect,aspect> [count=25] [seed=25] [EXTRA ids comma]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [aspectsArg, countArg = '25', seedArg = '25', extraArg = ''] = process.argv.slice(2)
const aspects = aspectsArg.split(','), count = +countArg
const SKIP = new Set(['rve-masonry-gallery', 'social-reel', 'scene-gradient-text-sweep'])
let seed = +seedArg; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5427}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const all = (await page.evaluate(() => window.__auditCatalog())).designs.map((d) => d.id).filter((id) => !SKIP.has(id))
const pick = []; const pool = all.slice()
while (pick.length < Math.min(count, pool.length)) pick.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0])
const ids = [...extraArg.split(',').filter(Boolean), ...pick]
let worse = 0
for (const aspect of aspects) for (const id of ids) {
  if (!(await page.evaluate(([i, a]) => window.__auditSupported(i, a), [id, aspect])).supported) continue
  const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
  await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
  const frames = [Math.round((info.frames - 1) * 0.25), Math.round((info.frames - 1) * 0.7)]
  const res = {}
  for (const mode of ['dom', 'on']) {
    await page.evaluate((m) => { const off = m === 'dom'; window.__masonryCanvas(!off); window.__localSnap(!off); window.__boxSnap(!off); window.__premul(!off); window.__pixAlign(!off) }, mode)
    res[mode] = []
    for (const frame of frames) {
      await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
      const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
      const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
      if (!r.ok) { res[mode].push(NaN); continue }
      const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
      let diff = 0
      for (let k = 0; k < p.data.length; k += 4) if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) diff++
      res[mode].push(+(100 * diff / (p.width * p.height)).toFixed(2))
    }
  }
  const delta = Math.max(...res.on.map((v, i) => v - res.dom[i]))
  if (delta > 0.05) worse++
  console.log(aspect.padEnd(5), id.padEnd(30), 'dom', res.dom.join('/').padEnd(12), 'on', res.on.join('/').padEnd(12), delta > 0.05 ? 'WORSE' : '')
}
console.log('designs worse by more than 0.05:', worse)
await browser.close()
