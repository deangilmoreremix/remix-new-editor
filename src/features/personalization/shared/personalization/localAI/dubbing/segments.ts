/**
 * Speech segments of a video's own audio, for dubbing.
 *
 * Two honest steps: (1) an energy detector finds the loud stretches (adaptive threshold between the quiet floor and the loud level, so a
 * steady music bed does not count as speech unless it is as loud as the voice), (2) Whisper's word times are laid over those stretches.
 * A stretch with no words is not speech (music, effects) and is left alone; words outside every stretch widen the nearest one.
 * Neither step separates voice from music: a segment is a TIME WINDOW in which the original sound is replaced or lowered.
 */
import { energyFrames, snapToValley } from '../audio/energy'

export interface SpeechWindow { start: number; end: number }
export interface TimedWord { text: string; start: number; end: number }
export interface DubSegment {
  id: string
  start: number
  end: number
  /** What was said, in the source language (editable before translating). */
  text: string
  words: TimedWord[]
  /** 'vad' windows came from the energy detector; 'words' windows exist only because Whisper heard words there. */
  origin: 'vad' | 'words'
}

export interface VadOptions {
  /** Keep a window open this long after the level drops (bridges short dips inside a sentence). */
  hangoverSec?: number
  /** Windows closer than this are merged. */
  mergeGapSec?: number
  minSec?: number
  /** Padding added on each side so a word's soft onset or tail is inside the window. */
  padSec?: number
  /** Where between the quiet floor (0) and the loud level (1) speech starts. */
  sensitivity?: number
}

export interface VadResult { windows: SpeechWindow[]; floor: number; level: number; threshold: number }

export function detectSpeechWindows(samples: Float32Array, sampleRate: number, opts: VadOptions = {}): VadResult {
  const hang = opts.hangoverSec ?? 0.18, merge = opts.mergeGapSec ?? 0.4, minSec = opts.minSec ?? 0.25, pad = opts.padSec ?? 0.05
  const e = energyFrames(samples, sampleRate, 10, 25)
  if (!e.rms.length) return { windows: [], floor: 0, level: 0, threshold: 0 }
  const sorted = Float32Array.from(e.rms).sort()
  const floor = sorted[Math.floor(sorted.length * 0.1)]
  const level = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
  // a track with no real dynamics (silence, or a constant tone) has no speech to find
  if (level < 1e-4 || level < floor * 1.8) return { windows: [], floor, level, threshold: level }
  const threshold = floor + (level - floor) * (opts.sensitivity ?? 0.22)
  const raw: SpeechWindow[] = []
  let start = -1, last = -1
  for (let f = 0; f < e.rms.length; f++) {
    const t = f * e.hopSec
    if (e.rms[f] >= threshold) { if (start < 0) start = t; last = t } else if (start >= 0 && t - last > hang) { raw.push({ start, end: last + e.hopSec }); start = -1 }
  }
  if (start >= 0) raw.push({ start, end: last + e.hopSec })
  const total = samples.length / sampleRate
  const merged: SpeechWindow[] = []
  for (const w of raw) {
    const p = merged[merged.length - 1]
    if (p && w.start - p.end < merge) p.end = w.end; else merged.push({ ...w })
  }
  const windows = merged.filter((w) => w.end - w.start >= minSec).map((w) => ({ start: Math.max(0, w.start - pad), end: Math.min(total, w.end + pad) }))
  return { windows, floor, level, threshold }
}

/** Words from the transcriber ({text,startMs,endMs}) in seconds, empty ones dropped. */
export const wordsFromCaptions = (caps: ReadonlyArray<{ text: string; startMs: number; endMs: number }>): TimedWord[] =>
  caps.map((c) => ({ text: String(c.text ?? '').trim(), start: c.startMs / 1000, end: Math.max(c.startMs, c.endMs) / 1000 })).filter((w) => w.text)

const SENTENCE_END = /[.!?…。！？]["')\]]*$/

/**
 * Lay Whisper's words over the detected windows and cut each window into sentence-sized segments (at a long gap between words or after
 * sentence-ending punctuation once the segment is long enough). The edges come from the energy detector when it agrees with the words.
 */
export function buildSegments(windows: readonly SpeechWindow[], words: readonly TimedWord[], opts: { totalSec: number; maxSegmentSec?: number; splitGapSec?: number; samples?: Float32Array; sampleRate?: number } = { totalSec: Infinity }): DubSegment[] {
  const maxSeg = opts.maxSegmentSec ?? 9, splitGap = opts.splitGapSec ?? 0.55
  const ordered = [...words].sort((a, b) => a.start - b.start)
  // words that fall in no detected window widen the window they touch, or make a window of their own
  const wins: Array<SpeechWindow & { origin: 'vad' | 'words' }> = windows.map((w) => ({ ...w, origin: 'vad' as const }))
  for (const w of ordered) {
    const mid = (w.start + w.end) / 2
    const hit = wins.find((x) => mid >= x.start - 0.15 && mid <= x.end + 0.15)
    const near = hit ?? [...wins].reverse().find((x) => x.origin === 'words' && w.start - x.end <= 0.6 && w.start >= x.start)
    if (near) { near.start = Math.min(near.start, w.start); near.end = Math.max(near.end, w.end) } else wins.push({ start: w.start, end: w.end, origin: 'words' })
  }
  wins.sort((a, b) => a.start - b.start)
  const combined: typeof wins = []
  for (const w of wins) { const p = combined[combined.length - 1]; if (p && w.start <= p.end) { p.end = Math.max(p.end, w.end); if (w.origin === 'vad') p.origin = 'vad' } else combined.push({ ...w }) }

  const out: DubSegment[] = []
  for (const win of combined) {
    const inside = ordered.filter((w) => (w.start + w.end) / 2 >= win.start - 0.001 && (w.start + w.end) / 2 <= win.end + 0.001)
    if (!inside.length) continue // energy but nothing said: music or an effect, not speech
    let cur: TimedWord[] = []
    const flush = () => {
      if (!cur.length) return
      out.push({ id: '', start: 0, end: 0, text: cur.map((w) => w.text).join(' ').replace(/\s+([,.;:!?])/g, '$1'), words: cur, origin: win.origin })
      cur = []
    }
    inside.forEach((w, i) => {
      const prev = cur[cur.length - 1]
      const gap = prev ? w.start - prev.end : 0
      const len = prev ? w.end - cur[0].start : 0
      if (prev && (gap >= splitGap || (SENTENCE_END.test(prev.text) && len >= 2.5) || len >= maxSeg)) flush()
      cur.push(w)
      if (i === inside.length - 1) flush()
    })
  }
  // edges: the words' span, snapped to the nearest quiet point when the audio is available (Whisper tiny is late by a tenth of a second or more)
  const energy = opts.samples && opts.sampleRate ? energyFrames(opts.samples, opts.sampleRate, 5, 10) : null
  out.forEach((seg, i) => {
    let s = seg.words[0].start, en = seg.words[seg.words.length - 1].end
    if (energy) { s = snapToValley(energy, s, 0.25, 0.03); en = snapToValley(energy, en, 0.03, 0.25) }
    const prevEnd = i > 0 ? out[i - 1].end : 0
    seg.start = Math.max(prevEnd, Math.min(s, seg.words[0].start))
    seg.end = Math.min(opts.totalSec, Math.max(en, seg.words[seg.words.length - 1].end))
    if (seg.end <= seg.start) { seg.start = seg.words[0].start; seg.end = seg.words[seg.words.length - 1].end }
    seg.id = `s${i + 1}`
  })
  // a previous segment's end can overrun the next start after snapping: keep them apart
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].end) { const m = (out[i].start + out[i - 1].end) / 2; out[i - 1].end = m; out[i].start = m }
  return out
}
