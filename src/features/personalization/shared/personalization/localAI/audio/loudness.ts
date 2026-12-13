/**
 * Loudness measurement for narration and the final mix: ITU-R BS.1770-4 integrated loudness (K-weighting, 400 ms blocks at 75 %
 * overlap, absolute gate -70 LUFS, relative gate -10 LU) and EBU R128-style true peak (4x oversampled). It is the same algorithm
 * FFmpeg's `ebur128` filter and libebur128 run; `__tests__/loudness.test.ts` compares it with real `ffmpeg -af ebur128=peak=true`
 * output on fixture signals. Pure and synchronous, so it runs in a browser tab, a worker or Node.
 *
 * Channel weights: every channel counts 1.0 (mono, stereo, 5.1 front channels). Surround channels (1.41) are not used because the
 * mix is stereo at most.
 */

export const SPEECH_TARGET_LUFS = -16
/** True-peak ceiling for the narration after normalizing (dBTP). EBU R128 asks for -1 dBTP. */
export const TRUE_PEAK_CEILING_DB = -1

export interface LoudnessReading {
  /** Gated integrated loudness in LUFS, or -Infinity when the audio is silent. */
  integratedLufs: number
  /** Highest absolute sample, dBFS (-Infinity for silence). */
  samplePeakDb: number
  /** Highest inter-sample peak from 4x oversampling, dBTP. */
  truePeakDb: number
  /** Samples at or beyond full scale (|x| >= 0.9995). */
  clippedSamples: number
  /** Share (0..1) of 50 ms windows that are silent (below -60 dBFS RMS). */
  silenceRatio: number
  /** Where sound is present, seconds from the start of the measured audio: gaps under 0.3 s are bridged. */
  activity: Array<{ startSec: number; endSec: number }>
  durationSec: number
}

interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** The two BS.1770 K-weighting stages for any sample rate (coefficients as libebur128 derives them). */
export function kWeightingFilters(sampleRate: number): [Biquad, Biquad] {
  // Stage 1: high-shelf, +4 dB above ~1.7 kHz (head acoustics).
  const f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196
  const K = Math.tan(Math.PI * f0 / sampleRate)
  const Vh = Math.pow(10, G / 20)
  const Vb = Math.pow(Vh, 0.4996667741545416)
  const a0 = 1 + K / Q + K * K
  const shelf: Biquad = {
    b0: (Vh + Vb * K / Q + K * K) / a0,
    b1: 2 * (K * K - Vh) / a0,
    b2: (Vh - Vb * K / Q + K * K) / a0,
    a1: 2 * (K * K - 1) / a0,
    a2: (1 - K / Q + K * K) / a0,
  }
  // Stage 2: RLB high-pass at ~38 Hz.
  const f1 = 38.13547087602444, Q1 = 0.5003270373238773
  const K1 = Math.tan(Math.PI * f1 / sampleRate)
  const d = 1 + K1 / Q1 + K1 * K1
  const hp: Biquad = { b0: 1, b1: -2, b2: 1, a1: 2 * (K1 * K1 - 1) / d, a2: (1 - K1 / Q1 + K1 * K1) / d }
  return [shelf, hp]
}

/** Runs a biquad (direct form II transposed) over `x`, returning the filtered copy. */
function biquad(x: Float32Array, c: Biquad): Float64Array {
  const y = new Float64Array(x.length)
  let z1 = 0, z2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    const o = c.b0 * v + z1
    z1 = c.b1 * v - c.a1 * o + z2
    z2 = c.b2 * v - c.a2 * o
    y[i] = o
  }
  return y
}

const lufsFromEnergy = (z: number) => (z > 0 ? -0.691 + 10 * Math.log10(z) : -Infinity)
const db = (lin: number) => (lin > 0 ? 20 * Math.log10(lin) : -Infinity)

/** Mean-square energy of each 400 ms block (100 ms hop), summed over channels (weight 1). */
export function blockEnergies(channels: Float32Array[], sampleRate: number): number[] {
  const n = channels[0]?.length ?? 0
  const block = Math.round(0.4 * sampleRate), hop = Math.round(0.1 * sampleRate)
  if (n < block) return []
  const [shelf, hp] = kWeightingFilters(sampleRate)
  // Prefix sums of squares per channel so each block is O(channels).
  const prefixes = channels.map((ch) => {
    const f = biquad(biquad(ch, shelf) as unknown as Float32Array, hp)
    const p = new Float64Array(n + 1)
    for (let i = 0; i < n; i++) p[i + 1] = p[i] + f[i] * f[i]
    return p
  })
  const out: number[] = []
  for (let s = 0; s + block <= n; s += hop) {
    let z = 0
    for (const p of prefixes) z += (p[s + block] - p[s]) / block
    out.push(z)
  }
  return out
}

/** Gated integrated loudness from block energies (BS.1770-4 section 5.1). */
export function integratedFromBlocks(energies: number[]): number {
  const abs = energies.filter((z) => lufsFromEnergy(z) > -70)
  if (!abs.length) return -Infinity
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
  const relGate = lufsFromEnergy(mean(abs)) - 10
  const rel = abs.filter((z) => lufsFromEnergy(z) > relGate)
  return rel.length ? lufsFromEnergy(mean(rel)) : -Infinity
}

// ── True peak: 4x oversampling by windowed-sinc interpolation at the three sub-sample positions ─────────────────────────────────
const OVERSAMPLE = 4
const HALF_SPAN = 24
let kernels: Float64Array[] | null = null
/** kernels[p][k]: weight of sample (i - HALF_SPAN + 1 + k) when interpolating at i + p/OVERSAMPLE. */
function interpolationKernels(): Float64Array[] {
  if (kernels) return kernels
  kernels = Array.from({ length: OVERSAMPLE }, (_, p) => {
    const frac = p / OVERSAMPLE
    const f = new Float64Array(2 * HALF_SPAN)
    for (let k = 0; k < f.length; k++) {
      const d = frac - (k - HALF_SPAN + 1) // distance from the interpolation point to the sample, in samples
      const sinc = d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d)
      const w = 0.42 + 0.5 * Math.cos(Math.PI * d / HALF_SPAN) + 0.08 * Math.cos(2 * Math.PI * d / HALF_SPAN) // Blackman, centred
      f[k] = Math.abs(d) < HALF_SPAN ? sinc * w : 0
    }
    const sum = f.reduce((a, v) => a + v, 0) // unity gain at DC
    return f.map((v) => v / sum)
  })
  return kernels
}

/** Highest inter-sample peak (linear, absolute) of one channel. */
export function truePeakLinear(x: Float32Array): number {
  const ks = interpolationKernels()
  let peak = 0
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a }
  // Inter-sample peaks only matter near the top, so quiet stretches are skipped (keeps long files fast).
  const gate = peak * 0.4
  for (let i = 0; i < x.length - 1; i++) {
    if (Math.abs(x[i]) < gate && Math.abs(x[i + 1]) < gate) continue
    for (let p = 1; p < OVERSAMPLE; p++) {
      const f = ks[p]
      let acc = 0
      const base = i - HALF_SPAN + 1
      for (let k = 0; k < f.length; k++) {
        const j = base + k
        if (j >= 0 && j < x.length) acc += f[k] * x[j]
      }
      const a = Math.abs(acc)
      if (a > peak) peak = a
    }
  }
  return peak
}

/** Everything the panel shows for one clip: loudness, peaks, clipping, silence and where the speech is. */
export function measureLoudness(channels: Float32Array[], sampleRate: number): LoudnessReading {
  const n = channels[0]?.length ?? 0
  const empty: LoudnessReading = { integratedLufs: -Infinity, samplePeakDb: -Infinity, truePeakDb: -Infinity, clippedSamples: 0, silenceRatio: 1, activity: [], durationSec: n / Math.max(1, sampleRate) }
  if (!n || !channels.length) return empty
  let samplePeak = 0, tp = 0, clipped = 0
  for (const ch of channels) {
    for (let i = 0; i < n; i++) { const a = Math.abs(ch[i]); if (a > samplePeak) samplePeak = a; if (a >= 0.9995) clipped++ }
    tp = Math.max(tp, truePeakLinear(ch))
  }
  const win = Math.max(1, Math.round(0.05 * sampleRate))
  const levels: number[] = []
  for (let s = 0; s + win <= n; s += win) {
    let e = 0
    for (const ch of channels) for (let i = s; i < s + win; i++) e += ch[i] * ch[i]
    levels.push(db(Math.sqrt(e / (win * channels.length))))
  }
  const silent = levels.filter((l) => l < -60).length
  // Speech present: above -45 dBFS and within 32 dB of the loud parts (so a steady hiss floor is not "speech").
  const sorted = levels.filter(Number.isFinite).sort((a, b) => a - b)
  const loud = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : -Infinity
  const threshold = Math.max(-45, loud - 32)
  const raw: Array<{ startSec: number; endSec: number }> = []
  levels.forEach((l, i) => {
    if (l < threshold) return
    const startSec = (i * win) / sampleRate, endSec = ((i + 1) * win) / sampleRate
    const last = raw[raw.length - 1]
    if (last && startSec - last.endSec < 0.3) last.endSec = endSec
    else raw.push({ startSec, endSec })
  })
  return {
    integratedLufs: integratedFromBlocks(blockEnergies(channels, sampleRate)),
    samplePeakDb: db(samplePeak),
    truePeakDb: db(tp),
    clippedSamples: clipped,
    silenceRatio: levels.length ? silent / levels.length : 1,
    activity: raw.filter((a) => a.endSec - a.startSec >= 0.1),
    durationSec: n / sampleRate,
  }
}

export interface NormalizePlan {
  /** Gain to apply to the clip, dB. */
  gainDb: number
  /** Loudness the clip reaches with that gain (before the final-mix limiter). */
  expectedLufs: number
  /** True peak the clip reaches with that gain, before the final-mix limiter. */
  expectedTruePeakDb: number
  /** The peak ceiling, not the loudness target, decided the gain: the clip is peakier than the target allows. */
  limitedByPeak: boolean
  /** How far the clip's peaks pass the ceiling at this gain (dB); the final-mix limiter trims exactly this much off those peaks. */
  limiterDb: number
}

/**
 * The gain that brings a clip to `targetLufs`. Its true peak may pass `ceilingDb` by at most `limiterReachDb` (default 0): the
 * final-mix limiter trims peaks that far, so quiet, peaky speech can still reach the target. When even that is not enough the gain
 * stops there, so the clip never needs more than that much limiting, and `limitedByPeak` says the target was not reached.
 */
export function planNormalize(reading: Pick<LoudnessReading, 'integratedLufs' | 'truePeakDb'>, opts: { targetLufs?: number; ceilingDb?: number; maxGainDb?: number; limiterReachDb?: number } = {}): NormalizePlan | null {
  const target = opts.targetLufs ?? SPEECH_TARGET_LUFS, ceiling = opts.ceilingDb ?? TRUE_PEAK_CEILING_DB, maxGain = opts.maxGainDb ?? 30
  const reach = Math.max(0, opts.limiterReachDb ?? 0)
  if (!Number.isFinite(reading.integratedLufs) || !Number.isFinite(reading.truePeakDb)) return null
  const wanted = target - reading.integratedLufs
  const room = ceiling + reach - reading.truePeakDb
  const limitedByPeak = wanted > room
  const gainDb = Math.round(Math.max(-40, Math.min(maxGain, limitedByPeak ? room : wanted)) * 100) / 100
  const peak = reading.truePeakDb + gainDb
  return { gainDb, expectedLufs: reading.integratedLufs + gainDb, expectedTruePeakDb: peak, limitedByPeak, limiterDb: Math.max(0, Math.round((peak - ceiling) * 100) / 100) }
}

export const dbToGain = (d: number) => Math.pow(10, d / 20)
export const gainToDb = db
