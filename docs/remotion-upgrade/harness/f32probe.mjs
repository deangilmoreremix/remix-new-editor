// Slice final32 probe: does an earlier export in the same (persistent) export page change a later export? Usage:
//   PORT=5442 CHROMIUM_PATH=... node f32probe.mjs <outDir> <targetId> <preludeId,preludeId,...> [t]
// Exports <targetId> in a fresh export page, then the preludes in the SAME page, then <targetId> again; prints changed-pixel counts between the two target frames
// and the FontFace list of the export runner frame after each step.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const [outDir, target, preludeArg, tArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5343, T = Number(tArg ?? 1.6)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const pg = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await pg.goto(`http://localhost:${PORT}/ml.html`, { waitUntil: 'networkidle', timeout: 180000 }); await pg.waitForFunction(() => window.__ready === true)
const anim = (id) => ({ id: `la-${id.replace(/\W/g, '_')}`, blockId: id, placement: 'overlay', title: id, startFrame: 0, durationInFrames: 90, props: {} })
const run = async (id, tag) => {
  const r = await pg.evaluate((c) => window.__exportVideo(c), { id: `p-${tag}`, aspect: '16:9', kind: 'headline', hideText: true, videoUrl: '/fixtures/ml-ramp.mp4', isImageSource: false, posterUrl: null, noDim: true, patch: { durationInFrames: 90, libraryAnimations: [anim(id)] } })
  if (!r.ok) throw new Error(`${id}: ${r.error}`)
  const f = `${outDir}/_${tag}.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); const out = `${outDir}/${tag}.png`
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(T), '-i', f, '-frames:v', '1', '-vf', 'scale=960:540:flags=area', out]); fs.rmSync(f, { force: true }); return PNG.sync.read(fs.readFileSync(out))
}
const fonts = async () => { const out = []; for (const fr of pg.frames()) { try { out.push(...await fr.evaluate(() => [...document.fonts].map((f) => `${f.family} ${f.weight} ${f.style} ${f.status}`))) } catch {} } return [...new Set(out)] }
const diff = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) n++; return n }
const first = await run(target, 'first'); console.log('fonts after first', JSON.stringify(await fonts()))
let k = 0
for (const p of (preludeArg ?? '').split(',').filter(Boolean)) { await run(p, `pre${k++}`); console.log('fonts after', p, JSON.stringify(await fonts())) }
const again = await run(target, 'again'); console.log(`${target}: changed px first vs after preludes = ${diff(first, again)}`)
await browser.close(); process.exit(0)
