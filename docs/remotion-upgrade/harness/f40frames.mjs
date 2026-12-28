// Slice final40: export one library animation (and optionally the base without animation) and print the pixel colour at given points for a range of frames.
// Usage: PORT=.. CHROMIUM_PATH=.. node f40frames.mjs <id> <f0> <f1> x,y;x,y [keepMp4Path]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const [id, f0, f1, ptsArg, keep] = process.argv.slice(2)
const pts = ptsArg.split(';').map((s) => s.split(',').map(Number))
const W = 960, H = 540
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const pg = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await pg.goto(`http://localhost:${process.env.PORT}/ml.html`, { waitUntil: 'networkidle', timeout: 180000 }); await pg.waitForFunction(() => window.__ready === true)
const run = async (patch) => { const r = await pg.evaluate((c) => window.__exportVideo(c), { id: 'f40', aspect: '16:9', kind: 'headline', hideText: true, videoUrl: '/fixtures/ml-ramp.mp4', isImageSource: false, posterUrl: null, noDim: true, patch }); if (!r.ok) throw new Error(r.error); const f = `${process.env.TMPDIR ?? '/tmp'}/_f40.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); return f }
const anim = { id: `la-${id.replace(/\W/g, '_')}`, blockId: id, placement: 'overlay', title: id, startFrame: 0, durationInFrames: 90, props: {} }
for (const [tag, patch] of [['anim', { durationInFrames: 90, libraryAnimations: [anim] }], ['base', { durationInFrames: 90 }]]) {
  const f = await run(patch)
  if (keep && tag === 'anim') fs.copyFileSync(f, keep)
  for (let fr = +f0; fr <= +f1; fr++) {
    const out = `${f}.png`; execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(fr / 30), '-i', f, '-frames:v', '1', '-vf', `scale=${W}:${H}:flags=area`, out])
    const p = PNG.sync.read(fs.readFileSync(out))
    console.log(tag, 'f' + fr, pts.map(([x, y]) => `(${[0, 1, 2].map((c) => p.data[(y * W + x) * 4 + c]).join(',')})`).join(' '))
  }
  fs.rmSync(f, { force: true })
}
await browser.close(); process.exit(0)
