/**
 * Suggested cuts from the transcript: filler words ("um", "uh"), a word said twice in a row, and long gaps BETWEEN words. They are
 * only offered where the captions carry per-word timing (from the Caption Studio's speech timing); for hand-typed or untimed
 * captions there is nothing reliable to cut on, so nothing is suggested. Suggestions only: nothing is cut here.
 */
import type { CaptionCue } from '../preview/captions'

export interface TranscriptCut { startMs: number; endMs: number; reason: 'filler' | 'repeat' | 'gap'; text: string }

const FILLERS = new Set(['um', 'uh', 'uhm', 'umm', 'erm', 'er', 'ah', 'hmm', 'mm', 'mhm', 'uhh', 'ahh'])
const clean = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '')

export interface CutOptions { minGapMs?: number; keepGapMs?: number; padMs?: number }

export function suggestTranscriptCuts(cues: CaptionCue[], opts: CutOptions = {}): TranscriptCut[] {
  const { minGapMs = 1000, keepGapMs = 300, padMs = 40 } = opts
  const words = cues.flatMap((c) => (c.words ?? []).map((w) => ({ text: w.text, startMs: w.start * 1000, endMs: w.end * 1000 })))
  const cuts: TranscriptCut[] = []
  words.forEach((w, i) => {
    const c = clean(w.text)
    if (FILLERS.has(c)) cuts.push({ startMs: Math.max(0, w.startMs - padMs), endMs: w.endMs + padMs, reason: 'filler', text: w.text.trim() })
    const prev = words[i - 1]
    if (prev && c && clean(prev.text) === c && !FILLERS.has(c) && w.startMs - prev.endMs < 600) cuts.push({ startMs: w.startMs, endMs: w.endMs + padMs, reason: 'repeat', text: `${w.text.trim()} (said twice)` })
    if (prev && w.startMs - prev.endMs >= minGapMs) cuts.push({ startMs: prev.endMs + keepGapMs / 2, endMs: w.startMs - keepGapMs / 2, reason: 'gap', text: `${((w.startMs - prev.endMs) / 1000).toFixed(1)} s pause` })
  })
  return cuts.filter((c) => c.endMs - c.startMs >= 80).sort((a, b) => a.startMs - b.startMs)
}

/** Whether the captions have the per-word timing these suggestions need. */
export const hasWordTiming = (cues: CaptionCue[]): boolean => cues.some((c) => (c.words?.length ?? 0) > 0)
