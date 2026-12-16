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
import { chooseWording } from '../fitting/chooseWording'
import { getStretcher, stretchInput } from '../fitting/stretch'
import { properNouns } from './terms'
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
  /** Set when the wording was shortened to fit: the translation as it was before (the original is kept so a person can compare). */
  shortenedFrom?: string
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
  /** Fastest the dub may be spoken to fit a window (1 = never speed up). The natural limit; default 1.25. */
  maxSpeed?: number
  /** Longest a dub may run past its original window into free room (no later line, inside the video), in seconds. 0 = fixed length. Default 0.5. */
  maxExtendSec?: number
  /** Try shorter wording (protected items untouched) before anything else when a line is too long. Default true. */
  shorten?: boolean
  /** Extra phrases (business name, offer, call to action) that wording changes must never touch. Names, prices, numbers and web addresses are always kept. */
  keep?: readonly string[]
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
    // free room after the line: up to the next line (or the end of the video), less a small margin; the person's limit decides how much of it may be used
    const freeAfter = Math.max(0, (next ? next.start : a.durationSec) - seg.end - 0.12)
    const gapAfter = Math.max(0, Math.min(Math.max(0, o.maxExtendSec ?? 0.5), freeAfter))
    const say = async (text: string, speed: number) => {
      const r = await deps.speak({ text, voice: o.voice, speed }, { signal: o.signal, confirmDownload: o.confirmDownload.voice })
      if (!r.samples.length || !audible(r.samples)) throw new Error('The voice returned silence for one line. Nothing was added for it.')
      return { raw: r.samples, trimmed: trimSilence(r.samples, r.sampleRate), rate: r.sampleRate }
    }
    // 1. shorter wording, only when the line does not fit as spoken (names, prices, numbers, web addresses, tokens and `keep` are never touched)
    const keepHere = [...properNouns(seg.text), ...(o.keep ?? [])]
    const wording = await chooseWording({
      text: t.text, language: o.target, keep: keepHere, roomSec: window, disabled: o.shorten === false, // the chain order: shorter wording first, before silence, speed or any run-on is considered
      measure: async (txt) => { const m = await say(txt, 1); return { ...m, sec: m.raw.length / m.rate, trimmableSec: Math.max(0, (m.raw.length - m.trimmed.length) / m.rate), text: txt } },
    })
    const lineText = wording.text
    let said = wording.attempt
    // 2-6. trim silence, speed up within the natural limit, pluggable stretch (skipped until one is registered), extend into free room, then flag
    const plan = fitNarration({ speechSec: wording.attempt.sec, trimmableSilenceSec: wording.attempt.trimmableSec, sceneSec: window, sceneLocked: false, maxSpeed, maxExtendSec: gapAfter, canFreeze: false, canLoopBroll: false, stretch: stretchInput(), order: ['trim-silence', 'speed-up', 'stretch', 'extend-scene'] })
    const steps: FitStep[] = [...(wording.shortened ? [{ strategy: 'shorten' as const, detail: `Shorter wording (removed: ${wording.removed.join(', ')}); names, prices, numbers and web addresses kept.` }] : []), ...plan.steps.filter((x) => x.strategy !== 'flag')]
    let speed = 1
    if (plan.playbackRate > 1.02) { speed = Number(plan.playbackRate.toFixed(2)); const again = await say(lineText, speed); said = { ...wording.attempt, ...again, sec: again.raw.length / again.rate, trimmableSec: 0, text: lineText } }
    let clip = said.trimmed
    const stretcher = getStretcher()
    if (plan.stretchRate > 1.001 && stretcher) clip = await stretcher.stretch(clip, plan.stretchRate, said.rate)
    const clipSec = clip.length / said.rate
    const onset = seg.onset ?? seg.start
    const start = Math.max(onset, cursor + MIN_GAP)
    const end = start + clipSec
    cursor = end
    const overflow = Math.max(0, end - seg.end)
    const startDrift = Math.max(0, start - onset)
    const st: SegmentStatus = overflow <= 0.02 ? (speed > 1 ? 'sped-up' : 'fits') : overflow <= gapAfter + 0.02 ? 'extended' : 'overflow'
    const wr: string[] = []
    if (st === 'extended') wr.push(`The dub runs ${overflow.toFixed(2)} s past the original line (inside the free room after it); the speaker's mouth has stopped by then.`)
    if (st === 'overflow') wr.push(...overflowAdvice({ overflow, speed, maxSpeed, clipSec, window, freeAfter, maxExtendSec: o.maxExtendSec ?? 0.5, language: languageName(o.target), nextStart: next ? next.start : null }))
    if (startDrift > 0.25) wr.push(`This dub starts ${startDrift.toFixed(2)} s after the original line began because the line before it ran long.`)
    const said2 = { ...said, trimmed: clip }
    placements.push({ id: seg.id, windowStart: seg.start, windowEnd: seg.end, startSec: start, clip: said2.trimmed, clipRate: said2.rate })
    out.push({ ...base, text: lineText, placedStart: start, placedEnd: end, clipSec, speed, status: st, steps, overflowSec: Number(overflow.toFixed(3)), startDriftSec: Number(startDrift.toFixed(3)), warnings: wr, ...(wording.shortened ? { shortenedFrom: t.text } : {}) })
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

/** What a person can do about a dub that still runs past its window after every allowed step. The numbers are the real ones for this line. */
export function overflowAdvice(i: { overflow: number; speed: number; maxSpeed: number; clipSec: number; window: number; freeAfter: number; maxExtendSec: number; language: string; nextStart: number | null }): string[] {
  const over = i.overflow
  const out = [`The ${i.language} dub is ${over.toFixed(2)} s longer than the original line (${i.window.toFixed(1)} s) even at ${i.speed.toFixed(2)}x. Nothing was cut and no name, price or web address was changed. It needs a decision:`]
  const needRate = Math.min(1.6, i.speed * (i.clipSec / Math.max(0.1, i.clipSec - over)))
  if (i.speed >= i.maxSpeed - 0.01 && needRate > i.maxSpeed + 0.01 && needRate <= 1.45) out.push(`- raise "Fastest dub speech" to ${(Math.ceil(needRate * 20) / 20).toFixed(2)}x (now ${i.maxSpeed.toFixed(2)}x);`)
  if (i.freeAfter + 0.02 >= over && i.maxExtendSec < over) out.push(`- raise "Let a dub run past its line" to ${Math.ceil(over * 2) / 2} s or more: ${i.freeAfter.toFixed(1)} s of free picture follows this line${i.nextStart === null ? ' to the end of the video' : ''} (now ${i.maxExtendSec.toFixed(1)} s);`)
  else if (i.freeAfter + 0.02 < over) out.push(`- the free room after this line is only ${i.freeAfter.toFixed(1)} s, so the dub cannot be allowed to run on; the video would have to be made longer, which a dub of an uploaded file cannot do (use "Put this dub in the project video" and extend the scene there);`)
  out.push(`- or shorten the English line by about ${Math.max(1, Math.round((over / Math.max(0.1, i.clipSec)) * 100))}% before translating (names, prices and the web address stay), or approve the overrun by hand.`)
  return [out.join(' ')]
}

/** A plain-language summary of what the mix did, for the results panel (never claims voice isolation). */
export function mixSummary(r: DubResult): string {
  const m = r.mix
  return `${languageName(r.target)} dub: the original sound was ${r.mode === 'mute' ? 'muted' : 'lowered by about 16 dB'} inside ${r.timing.dubbed} speech window${r.timing.dubbed === 1 ? '' : 's'} (${m.loweredPct.toFixed(0)}% of the video). Music and effects outside those windows are the original, unchanged; music inside them dips with the voice because the voice cannot be separated from it.`
}
