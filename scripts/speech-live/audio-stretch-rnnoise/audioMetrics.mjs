/** Measurements used by the audio proofs: ffmpeg astats levels, a median fundamental frequency, speech span by silencedetect. */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

export const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 })
export const shErr = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 }); return String(r.stderr || '') + String(r.stdout || '') }
export const dur = (f) => Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim())

/** Mono Float32 samples of any audio/video file's sound at `rate`. */
export function readF32(file, tmpDir, rate = 48000) {
  const raw = path.join(tmpDir, `r-${Math.random().toString(36).slice(2)}.f32`)
  sh('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', raw])
  const b = fs.readFileSync(raw); fs.rmSync(raw)
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
}

/** ffmpeg astats of the whole file or of a window ("atrim=start=1:end=2"). -inf is reported as -120. */
export function astats(file, filter = '') {
  const t = shErr('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', `${filter}${filter ? ',' : ''}astats=metadata=0:reset=0`, '-f', 'null', '-'])
  const overall = t.slice(t.lastIndexOf('Overall'))
  const g = (re) => { const m = re.exec(overall); if (!m) return null; return /inf/.test(m[1]) ? -120 : Number(m[1]) }
  return { rmsDb: g(/RMS level dB: (-?inf|-?[\d.]+)/), peakDb: g(/Peak level dB: (-?inf|-?[\d.]+)/), noiseFloorDb: g(/Noise floor dB: (-?inf|-?[\d.]+)/) }
}

/** Median fundamental frequency over voiced 40 ms frames (normalized autocorrelation, 70-400 Hz). */
export function medianF0(x, sr) {
  const N = Math.round(0.04 * sr), hop = Math.round(0.01 * sr), lo = Math.floor(sr / 400), hi = Math.floor(sr / 70), f0s = []
  for (let s = 0; s + N + hi < x.length; s += hop) {
    let e0 = 0; for (let i = 0; i < N; i++) e0 += x[s + i] * x[s + i]
    if (e0 / N < 1e-4) continue
    let best = 0, bl = 0
    for (let l = lo; l <= hi; l++) { let c = 0, e1 = 0; for (let i = 0; i < N; i++) { c += x[s + i] * x[s + i + l]; e1 += x[s + i + l] * x[s + i + l] } const r = c / Math.sqrt(e0 * e1 + 1e-12); if (r > best) { best = r; bl = l } }
    if (best > 0.8) f0s.push(sr / bl)
  }
  f0s.sort((a, b) => a - b)
  return { medianHz: f0s[Math.floor(f0s.length / 2)], voicedFrames: f0s.length }
}

/**
 * Where the spoken part starts and ends: the first and last 20 ms window whose level is within `rangeDb` of the loudest window.
 * Reads the length of the speech itself, whatever silence or noise-gated gaps surround it. Samples are mono at `sr`.
 */
export function activeSpan(x, sr, rangeDb = 35) {
  const w = Math.round(0.02 * sr); const levels = []
  for (let s = 0; s + w <= x.length; s += w) { let e = 0; for (let i = 0; i < w; i++) e += x[s + i] * x[s + i]; levels.push(10 * Math.log10(e / w + 1e-12)) }
  const top = Math.max(...levels), floor = top - rangeDb
  const first = levels.findIndex((l) => l > floor), last = levels.length - 1 - [...levels].reverse().findIndex((l) => l > floor)
  return { startSec: first * w / sr, endSec: (last + 1) * w / sr, lengthSec: (last + 1 - first) * w / sr, totalSec: x.length / sr }
}
