// Usage: PORT=5342 node d4scan.mjs <id,id,...> : at each design's worst frame (compare-all-full12-after.json) lists CSS features in the live DOM that the web renderer is known to treat differently.
import { chromium } from 'playwright'
import fs from 'node:fs'
const worst = JSON.parse(fs.readFileSync(new URL('../evidence/designs3/compare-all-full12-after.json', import.meta.url))).designs
const ids = process.argv[2].split(',')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5342}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
for (const id of ids) {
  const frame = worst[id]?.atFrame ?? 30
  await page.evaluate((c) => window.__cmpMount(c), { id, aspect: '16:9', frame })
  const r = await page.evaluate(() => {
    const out = {}
    const add = (k, v) => { (out[k] ??= []).push(v) }
    const root = document.getElementById('stage')
    for (const el of root.querySelectorAll('*')) {
      const cs = getComputedStyle(el), tag = el.tagName.toLowerCase()
      const op = parseFloat(cs.opacity)
      if (op < 1) add(tag === 'svg' ? 'svgOpacity' : 'opacity<1', tag + ':' + op.toFixed(2))
      if (cs.filter !== 'none') add('filter', tag + ':' + cs.filter.slice(0, 40))
      if (cs.backdropFilter && cs.backdropFilter !== 'none') add('backdrop', tag)
      if (cs.mixBlendMode !== 'normal') add('blend', tag + ':' + cs.mixBlendMode)
      if (cs.textShadow !== 'none') add('textShadow', tag)
      if (cs.webkitTextStroke && cs.webkitTextStroke !== '0px rgb(0, 0, 0)' && !cs.webkitTextStroke.startsWith('0px')) add('textStroke', tag)
      if (cs.transform !== 'none') add('transform', tag)
      if (cs.maskImage !== 'none' || cs.clipPath !== 'none') add('mask/clip', tag + ':' + (cs.clipPath !== 'none' ? 'clip' : 'mask'))
      if (cs.backgroundImage.includes('gradient')) add('gradient', tag + ':' + cs.backgroundImage.slice(0, 30))
      if (cs.boxShadow !== 'none') add('boxShadow', tag)
    }
    for (const k of Object.keys(out)) { const c = {}; for (const v of out[k]) c[v] = (c[v] ?? 0) + 1; out[k] = c }
    return out
  })
  console.log(id, 'f' + frame, worst[id]?.maxPct, JSON.stringify(r))
}
await browser.close()
