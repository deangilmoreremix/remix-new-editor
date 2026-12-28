#!/usr/bin/env node
/**
 * Real-audio proof of the two audio libraries, outside the browser: a Piper voice line (a real neural TTS file) is
 *   (a) stretched 1.25x with src/lib/audio/timeStretch.js: duration ratio, pitch (median F0, autocorrelation), and Whisper hears it;
 *   (b) mixed with real generated noise (ffmpeg anoisesrc) and cleaned with src/lib/audio/noiseReduce.js: noise floor before/after with
 *       ffmpeg astats, speech level kept, Whisper hears the cleaned line.
 * Usage: node scripts/speech-live/audio-stretch-rnnoise/lib-proof.mjs <outDir> [piperModel.onnx]
 * Needs: ffmpeg, piper. The wasm and SoundTouch are the same npm packages the app bundles.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { managedDir, assertFreeMB, removeManaged } from '../tempDirs.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const [outDir, model = process.env.PIPER_MODEL] = process.argv.slice(2)
if (!outDir || !model) { console.error('usage: lib-proof.mjs <outDir> <piper model.onnx>'); process.exit(2) }
fs.mkdirSync(outDir, { recursive: true })
assertFreeMB(300, 'the audio library proof')
const tmp = managedDir('audio-proof')
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today and get a free whitening consultation.'
import { sh, dur, astats, medianF0 } from './audioMetrics.mjs'
const ff = (...a) => sh('ffmpeg', ['-y', '-v', 'error', ...a])
const readF32 = (f, rate = 48000) => { const raw = path.join(tmp, 'x.f32'); ff('-i', f, '-ac', '1', '-ar', String(rate), '-f', 'f32le', raw); const b = fs.readFileSync(raw); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }
const writeWav = (x, rate, f) => { const raw = path.join(tmp, 'w.f32'); fs.writeFileSync(raw, Buffer.from(x.buffer, x.byteOffset, x.byteLength)); ff('-f', 'f32le', '-ar', String(rate), '-ac', '1', '-i', raw, '-c:a', 'pcm_s16le', f) }

const { stretchMono } = await import(pathToFileURL(path.join(ROOT, 'src/lib/audio/timeStretch.js')).href)
const { denoiseMono48k } = await import(pathToFileURL(path.join(ROOT, 'src/lib/audio/noiseReduce.js')).href)
const report = { line: LINE, model: path.basename(model) }
try {
  // ---- the real speech --------------------------------------------------------------------------------------------------------------------
  const rawWav = path.join(tmp, 'piper.wav')
  fs.writeFileSync(path.join(tmp, 'in.txt'), LINE)
  sh('piper', ['-m', model, '-i', path.join(tmp, 'in.txt'), '-f', rawWav])
  const speech = readF32(rawWav)
  const clean = path.join(outDir, 'lib-clean__en.wav'); writeWav(speech, 48000, clean)
  report.cleanDurationSec = dur(clean)

  // ---- (a) stretch ---------------------------------------------------------------------------------------------------------------------------
  report.stretch = { rates: {} }
  const f0 = medianF0(speech, 48000)
  for (const rate of [1.1, 1.25]) {
    const y = await stretchMono(speech, rate)
    const f = path.join(outDir, `lib-stretch${rate}__en.wav`); writeWav(y, 48000, f)
    const d = dur(f)
    const fy = medianF0(y, 48000)
    report.stretch.rates[rate] = { durationSec: +d.toFixed(3), durationRatio: +(d / report.cleanDurationSec).toFixed(4), expectedRatio: +(1 / rate).toFixed(4), medianF0Hz: +fy.medianHz.toFixed(1), f0ShiftSemitones: +(12 * Math.log2(fy.medianHz / f0.medianHz)).toFixed(3), rmsDb: astats(f).rmsDb, rmsDbOriginal: astats(clean).rmsDb }
  }
  report.stretch.originalMedianF0Hz = +f0.medianHz.toFixed(1)
  // the naive alternative the app must NOT use: playing it faster by resampling moves the pitch
  const naive = path.join(tmp, 'naive.wav'); ff('-i', clean, '-af', 'asetrate=48000*1.25,aresample=48000', naive)
  report.stretch.naiveResample125 = { medianF0Hz: +medianF0(readF32(naive), 48000).medianHz.toFixed(1), note: 'asetrate 1.25x for comparison only: pitch rises about 3.9 semitones' }

  // ---- (b) noise reduction -------------------------------------------------------------------------------------------------------------
  // 1.2 s of room noise, the line, 1.2 s of room noise: the two noise-only parts are where the noise floor is read.
  const noisy = path.join(outDir, 'lib-noisy__en.wav')
  const total = report.cleanDurationSec + 2.4
  ff('-i', clean, '-f', 'lavfi', '-i', `anoisesrc=c=pink:a=0.15:s=7:r=48000:d=${total.toFixed(2)}`, '-f', 'lavfi', '-i', `sine=f=50:r=48000:d=${total.toFixed(2)}`,
    '-filter_complex', `[0:a]volume=0.5,adelay=1200|1200,apad=whole_dur=${total.toFixed(2)}[s];[1:a]volume=1[n];[2:a]volume=0.01[h];[s][n][h]amix=inputs=3:normalize=0[o]`, '-map', '[o]', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', noisy)
  const noisySamples = readF32(noisy)
  const t0 = Date.now()
  const cleaned = await denoiseMono48k(noisySamples)
  const procMs = Date.now() - t0
  const den = path.join(outDir, 'lib-denoised__en.wav'); writeWav(cleaned, 48000, den)
  const seg = (f, a, b) => astats(f, `atrim=start=${a}:end=${b}`)
  const tailStart = 1.2 + report.cleanDurationSec + 0.2
  const parts = { lead: [0.1, 1.1], tail: [tailStart, total - 0.05] }
  const speechSpan = [1.2 + 0.2, 1.2 + report.cleanDurationSec - 0.2]
  report.denoise = { processSec: +(procMs / 1000).toFixed(2), audioSec: +total.toFixed(2), realtimeFactor: +((procMs / 1000) / total).toFixed(3), segments: {} }
  for (const [name, f] of [['clean', clean], ['noisy', noisy], ['denoised', den]]) {
    const off = name === 'clean' ? 1.2 : 0
    const s = {}
    if (name !== 'clean') { for (const [k, [a, b]] of Object.entries(parts)) s[`noiseOnly_${k}_rmsDb`] = seg(f, a, b).rmsDb; s.noiseOnly_meanRmsDb = +((s.noiseOnly_lead_rmsDb + s.noiseOnly_tail_rmsDb) / 2).toFixed(2) }
    s.speech_rmsDb = seg(f, speechSpan[0] - off, speechSpan[1] - off).rmsDb
    s.wholeFile = astats(f)
    report.denoise.segments[name] = s
  }
  const sg = report.denoise.segments
  report.denoise.noiseReductionDb = +(sg.noisy.noiseOnly_meanRmsDb - sg.denoised.noiseOnly_meanRmsDb).toFixed(2)
  report.denoise.speechLevelChangeDb = +(sg.denoised.speech_rmsDb - sg.noisy.speech_rmsDb).toFixed(2)
  report.denoise.snrBeforeDb = +(sg.noisy.speech_rmsDb - sg.noisy.noiseOnly_meanRmsDb).toFixed(2)
  report.denoise.snrAfterDb = +(sg.denoised.speech_rmsDb - sg.denoised.noiseOnly_meanRmsDb).toFixed(2)
  // Noise UNDER the words (where a gate cannot hide it): the signal-to-error ratio of the speech span against the known clean line
  // (scaled 0.5 and delayed 1.2 s as it was mixed), after the best lag (+-50 ms) and the best single gain, which absorbs RNNoise's own level change.
  const ref = new Float32Array(noisySamples.length); const cs = readF32(clean); for (let i = 0; i < cs.length; i++) ref[i + 57600] = cs[i] * 0.5
  const a0 = Math.round(speechSpan[0] * 48000), a1 = Math.round(speechSpan[1] * 48000)
  const sdr = (y) => {
    let best = null
    for (let lag = -2400; lag <= 2400; lag += 1) { let c = 0, e = 0; for (let i = a0; i < a1; i += 2) { c += y[i + lag] * ref[i]; e += ref[i] * ref[i] } if (!best || c / Math.sqrt(e) > best.c) best = { lag, c: c / Math.sqrt(e), g: c / e } }
    let sig = 0, err = 0; for (let i = a0; i < a1; i++) { const r = best.g * ref[i]; sig += r * r; const d = y[i + best.lag] - r; err += d * d }
    return { snrDb: +(10 * Math.log10(sig / err)).toFixed(2), lagSamples: best.lag, gain: +best.g.toFixed(3) }
  }
  report.denoise.speechSpanSignalToError = { noisy: sdr(noisySamples), denoised: sdr(cleaned), note: 'higher is cleaner; measured only on the words, against the known clean line' }
  // the files the Whisper step reads
  fs.writeFileSync(path.join(outDir, 'lib-samples.json'), JSON.stringify({ clean__en: LINE, 'stretch1.25__en': LINE, noisy__en: LINE, denoised__en: LINE }, null, 2))
  fs.writeFileSync(path.join(outDir, 'lib-proof.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally { removeManaged(tmp) }
