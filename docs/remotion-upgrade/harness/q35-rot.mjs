// slice final35 (rotated variant of q31-stage): rotated / skewed transformed elements without a transformed ancestor.
// slice final31: for every design / aspect, list the TRANSFORMED elements (non-identity, no transformed ancestor) whose untransformed absolute
// position (relative to the page origin) is fractional: a browser rounds that paint offset to whole pixels, the web renderer does not.
// Usage: PORT= CHROMIUM_PATH= node q31-stage.mjs <aspect> [pct=0.5] [id,id]
import { chromium } from 'playwright'
const aspect = process.argv[2] ?? '16:9', pct = +(process.argv[3] ?? 0.5)
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await b.newPage({ viewport: { width: 2000, height: 2200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
let ids = process.argv[4] ? process.argv[4].split(',') : (await page.evaluate(() => window.__auditCatalog())).designs.map((d) => d.id)
const res = []
for (const id of ids) {
  if (!(await page.evaluate(([i, a]) => window.__auditSupported(i, a), [id, aspect])).supported) continue
  const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
  await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
  const hits = []
  for (const f of [0.2, 0.5, 0.8]) {
    const frame = Math.round((info.frames - 1) * f)
    await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
    const h = await page.evaluate(() => {
      const out = []
      const ident = (t) => t === 'none' || /^matrix\(1, 0, 0, 1, 0, 0\)$/.test(t)
      const trOnly = (t) => { const m = /^matrix\(1, 0, 0, 1, ([^,]+), ([^)]+)\)$/.exec(t); return !!m }
      const rot = (t) => { const m = /^matrix\(([^)]+)\)$/.exec(t); if (!m) return t.startsWith('matrix3d'); const v = m[1].split(',').map(Number); return Math.abs(v[1]) > 1e-4 || Math.abs(v[2]) > 1e-4 }
      const all = document.body.querySelectorAll('*')
      for (const el of all) {
        const cs = getComputedStyle(el); const t = cs.transform
        if (ident(t) || trOnly(t) || !rot(t)) continue
        let anc = false
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const pt = getComputedStyle(p).transform; if (!ident(pt) && !trOnly(pt)) { anc = true; break } }
        if (anc) continue
        const keep = el.style.transform; el.style.transform = 'none'
        const r = el.getBoundingClientRect(); el.style.transform = keep
        if (r.width < 40 || r.height < 40) continue
        const fx = r.left - Math.round(r.left), fy = r.top - Math.round(r.top)
        out.push({ tag: el.tagName, cls: (el.getAttribute('data-remotion-design-canvas') !== null ? 'CANVAS ' : '') + (el.className || '').toString().slice(0, 30), t: t.slice(0, 40), x: +r.left.toFixed(3), y: +r.top.toFixed(3), w: +r.width.toFixed(1), h: +r.height.toFixed(1), fx: +fx.toFixed(3), fy: +fy.toFixed(3) })
      }
      return out
    })
    hits.push({ frame, h })
  }
  const frac = hits.flatMap((x) => x.h.filter((e) => Math.abs(e.fx) > 0.02 || Math.abs(e.fy) > 0.02).map((e) => ({ frame: x.frame, ...e })))
  const any = hits.some((x) => x.h.length)
  console.log(id.padEnd(28), `transformed=${any ? hits.map((x) => x.h.length).join('/') : 0}`, frac.length ? 'FRAC ' + JSON.stringify(frac.slice(0, 4)) : '')
}
await b.close()
