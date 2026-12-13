import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dbToGain, integratedFromBlocks, blockEnergies, measureLoudness, planNormalize } from '../loudness'
import { quantize16, sine, speechLike, wav16 } from './loudnessFixtures'

// Reference values were produced by `ffmpeg -nostats -i x.wav -af ebur128=peak=true -f null -` on the very same signals
// (see loudnessFixtures.ts). When ffmpeg is installed the tests also re-measure live, so the table cannot drift unnoticed.
const CASES: Array<{ name: string; sr: number; channels: () => Float32Array[]; ffmpegLufs: number; ffmpegPeakDb: number }> = [
  { name: 'speech 48k mono -14 dBFS peak', sr: 48000, channels: () => [quantize16(speechLike(48000, 8, 0.2))], ffmpegLufs: -29.6, ffmpegPeakDb: -14.0 },
  { name: 'speech 24k mono -6 dBFS peak', sr: 24000, channels: () => [quantize16(speechLike(24000, 8, 0.5, 3))], ffmpegLufs: -22.3, ffmpegPeakDb: -6.0 },
  { name: '1 kHz sine -20 dBFS', sr: 48000, channels: () => [quantize16(sine(48000, 5, 1000, 0.1))], ffmpegLufs: -23.0, ffmpegPeakDb: -20.0 },
  { name: 'hot speech 48k near full scale', sr: 48000, channels: () => [quantize16(speechLike(48000, 6, 0.97, 11))], ffmpegLufs: -15.4, ffmpegPeakDb: -0.2 },
  { name: 'stereo 44.1k speech', sr: 44100, channels: () => [quantize16(speechLike(44100, 6, 0.3, 1)), quantize16(speechLike(44100, 6, 0.15, 2))], ffmpegLufs: -25.2, ffmpegPeakDb: -10.5 },
]

function ffmpegReading(channels: Float32Array[], sr: number): { lufs: number; peak: number } | null {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) return null
  const dir = mkdtempSync(join(tmpdir(), 'loud-'))
  try {
    const file = join(dir, 'x.wav')
    writeFileSync(file, wav16(channels, sr))
    const r = spawnSync('ffmpeg', ['-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' })
    const tail = (r.stderr ?? '').split('Summary')[1] ?? ''
    const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(tail)?.[1]), peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(tail)?.[1])
    return Number.isFinite(lufs) ? { lufs, peak } : null
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

describe('BS.1770 loudness vs ffmpeg ebur128', () => {
  for (const c of CASES) {
    it(`${c.name}: integrated loudness and true peak agree with ffmpeg`, () => {
      const ch = c.channels()
      const r = measureLoudness(ch, c.sr)
      expect(Math.abs(r.integratedLufs - c.ffmpegLufs)).toBeLessThanOrEqual(0.1)
      expect(Math.abs(r.truePeakDb - c.ffmpegPeakDb)).toBeLessThanOrEqual(0.15)
      const live = ffmpegReading(ch, c.sr)
      if (live) {
        expect(Math.abs(r.integratedLufs - live.lufs)).toBeLessThanOrEqual(0.1)
        expect(Math.abs(r.truePeakDb - live.peak)).toBeLessThanOrEqual(0.15)
      }
    })
  }

  it('is silent-safe and gates quiet passages out', () => {
    expect(measureLoudness([new Float32Array(48000)], 48000).integratedLufs).toBe(-Infinity)
    expect(measureLoudness([], 48000).clippedSamples).toBe(0)
    // 10 s of -23 LUFS-ish tone followed by 10 s at -60 dB: the relative gate ignores the quiet half.
    const loud = sine(48000, 10, 1000, 0.1), quiet = sine(48000, 10, 1000, 0.0001)
    const both = new Float32Array(loud.length + quiet.length); both.set(loud); both.set(quiet, loud.length)
    expect(Math.abs(measureLoudness([both], 48000).integratedLufs - measureLoudness([loud], 48000).integratedLufs)).toBeLessThan(0.1)
    expect(Math.abs(integratedFromBlocks(blockEnergies([both], 48000)) - -23.0)).toBeLessThan(0.1)
  })

  it('counts clipped samples, silence, and finds where the speech is', () => {
    const sp = speechLike(48000, 10, 0.5)
    const x = new Float32Array(sp); for (let i = 1000; i < 1010; i++) x[i] = 1
    const r = measureLoudness([x], 48000)
    expect(r.clippedSamples).toBeGreaterThanOrEqual(10)
    expect(r.silenceRatio).toBeGreaterThan(0.1) // the fixture pauses 0.6 s of every 2.5 s
    expect(r.activity.length).toBeGreaterThanOrEqual(3)
    expect(r.activity[0].startSec).toBeLessThan(0.5)
    const gap = r.activity[1].startSec - r.activity[0].endSec
    expect(gap).toBeGreaterThan(0.3) // the pause is a real gap between two speech spans
  })
})

describe('mono clips are measured as the stereo export plays them', () => {
  it('a mono clip played to both sides is 3.01 LU louder than the single channel, and matches ffmpeg on the stereo file', () => {
    const x = quantize16(speechLike(48000, 6, 0.3, 5))
    const mono = measureLoudness([x], 48000), dual = measureLoudness([x, x], 48000)
    expect(dual.integratedLufs - mono.integratedLufs).toBeCloseTo(3.01, 1)
    expect(dual.truePeakDb).toBeCloseTo(mono.truePeakDb, 5)
    const live = ffmpegReading([x, x], 48000)
    if (live) expect(Math.abs(dual.integratedLufs - live.lufs)).toBeLessThanOrEqual(0.1)
  })
})

describe('planNormalize', () => {
  it('reaches -16 LUFS when the peak allows', () => {
    const p = planNormalize({ integratedLufs: -28, truePeakDb: -14 })!
    expect(p.gainDb).toBe(12)
    expect(p.limitedByPeak).toBe(false)
    expect(p.expectedTruePeakDb).toBeCloseTo(-2, 5)
  })
  it('stops at the -1 dBTP ceiling instead of clipping, and says so', () => {
    const p = planNormalize({ integratedLufs: -24, truePeakDb: -3 })!
    expect(p.limitedByPeak).toBe(true)
    expect(p.gainDb).toBe(2)
    expect(p.expectedTruePeakDb).toBeCloseTo(-1, 5)
    expect(p.expectedLufs).toBeLessThan(-16)
  })
  it('lets the limiter trim peaks by up to limiterReachDb to reach the target', () => {
    const p = planNormalize({ integratedLufs: -25.2, truePeakDb: -9.5 }, { ceilingDb: -1.5, limiterReachDb: 2 })!
    expect(p.limitedByPeak).toBe(false)
    expect(p.gainDb).toBe(9.2)
    expect(p.limiterDb).toBeCloseTo(1.2, 5)
    const q = planNormalize({ integratedLufs: -28, truePeakDb: -6 }, { ceilingDb: -1.5, limiterReachDb: 2 })!
    expect(q.limitedByPeak).toBe(true)
    expect(q.limiterDb).toBeCloseTo(2, 5)
  })
  it('can also turn a too-loud clip down, and refuses silence', () => {
    expect(planNormalize({ integratedLufs: -10, truePeakDb: -0.5 })!.gainDb).toBe(-6)
    expect(planNormalize({ integratedLufs: -Infinity, truePeakDb: -Infinity })).toBeNull()
  })
  it('applying the planned gain to real samples lands on target when measured again', () => {
    const x = quantize16(sine(48000, 8, 1000, 0.03)) // low peak-to-loudness ratio: the target is reachable
    const plan = planNormalize(measureLoudness([x], 48000))!
    const after = measureLoudness([x.map((v) => v * dbToGain(plan.gainDb))], 48000)
    expect(plan.limitedByPeak).toBe(false)
    expect(Math.abs(after.integratedLufs - -16)).toBeLessThan(0.05)
    expect(after.truePeakDb).toBeLessThanOrEqual(-1 + 0.05)
  })
  it('a peaky clip stops exactly at the -1 dBTP ceiling when measured again', () => {
    const x = quantize16(speechLike(48000, 8, 0.1)) // peak-to-loudness ~15 dB: -16 LUFS would need > -1 dBTP
    const plan = planNormalize(measureLoudness([x], 48000))!
    const after = measureLoudness([x.map((v) => v * dbToGain(plan.gainDb))], 48000)
    expect(plan.limitedByPeak).toBe(true)
    expect(Math.abs(after.truePeakDb - -1)).toBeLessThan(0.1)
    expect(after.integratedLufs).toBeLessThan(-16)
  })
})
