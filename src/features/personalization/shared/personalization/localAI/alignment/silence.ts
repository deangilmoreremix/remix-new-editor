/** Where speech actually starts and ends in a clip (leading/trailing silence excluded), from short-window RMS. */
export function silenceBounds(samples: Float32Array, sampleRate: number, opts: { windowSec?: number; thresholdDb?: number } = {}): { startSec: number; endSec: number; silentSec: number } {
  const win = Math.max(1, Math.round(sampleRate * (opts.windowSec ?? 0.02)))
  const thr = 10 ** ((opts.thresholdDb ?? -45) / 20)
  const loud = (i: number) => { let s = 0; const e = Math.min(samples.length, i + win); for (let k = i; k < e; k++) s += samples[k] * samples[k]; return Math.sqrt(s / Math.max(1, e - i)) > thr }
  let a = 0; while (a < samples.length && !loud(a)) a += win
  let b = samples.length; while (b > a && !loud(Math.max(0, b - win))) b -= win
  const total = samples.length / sampleRate
  if (b <= a) return { startSec: 0, endSec: total, silentSec: total }
  const startSec = a / sampleRate, endSec = b / sampleRate
  return { startSec, endSec, silentSec: total - (endSec - startSec) }
}
