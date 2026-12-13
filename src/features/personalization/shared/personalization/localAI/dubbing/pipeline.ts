/**
 * The free, local dubbing pipeline (audio replacement; this is NOT lip sync, the speaker's mouth is not changed):
 *
 *   analyze  decode the video's audio, find the speech windows, transcribe with Whisper, detect the spoken language
 *   dubInto  for one target language: translate each segment (token-safe translator), speak it with a free local voice, fit it to its window,
 *            mix it over the original (the original voice is muted or reduced inside the windows; music outside them is untouched), write captions
 *
 * Everything that needs a browser (decoding, Whisper, the translator, the voices) is injected as `DubDeps`, so the logic is testable and every real
 * model download goes through a `confirmDownload` the caller answers from what the person approved. Segment text is never logged.
 */
import { fitNarration, type FitStep } from '../fitting/durationFit'
import { trimSilence } from '../audio/energy'
import { resampleLinear } from '../audio/audioReplacement'
import { renderDubMix, type DubMixReport, type DubPlacement, type OriginalVoiceMode } from './mix'
import { buildSegments, detectSpeechWindows, wordsFromCaptions, type DubSegment, type SpeechWindow } from './segments'
import { detectTextLanguage, dubPairStatus, languageName } from './languages'
import { toSrt, toVtt, type DubCue } from './captions'
import type { DubVoice } from './voices'

export type TranslateConfirm = (i: { sizeMB: number; provider: string; label: string }) => Promise<boolean>
export interface DecodedChannels { channels: Float32Array[]; sampleRate: number }
export interface DubDeps {
  decode(signal?: AbortSignal): Promise<DecodedChannels>
  transcribe(audio16k: Float32Array, o: { language?: string; model: string; signal?: AbortSignal; onProgress?: (p: number) => void }): Promise<{ text: string; captions: Array<{ text: string; startMs: number; endMs: number }> }>
  translate(text: string, from: string, to: string, o: { signal?: AbortSignal; confirmDownload: TranslateConfirm }): Promise<{ text: string; engine: string; warnings?: string[] }>
  speak(req: { text: string; voice: DubVoice; speed: number }, o: { signal?: AbortSignal; confirmDownload: (i: { sizeMB: number }) => Promise<boolean> }): Promise<{ samples: Float32Array; sampleRate: number }>
}

export type DubStage = { stage: 'decode' | 'detect' | 'transcribe' | 'translate' | 'speak' | 'mix' | 'done'; target?: string; index?: number; count?: number; progress?: number }

const check = (signal?: AbortSignal) => { if (signal?.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' }) }
export const downmix = (chs: readonly Float32Array[]): Float32Array => {
  if (chs.length === 1) return chs[0]
  const out = new Float32Array(chs[0].length)
  for (const c of chs) for (let i = 0; i < out.length; i++) out[i] += c[i] / chs.length
  return out
}
/** 16 kHz mono for Whisper: averages over each output sample's span first (a cheap low-pass), then interpolates. */
export function toWhisperInput(mono: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === 16000) return mono.slice()
  const ratio = sampleRate / 16000
  const win = Math.max(1, Math.round(ratio))
  let src = mono
  if (win > 1) { src = new Float32Array(mono.length); for (let i = 0; i < mono.length; i++) { let s = 0, c = 0; for (let k = -(win >> 1); k < win - (win >> 1); k++) { const v = mono[i + k]; if (v !== undefined) { s += v; c++ } } src[i] = s / c } }
  return resampleLinear(src, sampleRate, 16000)
}

export interface Analysis {
  channels: Float32Array[]
  sampleRate: number
  durationSec: number
  vadWindows: SpeechWindow[]
  segments: DubSegment[]
  /** null when it could not be told; the person then picks. */
  sourceLanguage: { lang: string; confidence: number; how: 'detected-from-transcript' | 'chosen' } | null
  notes: string[]
}

export async function analyzeVideo(deps: DubDeps, o: { whisperModel: string; language?: string; signal?: AbortSignal; onStage?: (s: DubStage) => void }): Promise<Analysis> {
  const notes: string[] = []
  o.onStage?.({ stage: 'decode' }); check(o.signal)
  const dec = await deps.decode(o.signal)
  const mono = downmix(dec.channels)
  const durationSec = mono.length / dec.sampleRate
  o.onStage?.({ stage: 'detect' }); check(o.signal)
  const vad = detectSpeechWindows(mono, dec.sampleRate)
  if (!vad.windows.length) notes.push('The energy detector found no clear speech stretch (the voice may be as quiet as the background). Whisper words are still used.')
  o.onStage?.({ stage: 'transcribe', progress: 0 })
  const heard = await deps.transcribe(toWhisperInput(mono, dec.sampleRate), { language: o.language, model: o.whisperModel, signal: o.signal, onProgress: (p) => o.onStage?.({ stage: 'transcribe', progress: p }) })
  check(o.signal)
  const words = wordsFromCaptions(heard.captions)
  if (!words.length) throw new Error('No speech was found in this video, so there is nothing to dub.')
  const segments = buildSegments(vad.windows, words, { totalSec: durationSec, samples: mono, sampleRate: dec.sampleRate })
  const ignored = vad.windows.length - segments.filter((s) => s.origin === 'vad').length
  if (ignored > 0) notes.push(`${ignored} loud stretch${ignored === 1 ? '' : 'es'} had no spoken words (music or effects) and ${ignored === 1 ? 'is' : 'are'} left exactly as they were.`)
  let sourceLanguage: Analysis['sourceLanguage'] = null
  if (o.language) sourceLanguage = { lang: o.language, confidence: 1, how: 'chosen' }
  else { const d = detectTextLanguage(heard.text || words.map((w) => w.text).join(' ')); if (d) sourceLanguage = { lang: d.lang, confidence: d.confidence, how: 'detected-from-transcript' } }
  if (!sourceLanguage) notes.push('The spoken language could not be told from the words. Pick it before translating.')
  return { channels: dec.channels, sampleRate: dec.sampleRate, durationSec, vadWindows: vad.windows, segments, sourceLanguage, notes }
}

export type SegmentStatus = 'fits' | 'sped-up' | 'extended' | 'overflow' | 'kept-original'
export interface DubbedSegment {
  id: string
  sourceText: string
  text: string
  windowStart: number
  windowEnd: number
  placedStart: number
  placedEnd: number
  clipSec: number
  speed: number
  status: SegmentStatus
  steps: FitStep[]
  /** Seconds the dub runs past the original window (0 when it fits). */
  overflowSec: number
  /** Seconds the dub starts after the original window began (pushed later by a previous long segment). */
  startDriftSec: number
  warnings: string[]
}
export interface DubResult {
  target: string
  voice: DubVoice
  mode: OriginalVoiceMode
  channels: Float32Array[]
  sampleRate: number
  segments: DubbedSegment[]
  mix: DubMixReport
  captions: { srt: string; vtt: string; cues: DubCue[] }
  translator: string
  pairNote?: string
  warnings: string[]
  /** How closely each dub sits on its original window. */
  timing: { segments: number; dubbed: number; keptOriginal: number; meanStartDriftSec: number; maxStartDriftSec: number; maxOverflowSec: number; overflowCount: number }
}

export interface DubOptions {
  target: string
  voice: DubVoice
  from: string
  mode?: OriginalVoiceMode
  /** Fastest the dub may be spoken to fit a window (1 = never speed up). */
  maxSpeed?: number
  confirmDownload: { translation: TranslateConfirm; voice: (i: { sizeMB: number }) => Promise<boolean> }
  signal?: AbortSignal
  onStage?: (s: DubStage) => void
}

const MIN_GAP = 0.06
const audible = (s: Float32Array) => { let p = 0; for (let i = 0; i < s.length; i++) { const a = Math.abs(s[i]); if (a > p) p = a }; return p > 1e-3 }

export async function dubInto(deps: DubDeps, a: Pick<Analysis, 'channels' | 'sampleRate' | 'durationSec'>, segments: readonly DubSegment[], o: DubOptions): Promise<DubResult> {
  const status = dubPairStatus(o.from, o.target)
  if (!status.supported) throw new Error(status.reason || 'This language pair is not supported.')
  const maxSpeed = Math.max(1, Math.min(1.6, o.maxSpeed ?? 1.25))
  const warnings: string[] = []
  const cache = new Map<string, { text: string; engine: string; warnings?: string[] }>()
  let engine = ''
  const translated: Array<{ seg: DubSegment; text: string | null; problem?: string }> = []
  const todo = segments.filter((s) => s.text.trim())
  for (const [i, seg] of todo.entries()) {
    check(o.signal)
    o.onStage?.({ stage: 'translate', target: o.target, index: i + 1, count: todo.length })
    try {
      let r = cache.get(seg.text)
      if (!r) { r = await deps.translate(seg.text, o.from, o.target, { signal: o.signal, confirmDownload: o.confirmDownload.translation }); cache.set(seg.text, r) }
      engine = r.engine
      for (const w of r.warnings ?? []) if (!warnings.includes(w)) warnings.push(w)
      translated.push({ seg, text: r.text })
    } catch (e) {
      if ((e as Error)?.name === 'AbortError' || o.signal?.aborted) throw e
      translated.push({ seg, text: null, problem: (e as Error).message })
    }
  }

  const placements: DubPlacement[] = []
  const out: DubbedSegment[] = []
  let cursor = 0
  for (const [i, t] of translated.entries()) {
    check(o.signal)
    const seg = t.seg
    const base = { id: seg.id, sourceText: seg.text, windowStart: seg.start, windowEnd: seg.end }
    if (t.text === null) {
      out.push({ ...base, text: '', placedStart: seg.start, placedEnd: seg.end, clipSec: 0, speed: 1, status: 'kept-original', steps: [], overflowSec: 0, startDriftSec: 0, warnings: [t.problem || 'This line could not be translated safely, so the original sound was kept for it.'] })
      continue
    }
    o.onStage?.({ stage: 'speak', target: o.target, index: i + 1, count: translated.length })
    const window = seg.end - seg.start
    const next = translated.slice(i + 1).find((x) => x.text !== null)?.seg
    const gapAfter = Math.max(0, Math.min(0.5, (next ? next.start : a.durationSec) - seg.end - 0.12))
    const say = async (speed: number) => {
      const r = await deps.speak({ text: t.text as string, voice: o.voice, speed }, { signal: o.signal, confirmDownload: o.confirmDownload.voice })
      if (!r.samples.length || !audible(r.samples)) throw new Error('The voice returned silence for one line. Nothing was added for it.')
      return { raw: r.samples, trimmed: trimSilence(r.samples, r.sampleRate), rate: r.sampleRate }
    }
    let said = await say(1)
    const plan = fitNarration({ speechSec: said.raw.length / said.rate, trimmableSilenceSec: Math.max(0, (said.raw.length - said.trimmed.length) / said.rate), sceneSec: window, sceneLocked: false, maxSpeed, maxExtendSec: gapAfter, canFreeze: false, canLoopBroll: false, order: ['trim-silence', 'speed-up', 'extend-scene'] })
    let speed = 1
    if (plan.playbackRate > 1.02) { speed = Number(plan.playbackRate.toFixed(2)); said = await say(speed) }
    const clipSec = said.trimmed.length / said.rate
    const onset = seg.onset ?? seg.start
    const start = Math.max(onset, cursor + MIN_GAP)
    const end = start + clipSec
    cursor = end
    const overflow = Math.max(0, end - seg.end)
    const startDrift = Math.max(0, start - onset)
    const st: SegmentStatus = overflow <= 0.02 ? (speed > 1 ? 'sped-up' : 'fits') : overflow <= gapAfter + 0.02 ? 'extended' : 'overflow'
    const wr: string[] = []
    if (st === 'overflow') wr.push(`The dub is ${overflow.toFixed(2)} s longer than the original window even at ${speed.toFixed(2)}x. Nothing was cut; it runs past the window and pushes the next line later. Shorten the translation or allow a higher speed.`)
    if (startDrift > 0.25) wr.push(`This dub starts ${startDrift.toFixed(2)} s after the original line began because the line before it ran long.`)
    placements.push({ id: seg.id, windowStart: seg.start, windowEnd: seg.end, startSec: start, clip: said.trimmed, clipRate: said.rate })
    out.push({ ...base, text: t.text, placedStart: start, placedEnd: end, clipSec, speed, status: st, steps: plan.steps, overflowSec: Number(overflow.toFixed(3)), startDriftSec: Number(startDrift.toFixed(3)), warnings: wr })
  }
  if (!placements.length) throw new Error('No line could be dubbed, so no audio was made.')
  o.onStage?.({ stage: 'mix', target: o.target })
  const mixed = renderDubMix(a.channels, a.sampleRate, placements, { mode: o.mode ?? 'mute' })
  const cues: DubCue[] = out.filter((s) => s.status !== 'kept-original').map((s, i, all) => ({ start: s.placedStart, end: Math.min(s.placedEnd, all[i + 1]?.placedStart ?? Infinity), text: s.text }))
  const dubbed = out.filter((s) => s.status !== 'kept-original')
  const drifts = dubbed.map((s) => s.startDriftSec)
  const kept = out.length - dubbed.length
  if (kept) warnings.push(`${kept} line${kept === 1 ? '' : 's'} could not be translated safely and ${kept === 1 ? 'was' : 'were'} left in the original language.`)
  const result: DubResult = {
    target: o.target, voice: o.voice, mode: o.mode ?? 'mute', channels: mixed.channels, sampleRate: mixed.sampleRate, segments: out, mix: mixed.report,
    captions: { srt: toSrt(cues), vtt: toVtt(cues), cues }, translator: engine, ...(status.note ? { pairNote: status.note } : {}), warnings,
    timing: { segments: out.length, dubbed: dubbed.length, keptOriginal: kept, meanStartDriftSec: Number((drifts.reduce((x, y) => x + y, 0) / Math.max(1, drifts.length)).toFixed(3)), maxStartDriftSec: Number(Math.max(0, ...drifts).toFixed(3)), maxOverflowSec: Number(Math.max(0, ...dubbed.map((s) => s.overflowSec)).toFixed(3)), overflowCount: dubbed.filter((s) => s.status === 'overflow').length },
  }
  o.onStage?.({ stage: 'done', target: o.target })
  return result
}

/** A plain-language summary of what the mix did, for the results panel (never claims voice isolation). */
export function mixSummary(r: DubResult): string {
  const m = r.mix
  return `${languageName(r.target)} dub: the original sound was ${r.mode === 'mute' ? 'muted' : 'lowered by about 16 dB'} inside ${r.timing.dubbed} speech window${r.timing.dubbed === 1 ? '' : 's'} (${m.loweredPct.toFixed(0)}% of the video). Music and effects outside those windows are the original, unchanged; music inside them dips with the voice because the voice cannot be separated from it.`
}
