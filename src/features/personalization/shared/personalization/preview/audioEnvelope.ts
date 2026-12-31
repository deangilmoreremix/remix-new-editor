/**
 * Live preview only: the mix plan's gain as a WebAudio envelope.
 *
 * Remotion's own `volume={(frame) => ...}` is applied by React: one `gain.value = x` write per RENDERED frame. When the main thread stalls
 * (a heavy render, a long task) no frame renders, the sound goes on at the stale gain, and the whole ramp then lands as ONE step. The
 * export never has the problem (it computes every frame). Here the gain of every frame of a track's window is sampled from the same pure
 * functions the export uses (`trackGainAt`, `videoGainAt`) and handed to the audio thread as `setValueAtTime` steps (one gain held per frame, like the export), so the ramp
 * is played by the audio clock and a stalled main thread cannot collapse it. Pure and unit-tested; `LiveEnvelopeAudio.tsx` applies it.
 */

/** Gain of each composition frame in [fromFrame, toFrame] inclusive (one sample per frame, linear between them on the audio thread). */
export function sampleGainCurve(gainAt: (frame: number) => number, fromFrame: number, toFrame: number): Float32Array {
  const a = Math.floor(fromFrame), b = Math.max(a + 1, Math.ceil(toFrame))
  const out = new Float32Array(b - a + 1)
  for (let i = 0; i < out.length; i++) {
    const g = gainAt(a + i)
    out[i] = Number.isFinite(g) ? Math.max(0, g) : 0
  }
  return out
}

/** Timeline seconds that sound at audio-context time `ctxTime`, given the Player's sync anchor and rate (Remotion: `(t - anchor) * rate`). */
export function timelineSecondsAt(ctxTime: number, anchor: number, rate = 1): number {
  return (ctxTime - anchor) * rate
}

/** Audio-context time at which timeline second `sec` sounds. Inverse of `timelineSecondsAt`. */
export function contextTimeFor(sec: number, anchor: number, rate = 1): number {
  return anchor + sec / (rate > 0 ? rate : 1)
}

export interface EnvelopePlan {
  /** First frame the envelope covers: the next whole frame at or after now (never in the audio clock's past), and not before the track starts. */
  fromFrame: number
  /** Last frame it covers. */
  toFrame: number
  /** Samples, one per frame from `fromFrame`. */
  curve: Float32Array
  /** Audio-context time of `fromFrame`. */
  startTime: number
  /** Seconds the curve lasts on the audio clock. */
  duration: number
}

/**
 * The envelope from `nowSec` (timeline seconds, where the sound is now) to the end of the track's window `[startFrame, endFrame)`.
 * Null when the window has already ended. `anchor`/`rate` map timeline time to the audio clock.
 */
export function planEnvelope(args: { gainAt: (frame: number) => number; fps: number; startFrame: number; endFrame: number; nowSec: number; anchor: number; rate?: number }): EnvelopePlan | null {
  const { gainAt, fps, startFrame, endFrame, nowSec, anchor } = args
  const rate = args.rate ?? 1
  const nowFrame = nowSec * fps
  const fromFrame = Math.max(startFrame, Math.ceil(nowFrame))
  const toFrame = endFrame - 1
  if (!(fps > 0) || toFrame <= fromFrame || nowFrame >= endFrame) return null
  const curve = sampleGainCurve(gainAt, fromFrame, toFrame)
  return { fromFrame, toFrame: fromFrame + curve.length - 1, curve, startTime: contextTimeFor(fromFrame / fps, anchor, rate), duration: ((curve.length - 1) / fps) / (rate > 0 ? rate : 1) }
}

/**
 * The envelope as `setValueAtTime` steps: frame `n`'s gain is held from the audio time of frame `n` until frame `n + 1`, exactly like the export
 * (the web renderer applies one gain per frame) and like Remotion's own per-frame volume. A linear `setValueCurveAtTime` between the same samples
 * would sound half a frame early (up to 16.7 ms and ~0.5 dB on a steep duck ramp); a hold has no lag. Steps that repeat the previous value are dropped.
 */
export function holdSteps(plan: EnvelopePlan, fps: number, anchor: number, rate = 1): Array<{ time: number; value: number }> {
  const out: Array<{ time: number; value: number }> = []
  let prev = Number.NaN
  for (let i = 0; i < plan.curve.length; i++) {
    const v = plan.curve[i]
    if (v === prev) continue
    prev = v
    out.push({ time: contextTimeFor((plan.fromFrame + i) / fps, anchor, rate), value: v })
  }
  return out
}

export interface SourcePlan {
  /** Seconds from now until the source must start (> 0 when the track begins later). */
  delay: number
  /** Seconds into the file to start from. */
  offset: number
}

/**
 * Where in the file the sound is at timeline second `nowSec`, for a track that begins at `startSec`, skips `trimSec` of the file, and loops
 * over `[trimSec, fileSec]` when `loop`. Null when the file has run out (not looping) or the window has not been entered and cannot be.
 */
export function planSource(args: { nowSec: number; startSec: number; trimSec: number; fileSec: number; loop: boolean; mediaRate?: number }): SourcePlan | null {
  const { nowSec, startSec, trimSec, fileSec, loop } = args
  const mediaRate = args.mediaRate && args.mediaRate > 0 ? args.mediaRate : 1
  const playable = fileSec - trimSec
  if (!(playable > 0)) return null
  if (nowSec < startSec) return { delay: startSec - nowSec, offset: trimSec }
  const into = (nowSec - startSec) * mediaRate
  if (!loop) return into >= playable ? null : { delay: 0, offset: trimSec + into }
  return { delay: 0, offset: trimSec + (into % playable) }
}

/** Largest jump between neighbouring envelope samples: a smooth ramp keeps this small; a collapsed ramp is one big step. */
export function maxStep(values: ArrayLike<number>): number {
  let m = 0
  for (let i = 1; i < values.length; i++) m = Math.max(m, Math.abs(values[i] - values[i - 1]))
  return m
}

/** A short string that changes whenever anything the audio gain depends on changes (so the live envelope is re-sampled). */
export function mixPlanKey(s: { audioTracks?: unknown; ducking?: unknown; audioDuck?: unknown; mixLimiter?: { gains?: number[]; ceilingDb?: number }; videoVolume?: unknown; videoMuted?: unknown; videoFadeIn?: unknown; videoFadeOut?: unknown; audioSolo?: unknown; fps?: unknown; durationInFrames?: unknown }): string {
  const gains = s.mixLimiter?.gains
  return JSON.stringify([s.audioTracks, s.ducking, s.audioDuck, gains ? [gains.length, gains[0], gains[gains.length - 1], gains.reduce((a, b) => a + b, 0)] : null, s.videoVolume, s.videoMuted, s.videoFadeIn, s.videoFadeOut, s.audioSolo, s.fps, s.durationInFrames])
}
