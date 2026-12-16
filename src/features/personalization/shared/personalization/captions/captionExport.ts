/**
 * Caption files and edits that the Captions panel offers, as pure functions:
 *   - captionsToJson: lines and word times with where the timing came from (native / forced / transcribed / estimated), so an
 *     estimated timing is never passed on as verified;
 *   - bilingualCues: the original and a translation stacked in one line (the two versions share the same times);
 *   - editCueText / editCueTime: change a line's words or its start and end, keeping the times in order and the words re-timed;
 *   - captionTimingLabel: the plain-words label of the voiceover timing the captions follow.
 */
import type { CaptionCue, CaptionSettings } from '../preview/captions'
import type { SpeechTimingSource } from '../preview/audioMix'
import { retimeWords } from './captionTranslate'

export interface CaptionTimingInfo { source: SpeechTimingSource; verified: boolean; confidence?: number }

/** What the panel says about the timing: estimated is never called verified. */
export function captionTimingLabel(t: CaptionTimingInfo | null | undefined): string {
  if (!t) return 'Timing: not known (the lines were typed or made in the Caption Studio).'
  const name = { native: 'native (the voice reported it)', forced: 'forced alignment (matched to your script)', transcribed: 'transcribed (heard by Whisper)', estimated: 'estimated' }[t.source]
  return t.source === 'estimated' || !t.verified ? `Timing: ${name}. Not verified: the words may be off the voice.` : `Timing: ${name}, verified.`
}

export function captionsToJson(caps: Pick<CaptionSettings, 'cues' | 'language'>, timing?: CaptionTimingInfo | null): string {
  return JSON.stringify({
    version: 1,
    language: caps.language ?? null,
    timing: timing ? { source: timing.source, verified: !!timing.verified && timing.source !== 'estimated', confidence: timing.confidence ?? null } : { source: 'unknown', verified: false, confidence: null },
    cues: caps.cues.map((c) => ({ id: c.id, start: round(c.start), end: round(c.end), text: c.text, words: (c.words ?? []).map((w) => ({ text: w.text, start: round(w.start), end: round(w.end) })) })),
  }, null, 2)
}
const round = (n: number) => Math.round(n * 1000) / 1000

/** The shown language stacked over (or under) another stored version, line by line. Null when the two do not line up. */
export function bilingualCues(caps: CaptionSettings, otherKey: string): CaptionCue[] | null {
  const other = caps.variants?.[otherKey]?.cues
  if (!other || other.length !== caps.cues.length) return null
  return caps.cues.map((c, i) => ({ ...c, text: `${c.text}\n${other[i]!.text}`, words: undefined }))
}

/** The second line of a bilingual caption: the words of line `i` in the stored version `caps.bilingual`, and that version's language (undefined for the original). Null when it does not line up. */
export function bilingualLine(caps: CaptionSettings, i: number): { text: string; language: string | undefined } | null {
  const key = caps.bilingual
  if (!key || key === (caps.language ?? 'original')) return null
  const other = caps.variants?.[key]?.cues
  const t = other && other.length === caps.cues.length ? other[i]?.text : undefined
  return t && t.trim() ? { text: t, language: key === 'original' ? undefined : key } : null
}

const clean = (t: string) => t.replace(/\s+/g, ' ').trim()

/** New words for line `i`; its word times are shared out again inside the line's own window. An empty text is refused. */
export function editCueText(caps: CaptionSettings, i: number, text: string): CaptionSettings | null {
  const c = caps.cues[i]
  const t = clean(text).slice(0, 240)
  if (!c || !t) return null
  const words = retimeWords(t, c.start * 1000, c.end * 1000).map((w) => ({ text: w.text.trim(), start: w.fromMs / 1000, end: w.toMs / 1000 }))
  return { ...caps, cues: caps.cues.map((q, k) => (k === i ? { ...q, text: t, words } : q)) }
}

/** New start / end for line `i` (seconds): must stay in order, at least 0.1 s long and not run into the next line. Words are re-timed inside. */
export function editCueTime(caps: CaptionSettings, i: number, start: number, end: number): CaptionSettings | null {
  const c = caps.cues[i]
  if (!c || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 0.1) return null
  if (caps.cues[i - 1] && start < caps.cues[i - 1]!.end - 1e-6) return null
  if (caps.cues[i + 1] && end > caps.cues[i + 1]!.start + 1e-6) return null
  const words = retimeWords(c.text, start * 1000, end * 1000).map((w) => ({ text: w.text.trim(), start: w.fromMs / 1000, end: w.toMs / 1000 }))
  return { ...caps, cues: caps.cues.map((q, k) => (k === i ? { ...q, start, end, words } : q)) }
}
