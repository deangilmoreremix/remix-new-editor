// Usage: PORT=5183 CHROMIUM_PATH=... node libleak.mjs - 5 library-animation exports (second pass) in ONE page with mixed new codecs/containers.
import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { const W = window.Worker; const live = new Set(); window.__live = live; window.Worker = class extends W { constructor(...a) { super(...a); live.add(this); const t = this.terminate.bind(this); this.terminate = () => { live.delete(this); t() } } } })
await page.goto(`http://localhost:${process.env.PORT ?? 5183}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const anim = { id: 'la-1', blockId: 'lt-clean-bar', placement: 'overlay', title: 'x', startFrame: 0, durationInFrames: 60, props: {} }
const c = { id: 'll', aspect: '16:9', brand: { businessName: 'Smith & Sons' }, videoUrl: '/fixtures/ml-ramp.mp4', patch: { durationInFrames: 60, libraryAnimations: [anim] } }
for (const [i, p] of [{ format: 'mkv', codec: 'av1' }, { format: 'webm', codec: 'vp9' }, { format: 'mp4', codec: 'h264' }, { format: 'mov', codec: 'h264' }, { format: 'webm', codec: 'vp8' }].entries()) {
  const r = await page.evaluate(([cc, pp]) => window.__exportPrefs(cc, pp), [c, { resolution: '720p', bitrateKbps: 1500, ...p }])
  console.log(i + 1, JSON.stringify(p), r.ok ? `ok ${r.ext} ${r.bytes}B ${r.ms}ms` : 'FAIL ' + r.error, 'liveWorkers', await page.evaluate(() => window.__live.size))
}
console.log('pageErrors', JSON.stringify(errors)); await browser.close()
