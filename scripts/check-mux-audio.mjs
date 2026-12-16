/**
 * Real-browser check of "put the personalized speech on the video" (src/shared/personalization/localAI/audio/muxAudio.ts).
 * Makes a 4 s test video whose sound is a 440 Hz tone and a 3 s speech stand-in at 880 Hz, runs replaceVideoAudio in headless Chromium, then uses
 * ffprobe/ffmpeg to prove the picture was kept, the sound is now the new one (about 880 Hz), and the file decodes cleanly. Writes docs/personalization/evidence/mux-audio.json.
 *   node scripts/check-mux-audio.mjs
 * Needs: ffmpeg + ffprobe on PATH, the repo's esbuild, and Playwright with Chromium. Component-level evidence: the real dubbing provider is NOT called.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'

const root = resolve(new URL('..', import.meta.url).pathname)
const require = createRequire(import.meta.url)
const work = mkdtempSync(join(tmpdir(), 'mux-check-'))
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString()
sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=4:size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(work, 'src.mp4')])
sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=3', '-ar', '24000', '-ac', '1', join(work, 'speech.wav')])
const esDir = readdirSync(join(root, 'node_modules/.pnpm')).find((d) => d.startsWith('esbuild@'))
const esbuild = require(join(root, 'node_modules/.pnpm', esDir, 'node_modules/esbuild'))
esbuild.buildSync({ entryPoints: [join(root, 'src/shared/personalization/localAI/audio/muxAudio.ts')], bundle: true, format: 'iife', globalName: 'Mux', outfile: join(work, 'mux.js'), nodePaths: [join(root, 'node_modules')], logLevel: 'error' })
const { chromium } = require('playwright')
const srv = createServer((q, r) => {
  const f = join(work, q.url.split('?')[0])
  if (q.url === '/') { r.setHeader('content-type', 'text/html'); return r.end('<html><body></body></html>') }
  if (!existsSync(f)) { r.statusCode = 404; return r.end() }
  r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); r.end(readFileSync(f))
})
await new Promise((ok) => srv.listen(0, ok))
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`http://localhost:${srv.address().port}/`)
await page.addScriptTag({ url: '/mux.js' })
const out = await page.evaluate(async () => {
  try {
    const [v, a] = await Promise.all(['/src.mp4', '/speech.wav'].map((u) => fetch(u).then((r) => r.blob())))
    const t = performance.now()
    const r = await Mux.replaceVideoAudio(v, a)
    const buf = new Uint8Array(await r.blob.arrayBuffer()); let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    return { ok: true, audioCodec: r.audioCodec, reportedDurationSec: r.durationSec, bytes: buf.length, ms: Math.round(performance.now() - t), b64: btoa(s) }
  } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
})
await browser.close(); srv.close()
if (!out.ok) { console.error('mux failed in the browser:', out.error); process.exit(1) }
writeFileSync(join(work, 'out.mp4'), Buffer.from(out.b64, 'base64')); delete out.b64
const hz = (f) => {
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 })
  const a = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2)); let z = 0
  for (let i = 1; i < a.length; i++) if ((a[i - 1] < 0) !== (a[i] < 0)) z++
  return Math.round(z / 2 / (a.length / 8000))
}
const probe = JSON.parse(sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_type,width,height,duration', '-of', 'json', join(work, 'out.mp4')])).streams
const video = probe.find((s) => s.codec_type === 'video'), audio = probe.find((s) => s.codec_type === 'audio')
let decodes = true; try { sh('ffmpeg', ['-v', 'error', '-i', join(work, 'out.mp4'), '-f', 'null', '-']) } catch { decodes = false }
const evidence = {
  checkedAt: new Date().toISOString(), runtime: 'headless Chromium via Playwright (component-level; no dubbing provider was called)',
  input: { video: '320x240 H.264, 4 s, 440 Hz tone', speech: '3 s, 880 Hz, 24 kHz mono WAV' }, browser: out,
  output: { video: video && { codec: video.codec_name, width: video.width, height: video.height, durationSec: Number(video.duration) }, audio: audio && { codec: audio.codec_name, durationSec: Number(audio.duration) }, decodesCleanly: decodes, audioHz: hz(join(work, 'out.mp4')), sourceAudioHz: hz(join(work, 'src.mp4')) },
}
evidence.passed = !!(video && audio && video.codec_name === 'h264' && video.width === 320 && decodes && Math.abs(evidence.output.audioHz - 880) < 15 && Math.abs(evidence.output.sourceAudioHz - 440) < 15)
writeFileSync(join(root, 'docs/personalization/evidence/mux-audio.json'), JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify(evidence, null, 2)); process.exit(evidence.passed ? 0 : 1)
