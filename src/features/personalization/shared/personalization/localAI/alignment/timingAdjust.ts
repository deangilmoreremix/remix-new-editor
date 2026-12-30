/**
 * Adjusting narration timing: where a line is placed, natural pauses between sentences, offsets measured against what was heard, words whose
 * timing is a guess, approved timing that a re-run must not overwrite, and the warnings that say the video may not be in step.
 * Pure functions: they take the timed words (and, for pauses, the samples) and return new ones; nothing here touches the project.
 */
import type { SpeechTrackInfo } from '../../preview/audioMix'
import { sentenceTimes, type SceneBound } from './sceneMatch'

type Words = SpeechTrackInfo['words']
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '')
const r3 = (n: number) => Math.round(n * 1000) / 1000

// ── automatic narration placement ─────────────────────────────────────────────────────────────────────────────────────
export interface PlacementInput {
  /** Length of the spoken file (after any trim), seconds. */
  speechSec: number
  videoSec: number
  scenes?: readonly SceneBound[]
  /** Other voiceovers that already play. */
  windows?: ReadonlyArray<{ startSec: number; endSec: number }>
  /** Where the person asked (selection, playhead); used first when it fits. */
  preferredStartSec?: number
  /** A short breath before the first word, so a scene change is seen before the voice (default 0.3 s). */
  leadInSec?: number
  /** Gap kept after another voiceover (default 0.25 s). */
  gapSec?: number
}
export interface Placement { startSec: number; sceneId: string | null; fits: boolean; overflowSec: number; reason: string }

/** The first place the whole line fits without talking over another voiceover and without leaving the video; the best compromise, said plainly, when none does. */
export function placeNarration(p: PlacementInput): Placement {
  const lead = p.leadInSec ?? 0.3, gap = p.gapSec ?? 0.25
  const scenes = p.scenes?.length ? p.scenes : [{ id: 'video', startSec: 0, endSec: p.videoSec } as SceneBound]
  const windows = [...(p.windows ?? [])].sort((a, b) => a.startSec - b.startSec)
  const candidates: Array<{ at: number; why: string }> = []
  if (p.preferredStartSec !== undefined && Number.isFinite(p.preferredStartSec)) candidates.push({ at: Math.max(0, p.preferredStartSec), why: 'where you asked' })
  for (const s of scenes) candidates.push({ at: s.startSec + lead, why: `${s === scenes[0] ? 'just after the video starts' : `at the start of ${s.id}`}` })
  for (const w of windows) candidates.push({ at: w.endSec + gap, why: 'after the voiceover before it' })
  const clashes = (a: number) => windows.some((w) => w.startSec < a + p.speechSec && w.endSec + gap > a && a < w.endSec + gap)
  const sceneAt = (t: number) => scenes.find((s) => t >= s.startSec && t < s.endSec)?.id ?? null
  let best: (Placement & { rank: number }) | null = null
  for (const c of candidates) {
    const over = Math.max(0, c.at + p.speechSec - p.videoSec)
    const clash = clashes(c.at)
    if (!clash && over <= 0.01) return { startSec: r3(c.at), sceneId: sceneAt(c.at), fits: true, overflowSec: 0, reason: `Placed ${c.why}; it fits before the end of the video.` }
    const rank = (clash ? 1000 : 0) + over
    if (!best || rank < best.rank) best = { startSec: r3(c.at), sceneId: sceneAt(c.at), fits: false, overflowSec: r3(over), reason: clash ? `Placed ${c.why}, but it talks over another voiceover.` : `Placed ${c.why}; it runs ${over.toFixed(2)} s past the end of the video.`, rank }
  }
  const { rank: _rank, ...out } = best ?? { rank: 0, startSec: 0, sceneId: null, fits: false, overflowSec: 0, reason: 'No place found.' }
  return out
}

// ── natural pauses ────────────────────────────────────────────────────────────────────────────────────────────────────
export interface PauseOptions { /** Gap wanted after a sentence (default 0.35 s). */ sentenceSec?: number; /** Gap wanted after a comma, colon or semicolon (default 0.12 s). */ clauseSec?: number; /** Never make a gap longer than this, even if asked (default 1 s). */ maxSec?: number }
export interface PauseInsertion { /** Seconds in the original file where silence is added (the middle of the existing gap). */ atSec: number; addSec: number; afterWord: number; kind: 'sentence' | 'clause'; hadSec: number }

/** Longest run of silence (RMS under `thresholdDb`) that overlaps [from, to], looking `slackSec` either side. Returns its start and end in seconds. */
function silentRun(samples: Float32Array, rate: number, from: number, to: number, slackSec = 0.2, thresholdDb = -45): { a: number; b: number } | null {
  const win = Math.max(1, Math.round(rate * 0.01)), thr = 10 ** (thresholdDb / 20)
  const lo = Math.max(0, Math.floor((from - slackSec) * rate)), hi = Math.min(samples.length, Math.ceil((to + slackSec) * rate))
  let best: { a: number; b: number } | null = null, runStart = -1
  const close = (end: number) => { if (runStart >= 0) { const r = { a: runStart / rate, b: end / rate }; if (r.b > from - 1e-6 && r.a < to + 1e-6 && (!best || r.b - r.a > best.b - best.a)) best = r; runStart = -1 } }
  for (let i = lo; i < hi; i += win) {
    let sum = 0; const e = Math.min(hi, i + win); for (let k = i; k < e; k++) sum += samples[k] * samples[k]
    if (Math.sqrt(sum / Math.max(1, e - i)) <= thr) { if (runStart < 0) runStart = i } else close(i)
  }
  close(hi)
  return best
}

/**
 * Where silence should be added so each sentence and clause ends with a breath. A gap that is already long enough is left alone.
 * Word end times from a recogniser run into the next word, so the real gap is better read from the audio: pass the samples and the
 * silence that is really there between the two words is used (and the new silence is put in the middle of it).
 */
export function planPauses(info: Pick<SpeechTrackInfo, 'words' | 'script'>, o: PauseOptions = {}, audio?: { samples: Float32Array; sampleRate: number }): PauseInsertion[] {
  const sentenceSec = o.sentenceSec ?? 0.35, clauseSec = o.clauseSec ?? 0.12, maxSec = o.maxSec ?? 1
  const ends = new Set(sentenceTimes(info).map((s) => s.lastWord))
  const out: PauseInsertion[] = []
  info.words.forEach((w, i) => {
    const next = info.words[i + 1]
    if (!next) return
    const kind = ends.has(i + 1) ? 'sentence' : /[,;:，、；：]$/.test(w.word) ? 'clause' : null
    if (!kind) return
    const want = Math.min(maxSec, kind === 'sentence' ? sentenceSec : clauseSec)
    let had = Math.max(0, next.startSec - w.endSec), at = w.endSec + had / 2
    if (audio) {
      const run = silentRun(audio.samples, audio.sampleRate, w.endSec, next.startSec)
      had = run ? run.b - run.a : 0
      at = run ? (run.a + run.b) / 2 : (w.endSec + next.startSec) / 2
    }
    if (had >= want) return
    out.push({ atSec: r3(at), addSec: r3(want - had), afterWord: i, kind, hadSec: r3(had) })
  })
  return out
}

/** Adds the planned silence to the audio and moves every later word by what was added before it. */
export function applyPauses(samples: Float32Array, sampleRate: number, words: Words, plan: readonly PauseInsertion[]): { samples: Float32Array; words: Words; addedSec: number } {
  if (!plan.length) return { samples, words, addedSec: 0 }
  const sorted = [...plan].sort((a, b) => a.atSec - b.atSec)
  const adds = sorted.map((p) => ({ at: Math.min(samples.length, Math.max(0, Math.round(p.atSec * sampleRate))), n: Math.round(p.addSec * sampleRate) }))
  const total = adds.reduce((a, x) => a + x.n, 0)
  const out = new Float32Array(samples.length + total)
  let src = 0, dst = 0
  for (const a of adds) { out.set(samples.subarray(src, a.at), dst); dst += a.at - src; src = a.at; dst += a.n }
  out.set(samples.subarray(src), dst)
  const shift = (t: number) => t + sorted.filter((p) => p.atSec <= t).reduce((s, p) => s + p.addSec, 0)
  // a word that ends exactly where silence is inserted keeps its end (the silence follows it)
  return { samples: out, words: words.map((w) => ({ ...w, startSec: r3(shift(w.startSec)), endSec: r3(w.endSec + sorted.filter((p) => p.atSec < w.endSec).reduce((s, p) => s + p.addSec, 0)) })), addedSec: r3(total / sampleRate) }
}

// ── offset correction ─────────────────────────────────────────────────────────────────────────────────────────────────
export interface OffsetEstimate { offsetSec: number; matched: number; total: number; /** Largest difference left after the offset is removed. */ residualSec: number; /** Largest difference before it is removed. */ maxDeltaSec: number; /** Median spread of the differences: low = the whole line is simply shifted. */ spreadSec: number }

/** The constant shift between the planned word times and the times a recogniser heard them, by the median of the matched words. */
export function estimateOffset(planned: Words, heard: ReadonlyArray<{ word: string; startSec: number }>): OffsetEstimate | null {
  const used = new Array(heard.length).fill(false)
  const deltas: number[] = []
  let from = 0
  for (const p of planned) {
    const k = norm(p.word)
    if (!k) continue
    for (let j = from; j < heard.length; j++) if (!used[j] && norm(heard[j].word) === k) { deltas.push(heard[j].startSec - p.startSec); used[j] = true; from = j + 1; break }
  }
  if (deltas.length < 3) return null
  const sorted = [...deltas].sort((a, b) => a - b)
  const med = sorted[Math.floor(sorted.length / 2)]
  const dev = deltas.map((d) => Math.abs(d - med)).sort((a, b) => a - b)
  return { offsetSec: r3(med), maxDeltaSec: r3(Math.max(...deltas.map(Math.abs))), matched: deltas.length, total: planned.length, residualSec: r3(dev[dev.length - 1]), spreadSec: r3(dev[Math.floor(dev.length / 2)]) }
}

/**
 * Moves every word by `offsetSec` (never before 0). Words the person fixed by hand move with the rest, because a shifted file moves everything.
 * Returns null when the shift is under `minSec` (nothing to correct) so the caller does not touch the project.
 */
export function shiftWords(words: Words, offsetSec: number, minSec = 0.03): Words | null {
  if (Math.abs(offsetSec) < minSec) return null
  return words.map((w) => ({ ...w, startSec: r3(Math.max(0, w.startSec + offsetSec)), endSec: r3(Math.max(0, w.endSec + offsetSec)) }))
}

/** The shift of a line that was trimmed at the front: the audio starts `trimStartSec` later, so every word is that much earlier. */
export const trimOffset = (trimStartSec: number) => -Math.abs(trimStartSec)

// ── low-confidence words ──────────────────────────────────────────────────────────────────────────────────────────────
export interface LowConfidence { index: number; word: string; startSec: number; confidence: number; why: string }
export const LOW_WORD_CONFIDENCE = 0.5

/** Words whose time is a guess: the recogniser did not hear them (interpolated) or the aligner was unsure of them. Estimated timing flags every word. */
export function lowConfidenceWords(info: Pick<SpeechTrackInfo, 'words' | 'source' | 'confidence'>, threshold = LOW_WORD_CONFIDENCE): LowConfidence[] {
  if (info.source === 'estimated') return info.words.map((w, index) => ({ index, word: w.word, startSec: w.startSec, confidence: Math.min(info.confidence, 0.4), why: 'The timing is estimated, not measured.' }))
  const out: LowConfidence[] = []
  info.words.forEach((w, index) => {
    if (w.edited) return // the person set this time
    if (w.confidence !== undefined && w.confidence < threshold) out.push({ index, word: w.word, startSec: w.startSec, confidence: w.confidence, why: w.confidence <= 0.3 ? 'The recogniser did not hear this word, so its time is spread between its neighbours.' : 'The aligner was not sure of this word.' })
  })
  return out
}

// ── approved timing ───────────────────────────────────────────────────────────────────────────────────────────────────
export interface RetimeDecision { info: SpeechTrackInfo; kept: boolean; note: string }

/**
 * A new measurement of the same audio must not overwrite timing the person approved (or set by hand). A new measurement of NEW audio
 * (different words, voice, language or speed) always replaces it, because approved timing belongs to the audio it was approved on.
 */
export function retime(current: SpeechTrackInfo, measured: Pick<SpeechTrackInfo, 'source' | 'verified' | 'confidence' | 'words'>, o: { audioChanged: boolean }): RetimeDecision {
  if (!o.audioChanged && (current.approved || current.words.some((w) => w.edited))) {
    return { info: current, kept: true, note: current.approved ? 'The approved timing was kept; the new measurement was not applied. Remove the approval to measure again.' : 'Words you moved by hand were kept; the new measurement was not applied.' }
  }
  const { approved: _gone, edited: _edited, ...rest } = current
  return { info: { ...rest, source: measured.source, verified: measured.verified, confidence: measured.confidence, words: measured.words }, kept: false, note: o.audioChanged && (current.approved || current.edited) ? 'The audio changed, so the earlier approval was dropped and the new timing was applied.' : 'The new timing was applied.' }
}

// ── synchronization warnings ──────────────────────────────────────────────────────────────────────────────────────────
export type WarningSeverity = 'error' | 'warning' | 'info'
export interface SyncWarning { code: string; severity: WarningSeverity; message: string; fix: string; atSec?: number; sceneId?: string }

export interface SyncCheckInput {
  info: SpeechTrackInfo
  startSec: number
  videoSec: number
  scenes?: readonly SceneBound[]
  /** Cues from the plan: where each on-screen item was placed and the word it follows. */
  cues?: ReadonlyArray<{ layerId: string; trigger: string; startSec: number }>
  /** Where the on-screen items really start (composition seconds), to compare with their cue. */
  shownAtSec?: Readonly<Record<string, number>>
  /** Phrases that must be spoken and were not found. */
  missing?: readonly string[]
}

/** What may be out of step, in plain words, with what to do about each. Empty = nothing found. */
export function syncWarnings(i: SyncCheckInput): SyncWarning[] {
  const out: SyncWarning[] = []
  const w = i.info.words
  if (!w.length) return [{ code: 'no-words', severity: 'error', message: 'There are no timed words, so nothing can be synchronised.', fix: 'Verify the timing of the voiceover.' }]
  if (!i.info.verified || i.info.source === 'estimated') out.push({ code: 'estimated', severity: 'warning', message: 'The word timing is estimated, so captions and on-screen items are not placed by the speech.', fix: 'Verify the timing (downloads a speech recogniser).' })
  else if (i.info.confidence < 0.5) out.push({ code: 'low-confidence', severity: 'warning', message: `The timing was measured with low confidence (${i.info.confidence.toFixed(2)}).`, fix: 'Listen to the line and correct the timing by hand.' })
  const low = lowConfidenceWords(i.info).filter(() => i.info.source !== 'estimated')
  if (low.length) out.push({ code: 'guessed-words', severity: 'warning', message: `${low.length} word${low.length === 1 ? '' : 's'} (${low.slice(0, 4).map((x) => `"${x.word}"`).join(', ')}${low.length > 4 ? ', …' : ''}) could not be heard clearly, so ${low.length === 1 ? 'its time is' : 'their times are'} a guess.`, fix: 'Check the words in the word-time table and correct them by hand.', atSec: i.startSec + low[0].startSec })
  const end = i.startSec + w[w.length - 1].endSec
  if (end > i.videoSec + 0.01) out.push({ code: 'past-end', severity: 'error', message: `The speech ends at ${end.toFixed(2)} s but the video ends at ${i.videoSec.toFixed(2)} s, so the last words are cut off.`, fix: 'Extend the video, speed the line up, or shorten it.', atSec: i.videoSec })
  if (i.startSec < -0.001) out.push({ code: 'before-start', severity: 'error', message: 'The speech starts before the video does.', fix: 'Move the voiceover later.' })
  if (i.scenes?.length) {
    const sentences = sentenceTimes(i.info)
    for (const s of sentences) {
      const a = i.startSec + s.startSec, b = i.startSec + s.endSec
      for (const sc of i.scenes) {
        const inside = (t: number) => t > sc.startSec + 0.01 && t < sc.endSec - 0.01
        if (sc.locked && (inside(a) !== inside(b) || (a < sc.startSec && b > sc.endSec))) { out.push({ code: 'crosses-locked', severity: 'warning', message: `Sentence ${s.index + 1} ("${s.text.slice(0, 40)}${s.text.length > 40 ? '…' : ''}") runs across the locked boundary of ${sc.id}.`, fix: 'Move the voiceover, shorten the sentence, or unlock the scene.', atSec: a, sceneId: sc.id }); break }
      }
    }
  }
  for (const m of i.missing ?? []) out.push({ code: 'phrase-missing', severity: 'info', message: `"${m}" is never spoken, so its on-screen item was left where it was.`, fix: 'Add the words to the line, or place the item by hand.' })
  for (const c of i.cues ?? []) {
    const shown = i.shownAtSec?.[c.layerId]
    if (shown === undefined) continue
    const d = shown - c.startSec
    if (Math.abs(d) > 0.3) out.push({ code: 'cue-off', severity: 'warning', message: `${c.trigger} appears at ${shown.toFixed(2)} s but its words are spoken at ${c.startSec.toFixed(2)} s (${d > 0 ? '+' : ''}${d.toFixed(2)} s).`, fix: 'Sync the on-screen items to the speech.', atSec: shown })
  }
  return out
}
