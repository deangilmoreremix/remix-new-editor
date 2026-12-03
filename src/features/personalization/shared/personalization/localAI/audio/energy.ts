/**
 * Energy helpers for splicing speech: the transcript's word times are approximate (Whisper tiny is off by a tenth of a second or more), so cuts
 * are snapped to the quietest point near the claimed boundary, pauses are measured from the audio itself, and generated speech has its
 * leading/trailing silence trimmed so its length is the length of the WORDS.
 */
export interface EnergyFrames {
  /** RMS per hop. */
  rms: Float32Array
  hopSec: number
  /** Typical loud-speech level (90th percentile of the frame RMS values), used to set "quiet". */
  level: number
}

export function energyFrames(samples: Float32Array, sampleRate: number, hopMs = 5, winMs = 10): EnergyFrames {
  const hop = Math.max(1, Math.round((hopMs / 1000) * sampleRate))
  const win = Math.max(hop, Math.round((winMs / 1000) * sampleRate))
  const n = Math.max(0, Math.floor((samples.length - win) / hop) + 1)
  const rms = new Float32Array(n)
  for (let f = 0; f < n; f++) {
    let sum = 0
    const o = f * hop
    for (let i = 0; i < win; i++) { const v = samples[o + i]; sum += v * v }
    rms[f] = Math.sqrt(sum / win)
  }
  const sorted = Float32Array.from(rms).sort()
  const level = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] : 0
  return { rms, hopSec: hop / sampleRate, level }
}

const frameAt = (e: EnergyFrames, t: number) => Math.max(0, Math.min(e.rms.length - 1, Math.round(t / e.hopSec)))

/** The time of the quietest frame in [t - backSec, t + fwdSec]; ties go to the one closest to t. */
export function snapToValley(e: EnergyFrames, t: number, backSec: number, fwdSec: number): number {
  if (!e.rms.length) return t
  const lo = frameAt(e, Math.max(0, t - backSec))
  const hi = frameAt(e, t + fwdSec)
  const here = frameAt(e, t)
  let best = here
  for (let f = lo; f <= hi; f++) {
    if (e.rms[f] < e.rms[best] - 1e-9 || (Math.abs(e.rms[f] - e.rms[best]) <= 1e-9 && Math.abs(f - here) < Math.abs(best - here))) best = f
  }
  return best * e.hopSec
}

/** Seconds of consecutive quiet frames starting at `from` and going forward (dir 1) or backward (dir -1), up to maxSec. Quiet = below `rel` x speech level. */
export function quietRun(e: EnergyFrames, from: number, dir: 1 | -1, maxSec: number, rel = 0.08): number {
  if (!e.rms.length) return 0
  const thr = e.level * rel
  let f = frameAt(e, from)
  const limit = Math.round(maxSec / e.hopSec)
  let run = 0
  while (run < limit && f >= 0 && f < e.rms.length && e.rms[f] < thr) { run++; f += dir }
  return run * e.hopSec
}

/** Remove leading and trailing silence (below `rel` x the clip's loudest frame), keeping `guardMs` on each side. Returns the input if nothing is audible. */
export function trimSilence(samples: Float32Array, sampleRate: number, rel = 0.03, guardMs = 15): Float32Array {
  const e = energyFrames(samples, sampleRate, 5, 10)
  let peak = 0
  for (const v of e.rms) if (v > peak) peak = v
  if (peak <= 0) return samples
  const thr = peak * rel
  let a = 0, b = e.rms.length - 1
  while (a < e.rms.length && e.rms[a] < thr) a++
  while (b > a && e.rms[b] < thr) b--
  const guard = Math.round((guardMs / 1000) * sampleRate)
  const start = Math.max(0, Math.round(a * e.hopSec * sampleRate) - guard)
  const end = Math.min(samples.length, Math.round((b * e.hopSec + 0.01) * sampleRate) + guard)
  return end > start ? samples.slice(start, end) : samples
}
