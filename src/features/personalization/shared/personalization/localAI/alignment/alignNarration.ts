/**
 * Aligns spoken narration with its script and builds the per-scene timing used by captions and visual cues.
 *
 * Timing sources, strongest first (each result says which one it used; estimated timing is never presented as verified):
 *   native      the speech engine reported word times itself (HeadTTS-style)
 *   transcribed a speech recogniser (Whisper) heard the generated audio; its words are matched to the script words
 *   estimated   no timing source: words are spread over the speech by length. Low confidence, flagged for review.
 */
import type { TimestampSource, WordTiming } from '../speech/SpeechProvider'
import { confidenceFor, type CaptionCue, type SceneTiming, type VisualCue } from '../speech/SpeechTimingPlan'
import { silenceBounds } from './silence'

export interface Transcriber { (samples: Float32Array, sampleRate: number, language: string): Promise<WordTiming[]> }

const seg = (s: string, lang: string): string[] => {
  const S = (Intl as unknown as { Segmenter?: new (l: string, o: object) => { segment(t: string): Iterable<{ segment: string; isWordLike?: boolean }> } }).Segmenter
  if (S) return [...new S(lang, { granularity: 'word' }).segment(s)].filter((x) => x.isWordLike).map((x) => x.segment)
  return s.split(/\s+/).filter(Boolean)
}
const norm = (w: string) => w.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '')

export interface AlignInput {
  /** Resolved script (all variables filled). */
  script: string
  language: string
  samples: Float32Array
  sampleRate: number
  /** Engine-reported words; used as-is when present. */
  nativeWords?: WordTiming[]
  transcribe?: Transcriber
}
export interface AlignResult { words: WordTiming[]; source: TimestampSource; confidence: number; matched: number; total: number; speechStartSec: number; speechEndSec: number; notes: string[] }

/** Spread words over [start,end] proportionally to their length. */
function estimate(tokens: string[], start: number, end: number): WordTiming[] {
  const weights = tokens.map((t) => Math.max(1, t.length) + 1)
  const sum = weights.reduce((a, b) => a + b, 0)
  let t = start
  return tokens.map((word, i) => { const d = ((end - start) * weights[i]) / sum; const w = { word, startSec: t, endSec: t + d }; t += d; return w })
}

/** Match script tokens to recognised tokens in order (LCS on normalized text); unmatched script words get interpolated times. */
export function matchWords(scriptTokens: string[], heard: WordTiming[], start: number, end: number): { words: WordTiming[]; matched: number } {
  const a = scriptTokens.map(norm), b = heard.map((h) => norm(h.word))
  const n = a.length, m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] && a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const hit: Array<WordTiming | null> = Array(n).fill(null)
  let i = 0, j = 0, matched = 0
  while (i < n && j < m) {
    if (a[i] && a[i] === b[j]) { hit[i] = heard[j]; matched++; i++; j++ } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++
  }
  const words: WordTiming[] = scriptTokens.map((word, k) => ({ word, startSec: hit[k]?.startSec ?? NaN, endSec: hit[k]?.endSec ?? NaN, confidence: hit[k] ? 0.9 : 0.25 }))
  for (let k = 0; k < n; k++) {
    if (!Number.isNaN(words[k].startSec)) continue
    let r = k; while (r < n && Number.isNaN(words[r].startSec)) r++
    const from = k > 0 ? words[k - 1].endSec : start, to = r < n ? words[r].startSec : end
    const part = estimate(scriptTokens.slice(k, r), from, Math.max(from, to))
    for (let q = k; q < r; q++) words[q] = { ...part[q - k], confidence: 0.25 }
    k = r - 1
  }
  return { words, matched }
}

export async function alignNarration(inp: AlignInput): Promise<AlignResult> {
  const notes: string[] = []
  const tokens = seg(inp.script, inp.language)
  const total = inp.samples.length / inp.sampleRate
  const { startSec, endSec } = silenceBounds(inp.samples, inp.sampleRate)

  if (inp.nativeWords?.length) {
    return { words: inp.nativeWords, source: 'native', confidence: confidenceFor('native'), matched: inp.nativeWords.length, total: inp.nativeWords.length, speechStartSec: startSec, speechEndSec: endSec, notes }
  }
  if (inp.transcribe) {
    try {
      const heard = await inp.transcribe(inp.samples, inp.sampleRate, inp.language)
      if (heard.length) {
        const { words, matched } = matchWords(tokens, heard, startSec, endSec)
        const frac = tokens.length ? matched / tokens.length : 0
        if (frac < 0.6) notes.push(`Only ${Math.round(frac * 100)}% of the script words were heard clearly; timing between them is interpolated.`)
        return { words, source: 'transcribed', confidence: confidenceFor('transcribed', 0.4 + 0.5 * frac), matched, total: tokens.length, speechStartSec: startSec, speechEndSec: endSec, notes }
      }
      notes.push('The recogniser heard no words; timing is estimated.')
    } catch (e) {
      notes.push(`The recogniser failed (${e instanceof Error ? e.message : 'unknown'}); timing is estimated.`)
    }
  }
  if (!inp.transcribe) notes.push('No recogniser was available; timing is estimated.')
  return { words: estimate(tokens, startSec, Math.min(endSec, total)), source: 'estimated', confidence: confidenceFor('estimated'), matched: 0, total: tokens.length, speechStartSec: startSec, speechEndSec: endSec, notes }
}

/** Caption lines from word timings: break on sentence ends, long gaps, or a word/char budget. */
export function captionCues(words: WordTiming[], opts: { maxWords?: number; maxChars?: number; gapSec?: number } = {}): CaptionCue[] {
  const maxWords = opts.maxWords ?? 7, maxChars = opts.maxChars ?? 42, gap = opts.gapSec ?? 0.7
  const cues: CaptionCue[] = []
  let cur: WordTiming[] = []
  // Neighbouring words of a voice's own timing can overlap by a few milliseconds: a caption never runs into the next one.
  const flush = () => { if (cur.length) { const startSec = cur[0].startSec, last = cues.at(-1); if (last && last.endSec > startSec) last.endSec = Math.max(last.startSec, startSec); cues.push({ text: cur.map((w) => w.word).join(' '), startSec, endSec: cur.at(-1)!.endSec }); cur = [] } }
  for (const w of words) {
    const prev = cur.at(-1)
    const chars = cur.reduce((a, x) => a + x.word.length + 1, 0) + w.word.length
    if (prev && (w.startSec - prev.endSec > gap || cur.length >= maxWords || chars > maxChars || /[.!?。！？]$/.test(prev.word))) flush()
    cur.push(w)
  }
  flush()
  return cues
}

export interface CueTrigger { trigger: string; layerId: string; /** Resolved words that introduce it, e.g. "ABC Roofing". */ phrase: string }

/** A visual layer appears when its phrase is spoken. A phrase that cannot be found is reported, never guessed. */
export function visualCues(words: WordTiming[], triggers: CueTrigger[], language: string, source: TimestampSource | null, sceneEndSec: number, leadSec = 0.08): { cues: VisualCue[]; missing: string[] } {
  const cues: VisualCue[] = [], missing: string[] = []
  const heard = words.map((w) => norm(w.word))
  for (const t of triggers) {
    const want = seg(t.phrase, language).map(norm).filter(Boolean)
    let at = -1
    for (let i = 0; i + want.length <= heard.length && at < 0; i++) if (want.every((x, k) => heard[i + k] === x)) at = i
    if (at < 0) { missing.push(t.trigger); continue }
    cues.push({ trigger: t.trigger, layerId: t.layerId, startSec: Math.max(0, words[at].startSec - leadSec), endSec: sceneEndSec, source: source ?? 'estimated' })
  }
  return { cues, missing }
}

export interface SceneInput { sceneId: string; startFrame: number; endFrame: number; fps: number; script: string; language: string; audioAssetId: string; playbackRate?: number; triggers?: CueTrigger[] }

export function buildSceneTiming(scene: SceneInput, a: AlignResult, extensionFrames = 0): SceneTiming {
  const rate = scene.playbackRate ?? 1
  const off = scene.startFrame / scene.fps
  const sh = (w: WordTiming): WordTiming => ({ ...w, startSec: off + w.startSec / rate, endSec: off + w.endSec / rate })
  const words = a.words.map(sh)
  const sceneEnd = scene.endFrame / scene.fps
  const { cues, missing } = visualCues(words, scene.triggers ?? [], scene.language, a.source, sceneEnd)
  const needsReview = [...a.notes, ...missing.map((m) => `"${m}" was not found in the spoken words, so its visual has no verified start time.`)]
  const start = off + a.speechStartSec / rate, end = off + a.speechEndSec / rate
  if (end > sceneEnd + extensionFrames / scene.fps + 1e-3) needsReview.push('Narration runs past the end of the scene.')
  return {
    sceneId: scene.sceneId, startFrame: scene.startFrame, endFrame: scene.endFrame, script: scene.script,
    speechStartSec: start, speechEndSec: end, speechDurationSec: end - start, audioAssetId: scene.audioAssetId, playbackRate: rate,
    words, timestampSource: a.source, confidence: a.confidence, captions: captionCues(words), visualCues: cues, extensionFrames, needsReview,
  }
}
