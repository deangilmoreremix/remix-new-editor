/**
 * Before/after speech comparison helpers: map a position in the ORIGINAL audio to the same place in the PERSONALIZED audio and back.
 * A longer name pushes everything after it later, so a plain "same second" switch would land in different words. Outside a replaced window the
 * two tracks differ by a constant shift; inside one, the position is scaled across the window so you stay in the same word.
 */
import type { CompareWindow } from './personalizeSoundtrack'

export type Track = 'original' | 'personalized'

export function mapTime(t: number, windows: readonly CompareWindow[], from: Track): number {
  if (from === 'personalized') {
    let shift = 0
    for (const w of windows) {
      if (t < w.personalizedStart) return t - shift
      if (t <= w.personalizedEnd) {
        const k = w.personalizedEnd > w.personalizedStart ? (t - w.personalizedStart) / (w.personalizedEnd - w.personalizedStart) : 0
        return w.originalStart + k * (w.originalEnd - w.originalStart)
      }
      shift = w.personalizedEnd - w.originalEnd
    }
    return t - shift
  }
  let shift = 0
  for (const w of windows) {
    if (t < w.originalStart) return t + shift
    if (t <= w.originalEnd) {
      const k = w.originalEnd > w.originalStart ? (t - w.originalStart) / (w.originalEnd - w.originalStart) : 0
      return w.personalizedStart + k * (w.personalizedEnd - w.personalizedStart)
    }
    shift = w.personalizedEnd - w.originalEnd
  }
  return t + shift
}

/** Total length of the personalized audio given the original's length. */
export const personalizedDuration = (originalDuration: number, windows: readonly CompareWindow[]): number => {
  const last = windows[windows.length - 1]
  return last ? originalDuration + (last.personalizedEnd - last.originalEnd) : originalDuration
}

/** The two clips to play, one after the other, to hear one replacement before and after, with a little lead-in and tail for context. */
export function segmentClips(w: CompareWindow, context = 0.35): { original: [number, number]; personalized: [number, number] } {
  return {
    original: [Math.max(0, w.originalStart - context), w.originalEnd + context],
    personalized: [Math.max(0, w.personalizedStart - context), w.personalizedEnd + context],
  }
}
