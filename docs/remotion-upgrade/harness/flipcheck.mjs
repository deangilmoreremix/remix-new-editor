// Usage: PORT=5302 CHROMIUM_PATH=/opt/pw-browsers/chromium node flipcheck.mjs <outDir>
// 3D transforms in the export: the `flip` text animation (perspective + rotateX) and the `flip` scene transition at mid-rotation, preview vs export still.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1960, height: 1120 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5302}/motion.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const diffN = (a, b) => { let n = 0; for (let i = 0; i < Math.min(a.data.length, b.data.length); i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) n++; return n }
async function both(label, c) {
  const dims = await page.evaluate((cc) => window.__mount(cc), c)
  const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: dims.width, height: dims.height } }))
  const r = await page.evaluate((cc) => window.__capture(cc), c)
  const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
  fs.writeFileSync(path.join(outDir, `${label}-preview.png`), PNG.sync.write(p)); fs.writeFileSync(path.join(outDir, `${label}-export.png`), Buffer.from(r.png, 'base64'))
  console.log(label.padEnd(28), 'preview-vs-export differing px', diffN(p, e), 'of', p.width * p.height)
}
// Slow spring so the text is mid-rotation for several frames.
for (const f of [3, 8, 14]) await both(`flip-text-f${f}`, { text: 'Same-day repairs you can trust', layer: { animation: 'flip', animationDelay: 0, motion: { stiffness: 30, damping: 40, mass: 3 }, endFrame: 150 }, frame: f })
const scenes = await page.evaluate(() => window.__scenes())
const intro = scenes.find((s) => s.category === 'full-scene')?.id ?? scenes[0].id
const base = { text: 'Same-day repairs you can trust', layer: { animation: 'none' }, durationInFrames: 90, intro }
const d0 = await page.evaluate((c) => window.__mount(c), { ...base, frame: 0 })
const introLen = d0.frames - 90
for (const off of [4, 8, 16]) await both(`flip-scene-off${off}`, { ...base, sceneTransition: { id: 'flip', durationFrames: 24, timing: 'linear' }, frame: introLen + off })
await browser.close()
