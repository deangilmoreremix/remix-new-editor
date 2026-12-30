// Usage: PORT=<vite port> CHROMIUM_PATH=... node blurmp4.mjs <outDir> [filter]
// final15: a REAL MP4 through exportPersonalizedVideo (the production export path) with a blur-in headline; frames across the blur window are decoded with ffmpeg and
// written next to the live Player's frame at the same index (<id>@<n>-preview.png / -export.png, both 960x540). blurmp4-verify.py measures them.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir, filter] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const RED = { color: '#ff0000', width: 0.06 }
const LAT = 'Reliable comfort for every home and every season'
const MIX_AR = 'خدمات التدفئة HVAC والتبريد الموثوقة Smart Home لكل منزل في كل موسم'
const FRAMES = [0, 2, 4, 6, 8, 10, 12, 15, 20, 45]
const mk = (id, text, patch) => ({ id, aspect: '16:9', brand: { businessName: '', headline: text }, layerPatch: { ...HIDE, headline: { color: '#ffffff', x: 0.5, y: 0.5, scale: 0.075, animation: 'blur-in', ...patch } } })
const cases = [
  mk('latin-block', LAT, {}),
  mk('latin-block-outline', LAT, { typography: { outline: RED } }),
  mk('latin-char-outline', LAT, { motion: { stagger: 'char', staggerFrames: 2 }, typography: { outline: RED } }),
  mk('mixed-block', MIX_AR, {}),
  mk('mixed-word-outline', MIX_AR, { motion: { stagger: 'word', staggerFrames: 4 }, typography: { outline: RED } }),
  mk('mixed-block-outline', MIX_AR, { typography: { outline: RED } }),
]
const todo = filter ? cases.filter((c) => c.id.includes(filter)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5403}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of todo) {
  const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
  if (!r.ok) { console.log(c.id, 'EXPORT FAILED', r.reason, r.error); continue }
  const mp4 = `${outDir}/${c.id}.${r.ext}`
  fs.writeFileSync(mp4, Buffer.from(r.b64, 'base64'))
  console.log(c.id, r.ext, r.w + 'x' + r.h, r.fps + 'fps', r.frames + ' frames', r.bytes + ' bytes', r.ms + 'ms')
  // frames decoded from the video, scaled to the preview size
  const sel = FRAMES.map((n) => `eq(n\\,${n})`).join('+')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `select='${sel}',scale=960:540:flags=lanczos`, '-vsync', '0', `${outDir}/${c.id}-dec-%02d.png`])
  for (let k = 0; k < FRAMES.length; k++) fs.renameSync(`${outDir}/${c.id}-dec-${String(k + 1).padStart(2, '0')}.png`, `${outDir}/${c.id}@${FRAMES[k]}-export.png`)
  for (const f of FRAMES) {
    await page.evaluate((cc) => window.__mount(cc), { ...c, frame: f })
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700)
    const m = await page.evaluate(() => { const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const fr = player.getBoundingClientRect(); return { x: fr.left, y: fr.top, w: fr.width, h: fr.height } })
    await page.screenshot({ path: `${outDir}/${c.id}@${f}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
    report.push({ id: `${c.id}@${f}`, base: c.id, frame: f, outline: c.layerPatch.headline.typography?.outline ?? null })
  }
  fs.unlinkSync(mp4) // the MP4 itself is large; only the decoded frames are kept as evidence
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
