// Usage: PORT=5183 CHROMIUM_PATH=... node libcodecs.mjs <outDir>
// (b) Library-animation second pass with the new codecs/containers/bitrate, through saved prefs -> exportPersonalizedVideo -> addLibraryAnimationsToVideo.
// For each case: export WITHOUT and WITH a library animation (same prefs), decode frames, count changed pixels (animation present), ffprobe codec/container/bitrate.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const outDir = process.argv[2]
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5183}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const brand = { businessName: 'Smith & Sons Plumbing', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' }
const anim = { id: 'la-1', blockId: 'lt-clean-bar', placement: 'overlay', title: 'lt-clean-bar', startFrame: 0, durationInFrames: 90, props: {} }
const cases = process.env.BUSY ? [
  ['h264-mp4-1000k', { format: 'mp4', codec: 'h264', bitrateKbps: 1000 }, 'h264', 'mov,mp4'],
  ['h264-mp4-4000k', { format: 'mp4', codec: 'h264', bitrateKbps: 4000 }, 'h264', 'mov,mp4'],
  ['av1-mkv-1000k', { format: 'mkv', codec: 'av1', bitrateKbps: 1000 }, 'av1', 'matroska'],
  ['av1-mkv-4000k', { format: 'mkv', codec: 'av1', bitrateKbps: 4000 }, 'av1', 'matroska'],
  ['vp9-webm-1000k', { format: 'webm', codec: 'vp9', bitrateKbps: 1000 }, 'vp9', 'matroska,webm'],
  ['vp9-webm-4000k', { format: 'webm', codec: 'vp9', bitrateKbps: 4000 }, 'vp9', 'matroska,webm'],
] : [
  ['av1-mkv-1500k', { format: 'mkv', codec: 'av1', bitrateKbps: 1500 }, 'av1', 'matroska'],
  ['vp9-webm-1500k', { format: 'webm', codec: 'vp9', bitrateKbps: 1500 }, 'vp9', 'matroska,webm'],
  ['h264-mp4-1500k', { format: 'mp4', codec: 'h264', bitrateKbps: 1500 }, 'h264', 'mov,mp4'],
  ['h264-mov-3000k', { format: 'mov', codec: 'h264', bitrateKbps: 3000 }, 'h264', 'mov,mp4'],
  ['vp8-webm-1500k', { format: 'webm', codec: 'vp8', bitrateKbps: 1500 }, 'vp8', 'matroska,webm'],
]
const run = async (name, prefs, withAnim) => {
  const c = { id: 'lc', aspect: '16:9', brand, videoUrl: process.env.VIDEO ?? '/fixtures/ml-ramp.mp4', patch: { durationInFrames: 90, ...(withAnim ? { libraryAnimations: [anim] } : {}) } }
  const r = await page.evaluate(([cc, p]) => window.__exportPrefs(cc, p), [c, { resolution: '720p', quality: 'default', ...prefs }])
  if (!r.ok) return { ok: false, error: r.error }
  const f = `${outDir}/${name}${withAnim ? '-anim' : '-base'}.${r.ext}`
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  return { ok: true, f, ms: r.ms, bytes: r.bytes, options: r.options }
}
const dec = (f, t, n) => { const o = `${outDir}/${n}.png`; execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', o]); const p = PNG.sync.read(fs.readFileSync(o)); fs.rmSync(o); return p }
const changed = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) n++; return n }
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,bit_rate:format=format_name,bit_rate,duration', '-of', 'json', f]).toString())
const rows = []
for (const [name, prefs, codec, fmt] of cases) {
  const base = await run(name, prefs, false), an = await run(name, prefs, true)
  if (!base.ok || !an.ok) { rows.push({ name, base: base.error, anim: an.error }); console.log('FAIL', name, base.error, an.error); continue }
  const per = [0.8, 1.6, 2.4].map((t) => changed(dec(an.f, t, `${name}-a${t}`), dec(base.f, t, `${name}-b${t}`)))
  const pa = probe(an.f), pb = probe(base.f)
  const v = pa.streams.find((s) => s.codec_type === 'video')
  const dur = Number(pa.format.duration)
  const kbps = Math.round((an.bytes * 8) / dur / 1000)
  const kbpsBase = Math.round((base.bytes * 8) / Number(pb.format.duration) / 1000)
  execFileSync('ffmpeg', ['-v', 'error', '-i', an.f, '-f', 'null', '-'])
  const row = { name, requestedKbps: prefs.bitrateKbps, codec: v.codec_name, wantCodec: codec, container: pa.format.format_name, wantFmt: fmt, size: `${v.width}x${v.height}`, hasAudio: pa.streams.some((s) => s.codec_type === 'audio'), changedPx: per, animPresent: per.every((n) => n > 2000), kbpsAnim: kbps, kbpsBase, durationAnim: dur, durationBase: Number(pb.format.duration), animOptions: an.options, decodeClean: true }
  row.pass = row.codec === codec && (row.container.includes(fmt.split(',')[0]) || row.container.includes(fmt.replace('mov,mp4','mp4'))) && row.animPresent
  rows.push(row); console.log(JSON.stringify(row))
}
fs.writeFileSync(`${outDir}/libcodecs-results.json`, JSON.stringify({ rows, errors }, null, 1))
await browser.close()
