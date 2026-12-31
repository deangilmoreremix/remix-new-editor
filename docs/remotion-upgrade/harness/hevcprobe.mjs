// Usage: PORT=5183 CHROMIUM_PATH=... node hevcprobe.mjs <out.json> - (d) every HEVC WebCodecs config worth trying (hvc1/hev1, profiles, levels, tiers, hw modes, bitstream formats), default flags and with HEVC encoder feature flags.
import { chromium } from 'playwright'
import fs from 'node:fs'
const out = process.argv[2]
const res = {}
const strings = []
for (const fourcc of ['hvc1', 'hev1']) for (const prof of ['1', '2', '3', '4']) for (const lvl of ['L90', 'L93', 'L120', 'L123', 'L150', 'L153']) for (const tier of ['B0', 'B1']) strings.push(`${fourcc}.${prof}.6.${lvl}.${tier}`)
strings.push('hvc1.1.6.H93.B0', 'hev1.1.6.H93.B0', 'hvc1.1.4.L93.B0', 'hev1.2.4.L93.B0', 'hevc', 'h265', 'hvc1', 'hev1')
for (const [label, args] of [['default', []], ['flags', ['--enable-features=PlatformHEVCEncoderSupport,MediaFoundationH265Encoding,VaapiHEVCEncoder,VideoToolboxHEVCEncoder', '--enable-unsafe-webgpu']]]) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args })
  const page = await browser.newPage()
  await page.goto(`http://localhost:${process.env.PORT ?? 5183}/`, { waitUntil: 'networkidle' })
  res[label] = await page.evaluate(async (strs) => {
    const ok = [], tried = { n: 0 }
    const dims = [[640, 360], [1280, 720], [1920, 1080]]
    for (const codec of strs) for (const hw of ['no-preference', 'prefer-software', 'prefer-hardware']) for (const [width, height] of dims) for (const bitstream of [undefined, { format: 'hevc' }, { format: 'annexb' }]) {
      tried.n++
      try {
        const r = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 2e6, framerate: 30, hardwareAcceleration: hw, ...(bitstream ? { hevc: bitstream } : {}) })
        if (r.supported) ok.push({ codec, hw, width, height, bitstream })
      } catch (e) { /* invalid config for this string */ }
    }
    let decoders = []
    for (const codec of ['hvc1.1.6.L93.B0', 'hev1.1.6.L93.B0']) { try { const r = await VideoDecoder.isConfigSupported({ codec, codedWidth: 1280, codedHeight: 720 }); decoders.push({ codec, supported: r.supported }) } catch (e) { decoders.push({ codec, error: String(e) }) } }
    const mr = typeof MediaRecorder !== 'undefined' ? ['video/mp4;codecs=hvc1', 'video/mp4;codecs=hev1.1.6.L93.B0', 'video/webm;codecs=h265', 'video/x-matroska;codecs=hevc'].map((t) => [t, MediaRecorder.isTypeSupported(t)]) : []
    return { tried: tried.n, supportedConfigs: ok.length, sample: ok.slice(0, 5), decoders, mediaRecorder: mr, ua: navigator.userAgent }
  }, strings)
  console.log(label, JSON.stringify(res[label]))
  await browser.close()
}
fs.writeFileSync(out, JSON.stringify(res, null, 1))
