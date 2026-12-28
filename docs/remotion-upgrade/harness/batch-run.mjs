// Usage: node batch-run.mjs <outDir> <mode> [json options]   modes: batch | cancel | preview | measure     (vite dev server on $PORT)
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, mode = 'batch', optJson = '{}'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const opts = JSON.parse(optJson)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
if (process.env.NOENC) await page.addInitScript((w) => { if (w.includes('video')) delete window.VideoEncoder; if (w.includes('audio')) delete window.AudioEncoder }, process.env.NOENC) // simulate a browser without WebCodecs encoders
await page.goto(`http://localhost:${process.env.PORT ?? 5305}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const fn = { batch: '__batch', cancel: '__batchCancel', preview: '__previewResp', measure: '__measurePerf', export: '__exportOpts', caps: '__capabilities', stills: '__stills' }[mode]
const t0 = Date.now()
const r = await page.evaluate(([f, o]) => window[f](o), [fn, opts])
const tag = opts.tag ?? `${mode}-${opts.n ?? ''}-${opts.aspect ?? '16x9'}`.replace(':', 'x')
if (r.sample) for (const s of r.sample) { fs.writeFileSync(`${outDir}/${tag}-${s.key.split('/').pop()}`, Buffer.from(s.b64, 'base64')); s.b64 = undefined; s.file = `${tag}-${s.key.split('/').pop()}` }
for (const k of ['b64', 'png', 'jpg']) if (r[k]) { const ext = k === 'b64' ? r.ext : k; fs.writeFileSync(`${outDir}/${tag}.${ext}`, Buffer.from(r[k], 'base64')); r[k] = undefined }
fs.writeFileSync(`${outDir}/${tag}.json`, JSON.stringify({ opts, seconds: (Date.now() - t0) / 1000, ...r }, null, 1))
console.log(JSON.stringify({ ...r, sample: r.sample?.map((s) => ({ file: s.file, bytes: s.bytes })) }))
await browser.close()
