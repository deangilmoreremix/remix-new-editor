// Slice final34: export one library animation in a fresh export page and count the pixels that differ (strict mismatch, 5x5 blur, >90) from a reference
// PREVIEW png (e.g. evidence/.../<id>-preview-<t>.png from libverify) inside an optional crop. Usage:
//   PORT=5451 CHROMIUM_PATH=... node f34bisect.mjs <id> <t> <previewPng> [x0,y0,x1,y1] [outPng]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const [id, tArg, refPng, cropArg, outPng] = process.argv.slice(2)
const T = Number(tArg), W = 960, H = 540
const [x0, y0, x1, y1] = (cropArg ?? `0,0,${W},${H}`).split(',').map(Number)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const pg = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
if (process.env.INIT_SCRIPT) await pg.addInitScript(process.env.INIT_SCRIPT); pg.on('console', (c) => { if (process.env.CONSOLE) console.log('c:', c.text().slice(0, Number(process.env.CONSOLE) || 200)) })
await pg.goto(`http://localhost:${process.env.PORT}/ml.html`, { waitUntil: 'networkidle', timeout: 180000 }); await pg.waitForFunction(() => window.__ready === true)
const anim = { id: `la-${id.replace(/\W/g, '_')}`, blockId: id, placement: 'overlay', title: id, startFrame: 0, durationInFrames: 90, props: {} }
const t0 = Date.now()
const r = await pg.evaluate((c) => window.__exportVideo(c), { id: 'bis', aspect: '16:9', kind: 'headline', hideText: true, videoUrl: '/fixtures/ml-ramp.mp4', isImageSource: false, posterUrl: null, noDim: true, patch: { durationInFrames: 90, libraryAnimations: [anim] } })
if (!r.ok) throw new Error(r.error)
const f = `/tmp/claude-0/s/642985684886/scratchpad/_bis.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
const out = outPng ?? '/tmp/claude-0/s/642985684886/scratchpad/_bis.png'
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(T), '-i', f, '-frames:v', '1', '-vf', `scale=${W}:${H}:flags=area`, out])
const a = PNG.sync.read(fs.readFileSync(out)), b = PNG.sync.read(fs.readFileSync(refPng))
const blur = (p) => { const o = new Float32Array(W * H * 3), r = 2; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const yy = Math.min(H - 1, Math.max(0, y + dy)), xx = Math.min(W - 1, Math.max(0, x + dx)); s += p.data[(yy * W + xx) * 4 + c]; n++ } o[(y * W + x) * 3 + c] = s / n } return o }
const A = blur(a), B = blur(b); let n = 0
for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; if (Math.abs(A[i * 3] - B[i * 3]) + Math.abs(A[i * 3 + 1] - B[i * 3 + 1]) + Math.abs(A[i * 3 + 2] - B[i * 3 + 2]) > 90) n++ }
let sum = 0, cnt = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const j = (y * W + x) * 4; sum += Math.abs(a.data[j] - b.data[j]) + Math.abs(a.data[j + 1] - b.data[j + 1]) + Math.abs(a.data[j + 2] - b.data[j + 2]); cnt++ }
console.log(`mean abs diff in crop ${(sum / (cnt * 3)).toFixed(2)}`)
console.log(`${id} t=${T} mismatch px in crop [${x0},${y0},${x1},${y1}] = ${n} (export ${Date.now() - t0} ms)`)
fs.rmSync(f, { force: true }); await browser.close(); process.exit(0)
