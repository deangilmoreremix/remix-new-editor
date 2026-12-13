/** Ranges of the audio quieter than the threshold for at least `minSec` (interior as well as leading and trailing silence). */
export function silentRanges(samples: Float32Array, sampleRate: number, opts: { windowSec?: number; thresholdDb?: number; minSec?: number } = {}): Array<{ startSec: number; endSec: number }> {
  const win = Math.max(1, Math.round(sampleRate * (opts.windowSec ?? 0.05)))
  const thr = 10 ** ((opts.thresholdDb ?? -45) / 20)
  const minSec = opts.minSec ?? 0.4
  const out: Array<{ startSec: number; endSec: number }> = []
  let from = -1
  const close = (endIdx: number) => {
    if (from >= 0 && (endIdx - from) / sampleRate >= minSec) out.push({ startSec: from / sampleRate, endSec: endIdx / sampleRate })
    from = -1
  }
  for (let i = 0; i < samples.length; i += win) {
    let s = 0
    const e = Math.min(samples.length, i + win)
    for (let k = i; k < e; k++) s += samples[k] * samples[k]
    const quiet = Math.sqrt(s / Math.max(1, e - i)) <= thr
    if (quiet) { if (from < 0) from = i } else close(i)
  }
  close(samples.length)
  return out
}

/** The same ranges, from an RMS-per-window envelope (so a long video never needs its whole audio in memory). */
export function silentRangesFromRms(rms: ArrayLike<number>, windowSec: number, opts: { thresholdDb?: number; minSec?: number } = {}): Array<{ startSec: number; endSec: number }> {
  const thr = 10 ** ((opts.thresholdDb ?? -45) / 20)
  const minSec = opts.minSec ?? 0.4
  const out: Array<{ startSec: number; endSec: number }> = []
  let from = -1
  const close = (endIdx: number) => {
    if (from >= 0 && (endIdx - from) * windowSec >= minSec) out.push({ startSec: from * windowSec, endSec: endIdx * windowSec })
    from = -1
  }
  for (let i = 0; i < rms.length; i++) {
    if (rms[i] <= thr) { if (from < 0) from = i } else close(i)
  }
  close(rms.length)
  return out
}
