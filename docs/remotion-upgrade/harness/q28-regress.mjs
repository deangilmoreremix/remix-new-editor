// Slice final28: records the preview-vs-export mismatch of a seeded random sample of designs (+ EXTRA ids), two frames each, to a JSON file.
// Run once on the base build and once on the new build, then `node q28-regress.mjs --compare base.json new.json` (worse = new - base > 0.05).
// usage: PORT=.. CHROMIUM_PATH=.. node q28-regress.mjs <aspect,aspect> <out.json> [count=25] [seed=25] [EXTRA ids comma]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
if (process.argv[2] === '--compare') {
  const a = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), b = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'))
  let worse = 0, n = 0
  for (const k of Object.keys(a)) { if (!(k in b)) continue; n++; const d = Math.max(...b[k].map((v, i) => v - a[k][i])); if (d > 0.05) { worse++; console.log('WORSE', k, a[k].join('/'), '->', b[k].join('/')) } }
  console.log(`compared ${n} design/ratio entries, worse by more than 0.05: ${worse}`); process.exit(0)
}
const [aspectsArg, outFile, countArg = '25', seedArg = '25', extraArg = ''] = process.argv.slice(2)
const aspects = aspectsArg.split(','), count = +countArg
const SKIP = new Set(['rve-masonry-gallery', 'social-reel', 'scene-gradient-text-sweep'])
let seed = +seedArg; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const all = (await page.evaluate(() => window.__auditCatalog())).designs.map((d) => d.id).filter((id) => !SKIP.has(id))
const pick = []; const pool = all.slice()
while (pick.length < Math.min(count, pool.length)) pick.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0])
const ids = [...extraArg.split(',').filter(Boolean), ...pick]
const res = {}
for (const aspect of aspects) for (const id of ids) {
  if (!(await page.evaluate(([i, a]) => window.__auditSupported(i, a), [id, aspect])).supported) continue
  const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
  await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
  const vals = []
  for (const frame of [Math.round((info.frames - 1) * 0.25), Math.round((info.frames - 1) * 0.7)]) {
    await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
    const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
    const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame })
    if (!r.ok) { vals.push(NaN); continue }
    const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
    let diff = 0
    for (let k = 0; k < p.data.length; k += 4) if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) diff++
    vals.push(+(100 * diff / (p.width * p.height)).toFixed(2))
  }
  res[`${aspect} ${id}`] = vals; console.log(aspect.padEnd(5), id.padEnd(30), vals.join('/'))
}
fs.writeFileSync(outFile, JSON.stringify(res, null, 1)); await browser.close()
