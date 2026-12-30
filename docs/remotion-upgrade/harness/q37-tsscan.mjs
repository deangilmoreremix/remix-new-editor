// slice final37: runtime scan of every design (and optionally overlay text layers) for text with a text-shadow whose effective alpha is below 1.
// usage: PORT= CHROMIUM_PATH= node q37-tsscan.mjs <aspect> [pct list] [ids|all] [shard i/n]
import { chromium } from 'playwright'
const [aspect = '16:9', pctArg = '0.12,0.25,0.5,0.75', idsArg = 'all', shardArg = '0/1'] = process.argv.slice(2)
const shard = shardArg.split('/').map(Number)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
let ids = idsArg.split(',')
if (idsArg === 'all') ids = (await page.evaluate(() => window.__auditCatalog())).designs.map((d) => d.id)
ids = ids.filter((_, i) => i % shard[1] === shard[0])
const out = []
for (const id of ids) {
  const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
  if (!info) continue
  if (!(await page.evaluate(([i, a]) => window.__auditSupported(i, a), [id, aspect])).supported) continue
  await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
  const hits = []
  for (const q of pctArg.split(',').map(Number)) {
    const frame = Math.round((info.frames - 1) * q)
    await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
    const found = await page.evaluate(() => {
      const res = []
      const alphaOf = (c) => { const m = /rgba?\(([^)]*)\)/.exec(c); if (!m) return 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? +p[3] : 1 }
      const w = document.createTreeWalker(document.getElementById('stage'), NodeFilter.SHOW_TEXT)
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!(n.textContent ?? '').trim()) continue
        const el = n.parentElement; if (!el) continue
        const cs = getComputedStyle(el)
        if (!cs.textShadow || cs.textShadow === 'none') continue
        const fill = cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color
        const colorA = alphaOf(fill)
        let op = 1; for (let e = el; e && e.id !== 'stage'; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity)
        const shadowA = (cs.textShadow.match(/rgba?\([^)]*\)/g) ?? []).map(alphaOf)
        if (colorA < 0.999 || op < 0.999) res.push({ text: n.textContent.trim().slice(0, 24), colorA: +colorA.toFixed(3), op: +op.toFixed(3), shadows: shadowA.length, shadowA: shadowA.map((v) => +v.toFixed(2)), fill })
      }
      return res
    })
    if (found.length) hits.push({ frame, found })
  }
  if (hits.length) { out.push({ id, hits }); console.log(id.padEnd(30), JSON.stringify(hits.map((h) => ({ f: h.frame, n: h.found.length, colorA: [...new Set(h.found.map((f) => f.colorA))].slice(0, 3), op: [...new Set(h.found.map((f) => f.op))].slice(0, 3), sh: h.found[0].shadows }))).slice(0, 300)) }
}
console.log('SUMMARY', JSON.stringify(out.map((o) => o.id)))
await browser.close()
