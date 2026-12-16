// Usage: node audit-templates.mjs <outDir> [--limit N] [--ids a,b] [--workers 3] [--aspects 16:9,9:16]   (vite dev server on $PORT)
// Mounts every registered design x aspect x data size in the real harness, measures text vs frame, takes the real export still.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const argv = process.argv.slice(2)
const outDir = argv[0]; fs.mkdirSync(outDir, { recursive: true })
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d }
const workers = Number(opt('workers', 3)), limit = Number(opt('limit', 0)), only = opt('ids', ''), stride = Number(opt('stride', 1))
const PORT = process.env.PORT ?? 5305
// AUDIT_URL serves the harness page from the repo's own vite (e.g. http://127.0.0.1:5313/docs/remotion-upgrade/harness/index.html).
const AUDIT_URL = process.env.AUDIT_URL ?? `http://localhost:${PORT}/`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const open = async () => { const p = await browser.newPage({ viewport: { width: 1000, height: 1800 } }); await p.goto(AUDIT_URL, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready === true); return p }
const first = await open()
const cat = await first.evaluate(() => window.__auditCatalog())
let designs = cat.designs
if (only) designs = designs.filter((d) => only.split(',').includes(d.id))
if (stride > 1) designs = designs.filter((_, i) => i % stride === 0)
if (limit) designs = designs.slice(0, limit)
const aspects = (opt('aspects', cat.aspects.join(','))).split(',')
const jobs = []
for (const d of designs) for (const a of aspects) for (const data of ['short', 'medium', 'long']) jobs.push({ d, a, data })
console.log('catalog', JSON.stringify({ designs: cat.designs.length, run: designs.length, jobs: jobs.length, aspects }))
const results = []
const gallery = {}
if (!only && !limit) {
  for (const slot of ['overlay', 'intro', 'outro']) {
    try { gallery[slot] = await first.evaluate((sl) => window.__auditGallery(sl), slot); const g = gallery[slot]; console.log('gallery', slot, 'cards', g.shown, 'selector fails', g.results.filter((r) => r.selector.length).length, 'thumb fails', g.results.filter((r) => r.thumb.length).length) }
    catch (e) { console.log('gallery', slot, 'ERROR', String(e.message).slice(0, 200)) }
  }
  await first.reload({ waitUntil: 'networkidle' }); await first.waitForFunction(() => window.__ready === true)
}
let next = 0, done = 0
const pages = [first]; while (pages.length < workers) pages.push(await open())
const t0 = Date.now()
await Promise.all(pages.map(async (page) => {
  page.on('pageerror', () => {})
  for (;;) {
    const j = jobs[next++]; if (!j) return
    let r
    const sup = await page.evaluate(([id, a]) => window.__auditSupported(id, a), [j.d.id, j.a])
    if (!sup.supported) r = { status: 'blocked', failures: [], note: sup.reason }
    else {
      try { r = await Promise.race([page.evaluate((cc) => window.__auditDesign(cc), { id: j.d.id, aspect: j.a, data: j.data }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout 40s')), 40000))]) }
      catch (e) { r = { status: 'blocked', failures: ['harness error: ' + String(e.message).slice(0, 200)] }; try { await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true) } catch {} }
    }
    if (r.png) { fs.mkdirSync(path.join(outDir, 'fail'), { recursive: true }); fs.writeFileSync(path.join(outDir, 'fail', `${j.d.id}-${j.a.replace(':', 'x')}-${j.data}.png`), Buffer.from(r.png, 'base64')); delete r.png }
    results.push({ id: j.d.id, category: j.d.category, role: j.d.role, aspect: j.a, data: j.data, ...r })
    if (++done % 50 === 0) console.log(done, '/', jobs.length, Math.round((Date.now() - t0) / 1000) + 's')
  }
}))
fs.writeFileSync(path.join(outDir, 'template-audit-raw.json'), JSON.stringify({ gallery, catalog: { designs: cat.designs.length, captionLooks: cat.captionLooks, aspects: cat.aspects }, run: { designs: designs.length, jobs: jobs.length, seconds: Math.round((Date.now() - t0) / 1000) }, results }, null, 1))
const c = { pass: 0, fail: 0, blocked: 0 }; for (const r of results) c[r.status]++
console.log('done', JSON.stringify(c), Math.round((Date.now() - t0) / 1000) + 's')
await browser.close()
