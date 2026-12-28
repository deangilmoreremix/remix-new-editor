/** Shot boundary detection from sampled frames: a colour-histogram change between neighbouring frames, with an adaptive threshold. */
export interface SampledFrame { t: number; width: number; height: number; data: Uint8ClampedArray }

const BINS = 8

/** A normalised 3 x 8 bin colour histogram of the frame (one pass over the pixels). */
export function histogram(f: SampledFrame): Float32Array {
  const h = new Float32Array(BINS * 3)
  const n = f.width * f.height
  for (let i = 0; i < n; i++) {
    h[(f.data[i * 4] * BINS) >> 8]++
    h[BINS + ((f.data[i * 4 + 1] * BINS) >> 8)]++
    h[2 * BINS + ((f.data[i * 4 + 2] * BINS) >> 8)]++
  }
  for (let i = 0; i < h.length; i++) h[i] /= n
  return h
}

/** Half the L1 distance averaged over the three channels: 0 identical, 1 completely different. */
export function histogramDistance(a: Float32Array, b: Float32Array): number {
  let d = 0
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i])
  return d / 6
}

export interface Shot { index: number; startSec: number; endSec: number; /** time of the sampled frame nearest the middle */ keyFrameSec: number; /** how sure the opening boundary is, 0..1 (1 for the first shot) */ confidence: number }

/**
 * @param minShotSec shots shorter than this are merged into their neighbour (flashes, compression glitches)
 * @param threshold  distance that counts as a cut; by default adaptive: the median plus 5 median-absolute-deviations of the distances, never below 0.15
 */
export function detectShots(frames: readonly SampledFrame[], durationSec: number, opts: { minShotSec?: number; threshold?: number } = {}): Shot[] {
  if (!frames.length) return [{ index: 0, startSec: 0, endSec: durationSec, keyFrameSec: durationSec / 2, confidence: 1 }]
  const hist = frames.map(histogram)
  const dist = hist.slice(1).map((h, i) => histogramDistance(hist[i], h))
  // robust to a few real cuts among many near-identical frames: median plus 5 median-absolute-deviations, never below 0.15
  const median = (v: number[]) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0 }
  const med = median(dist)
  const mad = median(dist.map((d) => Math.abs(d - med)))
  const threshold = opts.threshold ?? Math.max(0.15, med + 5 * mad)
  const minShot = opts.minShotSec ?? 0.5
  const edges: Array<{ t: number; confidence: number }> = [{ t: 0, confidence: 1 }]
  dist.forEach((d, i) => { if (d >= threshold) edges.push({ t: (frames[i].t + frames[i + 1].t) / 2, confidence: Math.min(1, d / (threshold * 2)) }) })
  edges.push({ t: durationSec, confidence: 1 })
  const meanHist = (from: number, to: number) => {
    const hs = frames.map((f, i) => ({ f, i })).filter(({ f }) => f.t >= from && f.t < to).map(({ i }) => hist[i])
    if (!hs.length) return null
    const m = new Float32Array(hs[0].length)
    for (const h of hs) for (let k = 0; k < m.length; k++) m[k] += h[k] / hs.length
    return m
  }
  // Remove cuts that are not real shot changes: a shot shorter than the minimum (a flash or glitch) is absorbed, and a cut whose two sides look the same is dropped.
  for (let changed = true; changed;) {
    changed = false
    for (let i = 0; i < edges.length - 1 && !changed; i++) {
      const len = edges[i + 1].t - edges[i].t
      if (len < minShot && edges.length > 2) { edges.splice(i === 0 ? 1 : i, 1); changed = true }
    }
    for (let i = 1; i < edges.length - 1 && !changed; i++) {
      const left = meanHist(edges[i - 1].t, edges[i].t)
      const right = meanHist(edges[i].t, edges[i + 1].t)
      if (left && right && histogramDistance(left, right) < threshold) { edges.splice(i, 1); changed = true }
    }
  }
  return edges.slice(0, -1).map((e, i) => {
    const start = e.t, end = edges[i + 1].t, mid = (start + end) / 2
    const key = frames.reduce((best, f) => (Math.abs(f.t - mid) < Math.abs(best.t - mid) ? f : best), frames[0])
    return { index: i, startSec: start, endSec: end, keyFrameSec: key.t, confidence: e.confidence }
  })
}

/** Manual correction: split a shot at a time, or merge a shot into the one before it. Indices are renumbered. */
export function splitShot(shots: readonly Shot[], atSec: number): Shot[] {
  const out: Shot[] = []
  for (const s of shots) {
    if (atSec > s.startSec + 0.1 && atSec < s.endSec - 0.1) {
      out.push({ ...s, endSec: atSec, keyFrameSec: (s.startSec + atSec) / 2 }, { ...s, startSec: atSec, keyFrameSec: (atSec + s.endSec) / 2, confidence: 1 })
    } else out.push(s)
  }
  return out.map((s, index) => ({ ...s, index }))
}
export function mergeShot(shots: readonly Shot[], index: number): Shot[] {
  if (index <= 0 || index >= shots.length) return shots.map((s) => ({ ...s }))
  const out = shots.map((s) => ({ ...s }))
  out[index - 1] = { ...out[index - 1], endSec: out[index].endSec, keyFrameSec: (out[index - 1].startSec + out[index].endSec) / 2 }
  out.splice(index, 1)
  return out.map((s, i) => ({ ...s, index: i }))
}

/**
 * Sharpens cut times. `detectShots` can only say a cut lies between two coarse samples; with a few closely spaced frames around each
 * boundary the cut is where neighbouring frames differ most. Boundaries without fine frames around them are left alone.
 */
export function refineShotEdges(shots: readonly Shot[], fine: readonly SampledFrame[], windowSec: number): Shot[] {
  if (shots.length < 2 || fine.length < 2) return shots.map((s) => ({ ...s }))
  const starts = shots.map((s) => s.startSec)
  const hist = fine.map(histogram)
  for (let i = 1; i < shots.length; i++) {
    let best = -1, bestD = 0
    for (let k = 0; k + 1 < fine.length; k++) {
      const mid = (fine[k].t + fine[k + 1].t) / 2
      if (Math.abs(mid - shots[i].startSec) > windowSec) continue
      const d = histogramDistance(hist[k], hist[k + 1])
      if (d > bestD) { bestD = d; best = k }
    }
    if (best >= 0 && bestD > 0.05) starts[i] = Math.round(((fine[best].t + fine[best + 1].t) / 2) * 100) / 100
  }
  return shots.map((s, i) => {
    const startSec = starts[i], endSec = i + 1 < shots.length ? starts[i + 1] : s.endSec
    return { ...s, startSec, endSec, keyFrameSec: Math.round(((startSec + endSec) / 2) * 100) / 100 }
  })
}
