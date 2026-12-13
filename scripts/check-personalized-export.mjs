/**
 * Real-browser EXPORT check of a personalized video. Runs the app's own exportPersonalizedVideo (Remotion web renderer, WebCodecs) in headless Chromium on a
 * composition with a business name, headline, logo, brand colours, a brand font and a personalized-speech audio track, once with the brand font Oswald and
 * once with none, then inspects the two exported MP4 files with ffprobe/ffmpeg:
 *   - a 1920x1080 H.264 video with an AAC track whose sound is the personalized speech (880 Hz stand-in), not the source video's own 440 Hz tone
 *   - the brand accent colour is on screen (the 230 x 4 px underline, so about 900 pixels)
 *   - the headline drawn with Oswald is clearly narrower than the default font's (the brand font survived the export)
 * Saves two frames to docs/personalization/evidence/ and a JSON record.  Component-level: a fixture business and stand-in speech, not a real customer export.
 *   node scripts/check-personalized-export.mjs     (needs ffmpeg/ffprobe, vite and playwright from node_modules; about 1 minute)
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dir = join(root, 'scripts/personalized-export-check')
const require = createRequire(import.meta.url)
const sh = (c, a, o = {}) => execFileSync(c, a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...o })
const logo = ['video/personalized-gallery/public/biz/logos/brightsmile-dental.png', 'video/personalized-gallery/public/biz/dental-chair.jpg'].map((p) => join(root, p))
if (!logo.every(existsSync)) { console.error('sample logo/photo missing'); process.exit(2) }

// build the harness (assets are generated into dist/ after the build, because the build empties it)
sh(join(root, 'node_modules/.bin/vite'), ['build', '--logLevel', 'error'], { cwd: dir })
const dist = join(dir, 'dist')
sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=4:size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dist, 'src.mp4')])
sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=3', '-ar', '24000', '-ac', '1', join(dist, 'speech.wav')])
copyFileSync(logo[0], join(dist, 'logo.png')); copyFileSync(logo[1], join(dist, 'product.jpg'))

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.png': 'image/png', '.jpg': 'image/jpeg' }
const srv = createServer((q, r) => {
  let f = join(dist, decodeURIComponent(q.url.split('?')[0])); if (q.url === '/') f = join(dist, 'index.html')
  if (!existsSync(f) || statSync(f).isDirectory()) { r.statusCode = 404; return r.end() }
  const b = readFileSync(f); const rg = q.headers.range
  r.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); r.setHeader('accept-ranges', 'bytes')
  if (rg) { const m = /bytes=(\d+)-(\d*)/.exec(rg); const s = +m[1], e = m[2] ? +m[2] : b.length - 1; r.statusCode = 206; r.setHeader('content-range', `bytes ${s}-${e}/${b.length}`); r.setHeader('content-length', e - s + 1); return r.end(b.subarray(s, e + 1)) }
  r.setHeader('content-length', b.length); r.end(b)
})
await new Promise((ok) => srv.listen(0, ok))
const { chromium } = require('playwright')
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const work = join(tmpdir(), `pz-export-${Date.now()}`); mkdirSync(work, { recursive: true })
const exportOnce = async (name, opts) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.goto(`http://localhost:${srv.address().port}/`)
  await page.waitForFunction('window.ready===true', null, { timeout: 60000 })
  const res = await page.evaluate((o) => window.run(o), opts); await page.close()
  if (!res.ok) throw new Error(`${name}: export failed: ${res.error}`)
  const file = join(work, `${name}.mp4`); writeFileSync(file, Buffer.from(res.b64, 'base64')); delete res.b64
  return { file, ...res }
}
let oswald, plain
try { oswald = await exportOnce('oswald', { font: 'Oswald', weight: 700 }); plain = await exportOnce('plain', {}) } finally { await browser.close(); srv.close() }

const hz = (f) => { const p = sh('ffmpeg', ['-v', 'error', '-i', f, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']); const a = new Int16Array(p.buffer, p.byteOffset, Math.floor(p.length / 2)); let z = 0; for (let i = 1; i < a.length; i++) if ((a[i - 1] < 0) !== (a[i] < 0)) z++; return a.length ? Math.round(z / 2 / (a.length / 8000)) : 0 }
const frame = (f, t, out, vf) => sh('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', ...(vf ? ['-vf', vf] : []), out])
// width of the near-white headline text in the row band y=780..860 (the scrim keeps that band dark behind the text)
const textWidth = (f) => {
  const raw = sh('ffmpeg', ['-v', 'error', '-ss', '2.4', '-i', f, '-frames:v', '1', '-vf', 'crop=1920:80:0:780,format=gray', '-f', 'rawvideo', '-']); let lo = 1920, hi = 0
  for (let x = 0; x < 1920; x++) for (let y = 0; y < 80; y++) if (raw[y * 1920 + x] > 235) { lo = Math.min(lo, x); hi = Math.max(hi, x); break }
  return hi > lo ? hi - lo : 0
}
const accentPixels = (f) => { const raw = sh('ffmpeg', ['-v', 'error', '-ss', '2.4', '-i', f, '-frames:v', '1', '-vf', 'crop=1920:1080:0:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); let n = 0; for (let i = 0; i < raw.length; i += 3) if (Math.abs(raw[i] - 0xf2) < 24 && Math.abs(raw[i + 1] - 0xb7) < 24 && raw[i + 2] < 60) n++; return n }
const probe = (f) => JSON.parse(sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_type,width,height,duration', '-of', 'json', f]).toString()).streams
const v = probe(oswald.file).find((s) => s.codec_type === 'video'), a = probe(oswald.file).find((s) => s.codec_type === 'audio')
const ev = join(root, 'docs/personalization/evidence'); mkdirSync(ev, { recursive: true })
frame(oswald.file, 2.4, join(ev, 'export-oswald.png'), 'crop=1000:300:0:650'); frame(plain.file, 2.4, join(ev, 'export-default-font.png'), 'crop=1000:300:0:650')
const oW = textWidth(oswald.file), pW = textWidth(plain.file)
const record = {
  checkedAt: new Date().toISOString(), runtime: 'headless Chromium via Playwright; app code: exportPersonalizedVideo (Remotion web renderer). Fixture business and stand-in speech, not a customer export.',
  exports: { oswald: { bytes: oswald.bytes, ms: oswald.ms, mime: oswald.mime, warning: oswald.warning }, defaultFont: { bytes: plain.bytes, ms: plain.ms } },
  video: v && { codec: v.codec_name, width: v.width, height: v.height, durationSec: Number(v.duration) }, audio: a && { codec: a.codec_name, durationSec: Number(a.duration), measuredHz: hz(oswald.file), speechStandInHz: 880, sourceVideoOwnToneHz: 440 },
  brandAccentPixels: accentPixels(oswald.file), headlineWidthPx: { oswald: oW, defaultFont: pW },
}
record.checks = {
  h264_1080p: !!(v && v.codec_name === 'h264' && v.width === 1920 && v.height === 1080),
  speechOnTrack: !!(a && Math.abs(record.audio.measuredHz - 880) < 20),
  brandAccentVisible: record.brandAccentPixels > 600,
  brandFontSurvivedExport: oW > 200 && pW > 200 && oW < pW * 0.9,
}
record.passed = Object.values(record.checks).every(Boolean)
writeFileSync(join(ev, 'personalized-export.json'), JSON.stringify(record, null, 2) + '\n')
console.log(JSON.stringify(record, null, 2)); process.exit(record.passed ? 0 : 1)
