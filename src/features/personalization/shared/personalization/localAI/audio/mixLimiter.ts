/**
 * Final-mix safety limiter. The exporter adds every audible channel (narration, music, the video's own sound) and writes the sum,
 * so a boosted narration over music can pass full scale and distort. The renderer gives each channel a gain per video frame, so the
 * limiter is a per-frame master gain: it measures the real summed samples frame by frame (with every track gain, fade and duck
 * applied, exactly the numbers the player and the exporter use), and where the sum would pass the ceiling it lowers all channels by
 * the same amount, ramping in a little early and out slowly so the change is not heard as a click.
 *
 * Pure: it takes decoded samples and the mix settings, and returns the gain plan. `mixPlan.ts` does the browser decoding.
 */
import { trackGainAt, videoGainAt, type AudioMixSettings, type AudioTrack, type MixLimiterPlan } from '../../preview/audioMix'

/** Sample-peak ceiling of the mix, dBFS. Leaves ~0.5 dB below the -1 dBTP broadcast limit for the AAC encoder's overshoot. */
export const MIX_CEILING_DB = -1.5

export interface DecodedChannelSet {
  /** One array per channel (1 = mono, played to both sides; 2 = stereo). */
  channels: Float32Array[]
  sampleRate: number
}

export interface LimiterSources {
  tracks: Array<{ track: AudioTrack; audio: DecodedChannelSet }>
  /** The video's own sound, when it could be decoded. */
  video?: DecodedChannelSet
}

export interface LimiterResult {
  plan: MixLimiterPlan
  /** Largest gain reduction applied, dB (0 when the mix never reached the ceiling). */
  maxReductionDb: number
  /** Frames where the limiter was working. */
  limitedFrames: number
  /** Sample peak of the unlimited mix and of the limited mix, dBFS. */
  peakBeforeDb: number
  peakAfterDb: number
}

type MixInput = AudioMixSettings & { fps: number; durationInFrames: number }

const dbOf = (v: number) => (v > 0 ? 20 * Math.log10(v) : -Infinity)

/** Per-frame peak of the summed mix, with every channel's own gain but no limiter. */
export function framePeaks(settings: MixInput, src: LimiterSources): number[] {
  const { fps, durationInFrames: frames } = settings
  const unlimited: MixInput = { ...settings, mixLimiter: undefined }
  const peaks = new Array<number>(frames).fill(0)
  const rate = 48000
  for (let f = 0; f < frames; f++) {
    const t0 = f / fps, t1 = (f + 1) / fps
    const n0 = Math.round(t0 * rate), n1 = Math.round(t1 * rate)
    const gT = src.tracks.map(({ track }) => trackGainAt(track, f, fps, frames, settings.audioSolo, unlimited))
    const gV = src.video ? videoGainAt(unlimited, f) : 0
    if (!gV && !gT.some((g) => g > 0)) continue
    let peak = 0
    for (let n = n0; n < n1; n++) {
      const time = n / rate
      let l = 0, r = 0
      src.tracks.forEach(({ track, audio }, i) => {
        const g = gT[i]
        if (!g) return
        const idx = Math.round((time - track.start + track.trimStart) * audio.sampleRate)
        if (idx < 0 || idx >= audio.channels[0].length) return
        const a = audio.channels[0][idx], b = audio.channels[audio.channels.length > 1 ? 1 : 0][idx]
        l += g * a; r += g * b
      })
      if (gV && src.video) {
        const idx = Math.round(time * src.video.sampleRate)
        if (idx >= 0 && idx < src.video.channels[0].length) {
          l += gV * src.video.channels[0][idx]; r += gV * src.video.channels[src.video.channels.length > 1 ? 1 : 0][idx]
        }
      }
      peak = Math.max(peak, Math.abs(l), Math.abs(r))
    }
    peaks[f] = peak
  }
  return peaks
}

/**
 * Turns frame peaks into limiter gains: the reduction a frame needs, spread one frame early (lookahead) and released over several
 * frames, never raised above what any frame needs.
 */
export function limiterGains(peaks: number[], ceilingDb = MIX_CEILING_DB, releaseFrames = 6, attackFrames = 3): number[] {
  const ceil = Math.pow(10, ceilingDb / 20)
  const need = peaks.map((p) => (p > ceil ? ceil / p : 1))
  const g = need.slice()
  const relStep = 1 / Math.max(1, releaseFrames), atkStep = 1 / Math.max(1, attackFrames)
  // Backward pass: begin lowering `attackFrames` ahead of a loud frame. Forward pass: come back up gradually.
  for (let f = g.length - 2; f >= 0; f--) g[f] = Math.min(g[f], g[f + 1] + atkStep)
  for (let f = 1; f < g.length; f++) g[f] = Math.min(g[f], g[f - 1] + relStep)
  return g.map((v, f) => Math.min(v, need[f]))
}

export function planMixLimiter(settings: MixInput, src: LimiterSources, ceilingDb = MIX_CEILING_DB): LimiterResult {
  const peaks = framePeaks(settings, src)
  const gains = limiterGains(peaks, ceilingDb)
  const limited = gains.filter((g) => g < 0.9999)
  const maxPeakBefore = peaks.reduce((m, p) => Math.max(m, p), 0)
  const maxPeakAfter = peaks.reduce((m, p, f) => Math.max(m, p * gains[f]), 0)
  return {
    plan: { fps: settings.fps, gains: gains.map((g) => Math.round(g * 10000) / 10000), ceilingDb },
    maxReductionDb: limited.length ? -dbOf(Math.min(...limited)) : 0,
    limitedFrames: limited.length,
    peakBeforeDb: dbOf(maxPeakBefore),
    peakAfterDb: dbOf(maxPeakAfter),
  }
}

