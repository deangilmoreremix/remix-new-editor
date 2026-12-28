// Usage: BASE=http://127.0.0.1:5321 CHROMIUM_PATH=... node quality.mjs <outDir>
// Real-export probe of "Apply safe corrections" on a dark and a busy ffmpeg-made clip (see quality-main.tsx, quality-analyze.py).
import { chromium } from 'playwright'
import fs from 'node:fs'
const [OUT] = process.argv.slice(2)
fs.mkdirSync(OUT, { recursive: true })
const BASE = process.env.BASE ?? 'http://127.0.0.1:5321'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`${BASE}/docs/remotion-upgrade/harness/quality.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
for (const name of ['dark', 'busy']) {
  const r = await page.evaluate((u) => window.__qualityCase({ videoUrl: u }), `${BASE}/docs/remotion-upgrade/harness/fixtures/quality-${name}.mp4`)
  const files = r.files; delete r.files
  for (const [k, b64] of Object.entries(files)) fs.writeFileSync(`${OUT}/${name}-${k}.png`, Buffer.from(b64, 'base64'))
  fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(r, null, 1))
  console.log(name, JSON.stringify(r))
}
await browser.close()
