// Usage: BASE=http://127.0.0.1:5522 CHROMIUM_PATH=... node fontcount51.mjs <outDir>
// Web-font fetches across a 25-recipient batch, in real Chromium: the batch processor calls ensureBrandFonts(brandFonts) once per video; the
// brand fonts are embedded modules (`lib/captionStudio/fonts/data/*.js`, a data-URI @font-face), so a "fetch" = a request for one of those
// modules plus a FontFace added to document.fonts. Counts both, per family, for 25 calls (two font pairs alternate, like two templates).
import { launch, BASE } from './common.mjs'
import fs from 'node:fs'
const OUT = process.argv[2] ?? 'o-font'
const { page, log } = await launch(OUT, {})
const reqs = []
page.on('request', (r) => { const u = r.url(); if (/\/fonts\/data\/|\.(woff2?|ttf|otf)(\?|$)|fonts\.(googleapis|gstatic)/i.test(u) || r.resourceType() === 'font') reqs.push(u.replace(BASE, '').slice(0, 110)) })
await page.goto(`${BASE}/docs/remotion-upgrade/harness/journey.html`, { waitUntil: 'load', timeout: 120000 })
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 })
const res = await page.evaluate(async () => {
  const mod = await import('/src/features/personalization/shared/personalization/localAI/batch/overlayVideoBatch.ts')
  const pairs = [{ heading: 'brand:Anton', body: 'brand:Montserrat', headingWeight: 700 }, { heading: 'brand:Bebas Neue', body: 'brand:Inter' }]
  const faces = () => [...document.fonts].map((f) => `${f.family}|${f.weight}|${f.style}|${f.status}`)
  const before = faces()
  const calls = []
  for (let i = 0; i < 25; i++) { const r = mod.ensureBrandFonts(pairs[i % 2]); await r.done; calls.push({ i, hit: r.hit }) }
  const after = faces()
  const fam = (a) => { const m = {}; for (const f of a) { const k = f.split('|')[0]; m[k] = (m[k] ?? 0) + 1 } return m }
  return { calls: calls.length, hits: calls.filter((c) => c.hit).length, misses: calls.filter((c) => !c.hit).length, facesBefore: before.length, facesAfter: after.length, familiesAdded: fam(after), loaded: after.filter((f) => f.endsWith('loaded')).length }
})
const byUrl = {}; for (const u of reqs) byUrl[u] = (byUrl[u] ?? 0) + 1
const out = { res, requests: reqs.length, byUrl, aiRequests: log.ai.length, pageErrors: log.pageErrors }
fs.writeFileSync(`${OUT}/fontcount.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1))
process.exit(0)
