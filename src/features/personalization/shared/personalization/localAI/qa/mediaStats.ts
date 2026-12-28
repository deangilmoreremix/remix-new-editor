/**
 * Pure measurements over decoded media, used to check the file that was really exported. No predetermined results: every number
 * comes from the pixels or samples handed in.
 */

export interface FrameStat { atSec: number; label: 'start' | 'middle' | 'end'; /** mean brightness 0..255 */ luma: number; /** standard deviation of brightness */ spread: number }
export interface AudioLevels { rms: number; peak: number; clippedFraction: number; /** share of 50 ms windows whose level is effectively silent */ silentFraction: number; seconds: number }

/** Mean and spread of brightness over RGBA pixels (sampled; every `step`-th pixel). */
export function frameBrightness(rgba: Uint8ClampedArray | Uint8Array, step = 7): { luma: number; spread: number } {
  let n = 0, sum = 0, sumSq = 0
  for (let i = 0; i + 3 < rgba.length; i += 4 * step) {
    const y = 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]
    sum += y; sumSq += y * y; n++
  }
  if (!n) return { luma: 0, spread: 0 }
  const mean = sum / n
  return { luma: mean, spread: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) }
}

/** A frame that is (almost) one dark colour: black, or a fade that has not started. */
export const isBlackFrame = (f: { luma: number; spread: number }): boolean => f.luma < 10 && f.spread < 8

/** Levels over mono (or mixed-down) sample chunks in order. */
export function audioLevels(chunks: Iterable<Float32Array>, sampleRate: number): AudioLevels {
  let n = 0, sum = 0, peak = 0, clipped = 0
  let win = 0, winN = 0, windows = 0, silentWindows = 0
  const winSize = Math.max(1, Math.round(sampleRate * 0.05))
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      const v = c[i], a = Math.abs(v)
      sum += v * v; if (a > peak) peak = a; if (a >= 0.999) clipped++
      win += v * v; winN++; n++
      if (winN === winSize) { windows++; if (Math.sqrt(win / winN) < 0.002) silentWindows++; win = 0; winN = 0 }
    }
  }
  return { rms: n ? Math.sqrt(sum / n) : 0, peak, clippedFraction: n ? clipped / n : 0, silentFraction: windows ? silentWindows / windows : 1, seconds: sampleRate ? n / sampleRate : 0 }
}
