/* eslint-disable */
// Real-browser smoke test: renders the personalization modal's export in headless Chromium with the real
// @remotion/web-renderer and verifies the file (codec, size, frame count, visible content) with ffprobe/ffmpeg.
//   node tests/e2e/web-render-smoke/run.cjs
// Needs: ffmpeg + ffprobe on PATH, Chromium (CHROMIUM_PATH or /opt/pw-browsers/chromium), playwright-core.
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright-core')

const ROOT = path.resolve(__dirname, '../../..')
const PORT = Number(process.env.WR_SMOKE_PORT || 3190)
const EXE = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium'
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'wr-smoke-'))
let failures = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) failures++ }

const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries',
  'stream=codec_type,codec_name,width,height,nb_read_frames', '-of', 'json', file]).toString()).streams

// Mean brightness of the middle frame, so an all-black render fails.
const meanLuma = (file, n) => {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `select=eq(n\\,${n}),scale=32:32,format=gray`,
    '-frames:v', '1', '-f', 'rawvideo', '-'])
  return raw.reduce((a, b) => a + b, 0) / raw.length
}

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/tests/e2e/web-render-smoke/index.html`)).ok) return } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('vite dev server did not start')
}

;(async () => {
  const demo = path.join(__dirname, '.demo.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-f', 'lavfi',
    '-i', 'sine=frequency=440', '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', demo])
  const vite = spawn('npx', ['vite', '--config', path.join(__dirname, 'vite.config.mjs')], { cwd: ROOT, stdio: 'ignore' })
  let browser
  try {
    await waitForServer()
    browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const warnings = []
    page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') warnings.push(m.text()) })
    await page.goto(`http://localhost:${PORT}/tests/e2e/web-render-smoke/index.html`)
    await page.waitForFunction(() => window.runExport, null, { timeout: 120000 })
    const videoUrl = `http://localhost:${PORT}/tests/e2e/web-render-smoke/.demo.mp4`
    for (const [aspect, w, h] of [['16:9', 1920, 1080], ['9:16', 1080, 1920]]) {
      const r = await page.evaluate(([a, u]) => window.runExport(a, u), [aspect, videoUrl])
      check(r.ok, `${aspect}: export succeeded${r.ok ? '' : ` (${r.reason}: ${r.error})`}`)
      if (!r.ok) continue
      const file = path.join(OUT, `out-${aspect.replace(':', 'x')}.${r.extension}`)
      fs.writeFileSync(file, Buffer.from(r.b64, 'base64'))
      const streams = probe(file)
      const v = streams.find((s) => s.codec_type === 'video')
      check(r.mime === 'video/mp4' && v?.codec_name === 'h264', `${aspect}: mp4 / h264`)
      check(v?.width === w && v?.height === h, `${aspect}: ${w}x${h} (got ${v?.width}x${v?.height})`)
      check(Number(v?.nb_read_frames) === 60, `${aspect}: 60 frames, as composed (got ${v?.nb_read_frames})`)
      check(streams.some((s) => s.codec_type === 'audio'), `${aspect}: has an audio track`)
      check(meanLuma(file, 15) > 20, `${aspect}: frame 15 is not black`)
    }
    // Forced WebM codecs (the fallback path when a browser cannot encode h264).
    for (const codec of ['vp9', 'vp8']) {
      const r = await page.evaluate(([u, c]) => window.runExport('16:9', u, c), [videoUrl, codec])
      check(r.ok, `${codec}: export succeeded${r.ok ? '' : ` (${r.reason}: ${r.error})`}`)
      if (!r.ok) continue
      const file = path.join(OUT, `out-${codec}.${r.extension}`)
      fs.writeFileSync(file, Buffer.from(r.b64, 'base64'))
      const streams = probe(file)
      const v = streams.find((s) => s.codec_type === 'video')
      check(r.mime === 'video/webm' && v?.codec_name === codec, `${codec}: webm / ${codec} (got ${r.mime} / ${v?.codec_name})`)
      check(v?.width === 1920 && v?.height === 1080, `${codec}: 1920x1080 (got ${v?.width}x${v?.height})`)
      check(Number(v?.nb_read_frames) === 60, `${codec}: 60 frames (got ${v?.nb_read_frames})`)
      check(streams.some((s) => s.codec_type === 'audio'), `${codec}: has an audio track`)
      check(meanLuma(file, 15) > 20, `${codec}: frame 15 is not black`)
    }
    // A browser without WebCodecs encoding (e.g. Firefox, older Safari) must fail cleanly with a message, not hang.
    const bare = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    await bare.addInitScript(() => { delete window.VideoEncoder; delete window.AudioEncoder })
    await bare.goto(`http://localhost:${PORT}/tests/e2e/web-render-smoke/index.html`)
    await bare.waitForFunction(() => window.runExport, null, { timeout: 120000 })
    const nb = await bare.evaluate((u) => window.runExport('16:9', u), videoUrl)
    check(nb.ok === false && /unsupported/.test(nb.reason) && !!nb.error, `no WebCodecs: fails cleanly (${nb.reason}: ${String(nb.error).slice(0, 80)})`)
    await bare.close()
    const licence = warnings.filter((t) => /licenseKey|objectFit. prop/i.test(t))
    check(licence.length === 0, `no licenseKey / objectFit console warnings${licence.length ? ': ' + licence[0] : ''}`)
  } finally {
    if (browser) await browser.close()
    vite.kill()
    fs.rmSync(demo, { force: true })
    fs.rmSync(path.join(__dirname, '.vite-cache'), { recursive: true, force: true })
  }
  console.log(failures ? `\n${failures} check(s) failed. Output: ${OUT}` : '\nAll web-render checks passed.')
  process.exit(failures ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
