// Usage: PORT=5372 CHROMIUM_PATH=... node libprofile.mjs <mg-id> [frames=12]
// Slice final7: times the production export (ml.html __exportVideo) of ONE library animation for a few frames, with variants of its template code
// (the /occ-templates JSON is rewritten on the way in): original, no filter, no blur, no text-shadow, no box-shadow. Prints ms per variant.
import { chromium } from 'playwright'
const [id, frames = '12'] = process.argv.slice(2)
const PORT = process.env.PORT ?? 5372
const VARIANTS = {
  original: (c) => c,
  'no-filter': (c) => c.replace(/\bfilter\s*:/g, 'x_filter:'),
  'no-blur': (c) => c.replace(/blur\(/g, 'x_blur('),
  'no-text-shadow': (c) => c.replace(/\btextShadow\s*:/g, 'x_textShadow:'),
  'no-box-shadow': (c) => c.replace(/\bboxShadow\s*:/g, 'x_boxShadow:'),
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
for (const [name, fn] of Object.entries(VARIANTS).filter(([k]) => !process.env.ONLY || k === process.env.ONLY)) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
  await page.route('**/occ-templates/*.json', async (route) => {
    const res = await route.fetch(); const body = await res.text()
    let json; try { json = JSON.parse(body) } catch { return route.fulfill({ response: res, body }) }
    const bare = id.replace(/^mg:/, '')
    const patch = (t) => (t && t.id === bare && typeof t.code === 'string' ? { ...t, code: fn(t.code) } : t)
    const out = Array.isArray(json) ? json.map(patch) : Object.fromEntries(Object.entries(json).map(([k, v]) => [k, k === bare && v && typeof v === 'object' && v.code ? { ...v, code: fn(v.code) } : typeof v === 'string' && k === bare ? fn(v) : v]))
    await route.fulfill({ response: res, body: JSON.stringify(out) })
  })
  await page.goto(`http://localhost:${PORT}/ml.html`, { waitUntil: 'networkidle', timeout: 180000 }); await page.waitForFunction(() => window.__ready === true)
  const anim = { id: 'la-prof', blockId: id, placement: 'overlay', title: id, startFrame: 0, durationInFrames: Number(frames), props: {} }
  const t0 = Date.now()
  const r = await page.evaluate((c) => window.__exportVideo(c), { id: `prof-${name}`, aspect: '16:9', kind: 'headline', hideText: true, videoUrl: '/fixtures/ml-ramp.mp4', isImageSource: false, posterUrl: null, noDim: true, patch: { durationInFrames: Number(frames), libraryAnimations: [anim] } })
  console.log(name.padEnd(16), r.ok ? `${r.ms} ms export, ${Date.now() - t0} ms wall` : `FAIL ${String(r.error).slice(0, 100)}`)
  await page.close()
}
await browser.close()
