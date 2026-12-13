/**
 * Mixes spoken dub clips over the ORIGINAL audio, sample by sample.
 *
 * HONEST ABOUT WHAT THIS CAN DO: there is no source separation here. The original voice cannot be pulled out of the music. What happens is that the original
 * sound inside each detected speech window is lowered (or muted) with smooth ramps (the same `duckGainAt` curve the audio mix uses), and the dub is
 * added on top. Everything OUTSIDE the speech windows is the original, bit for bit. Music and effects INSIDE a speech window are lowered together
 * with the voice, so the bed dips while someone speaks; with "reduce" a quiet trace of the original voice stays audible. The result reports exactly how much of
 * the timeline was lowered so the person can hear and judge it.
 */
import { duckGainAt } from '../../preview/audioMix'
import { resampleLinear } from '../audio/audioReplacement'

export type OriginalVoiceMode = 'mute' | 'reduce'
export const REDUCE_DEPTH = 0.85 // about -16 dB left over inside speech windows

export interface DubPlacement {
  id: string
  /** The original speech window this clip dubs. */
  windowStart: number
  windowEnd: number
  /** Where the dub clip starts in the output (seconds). */
  startSec: number
  clip: Float32Array
  clipRate: number
}

export interface DubMixOptions {
  mode?: OriginalVoiceMode
  attackSec?: number
  releaseSec?: number
  /** Level the dub to the original speech's loudness inside the windows (clamped). */
  matchLevel?: boolean
}

export interface DubMixReport {
  mode: OriginalVoiceMode
  /** Seconds of the timeline where the original was lowered by more than 1 dB at its deepest. */
  loweredSec: number
  loweredPct: number
  /** Average drop of the original sound inside the speech windows, in dB (negative). */
  originalDropDb: number
  /** Samples outside every lowered stretch that are identical to the original. */
  untouchedPct: number
  dubGain: number
  /** The whole mix was scaled down by this factor to stay below clipping (1 = untouched). */
  safetyScale: number
  /** True when music/effects under a speech window were lowered together with the voice (always true without source separation). */
  bedLoweredWithVoice: boolean
}

export interface DubMixResult { channels: Float32Array[]; sampleRate: number; report: DubMixReport; /** Per clip: where it really ends. */ placed: Array<{ id: string; startSec: number; endSec: number }> }

const rms = (x: Float32Array, a: number, b: number): number => { let s = 0; const n = Math.max(0, b - a); for (let i = a; i < b; i++) s += x[i] * x[i]; return n ? Math.sqrt(s / n) : 0 }

export function renderDubMix(original: readonly Float32Array[], sampleRate: number, placements: readonly DubPlacement[], opts: DubMixOptions = {}): DubMixResult {
  if (!original.length) throw new Error('There is no audio to dub.')
  const mode = opts.mode ?? 'mute'
  const depth = mode === 'mute' ? 1 : REDUCE_DEPTH
  const n = original[0].length
  const total = n / sampleRate
  const attack = opts.attackSec ?? 0.06, release = opts.releaseSec ?? 0.18
  const clips = placements.map((p) => ({ p, s: resampleLinear(p.clip, p.clipRate, sampleRate) }))
  const spans = clips.map(({ p, s }) => ({ startSec: Math.max(0, Math.min(p.windowStart, p.startSec)), endSec: Math.min(total, Math.max(p.windowEnd, p.startSec + s.length / sampleRate)) })).filter((w) => w.endSec > w.startSec)

  // gain curve for the original: duckGainAt on a 1 ms grid (its frames), interpolated per sample. It never goes below 1 - 0.95, so k is rescaled to 0..1.
  const fps = 1000, frames = Math.ceil(total * fps) + 2
  const duckSettings = { fps, durationInFrames: frames, ducking: { enabled: true, depth: 0.95, attackSec: attack, releaseSec: release, windows: spans } }
  const k = new Float32Array(frames)
  for (let f = 0; f < frames; f++) k[f] = Math.min(1, Math.max(0, (1 - duckGainAt(duckSettings, f)) / 0.95))
  const gainAt = (i: number): number => { const t = (i / sampleRate) * fps, f = Math.floor(t), fr = t - f; const kk = k[f] * (1 - fr) + k[Math.min(frames - 1, f + 1)] * fr; return 1 - depth * kk }

  // level the dub to the original's own speech loudness inside the windows
  let origRms = 0, wcount = 0
  for (const w of spans) { const a = Math.round(w.startSec * sampleRate), b = Math.round(w.endSec * sampleRate); origRms += rms(original[0], a, b) * (b - a); wcount += b - a }
  origRms = wcount ? origRms / wcount : 0
  let dubRms = 0, dcount = 0
  for (const { s } of clips) { dubRms += rms(s, 0, s.length) * s.length; dcount += s.length }
  dubRms = dcount ? dubRms / dcount : 0
  const dubGain = opts.matchLevel === false || !dubRms || !origRms ? 1 : Math.min(2, Math.max(0.5, origRms / dubRms))

  const out = original.map((ch) => new Float32Array(ch.length))
  let lowered = 0, untouched = 0, sumDropNum = 0, sumDropDen = 0
  for (let i = 0; i < n; i++) {
    const g = gainAt(i)
    if (g < 0.891) lowered++ // more than 1 dB
    if (g > 0.9999) untouched++
    for (let c = 0; c < original.length; c++) out[c][i] = g > 0.9999 ? original[c][i] : original[c][i] * g
  }
  for (const w of spans) { const a = Math.round(w.startSec * sampleRate), b = Math.round(w.endSec * sampleRate); sumDropNum += rms(out[0], a, b) * (b - a); sumDropDen += rms(original[0], a, b) * (b - a) }

  const placed: DubMixResult['placed'] = []
  for (const { p, s } of clips) {
    const a = Math.round(p.startSec * sampleRate)
    const fade = Math.min(Math.round(0.008 * sampleRate), Math.floor(s.length / 2))
    for (let i = 0; i < s.length && a + i < n; i++) {
      if (a + i < 0) continue
      const f = i < fade ? (i + 1) / (fade + 1) : s.length - 1 - i < fade ? (s.length - i) / (fade + 1) : 1
      const v = s[i] * dubGain * f
      for (let c = 0; c < out.length; c++) out[c][a + i] += v
    }
    placed.push({ id: p.id, startSec: p.startSec, endSec: Math.min(total, p.startSec + s.length / sampleRate) })
  }

  let peak = 0
  for (const ch of out) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a }
  let safetyScale = 1
  if (peak > 0.98) { safetyScale = 0.98 / peak; for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= safetyScale }

  const drop = sumDropDen > 0 ? 20 * Math.log10(Math.max(1e-6, sumDropNum / sumDropDen)) : 0
  return {
    channels: out, sampleRate, placed,
    report: {
      mode, loweredSec: lowered / sampleRate, loweredPct: n ? (100 * lowered) / n : 0, originalDropDb: Number(Math.max(-60, drop).toFixed(1)),
      untouchedPct: n ? (100 * untouched) / n : 100, dubGain: Number(dubGain.toFixed(2)), safetyScale: Number(safetyScale.toFixed(3)), bedLoweredWithVoice: spans.length > 0,
    },
  }
}
