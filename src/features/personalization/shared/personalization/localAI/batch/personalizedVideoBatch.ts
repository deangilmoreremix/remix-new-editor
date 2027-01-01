/**
 * Batch personalized MP4 videos: one real, different video per recipient, rendered in this browser with the same export the single
 * "Render branded video" button uses (H.264 + AAC through exportPersonalizedVideo).
 *
 * Per recipient: resolve the tokens -> speak the line with a FREE local voice (cache keyed by recipient + provider + model revision +
 * voice + language + speed + pronunciation + text) -> measure the audio and its timing -> put the speech on a copy of the approved
 * composition as the voiceover -> render -> read the finished file back (streams, length, audible audio) -> store the MP4 in IndexedDB.
 *
 * Honesty rules kept here:
 *  - only these free providers can run; there is no paid fallback, no network call to a paid host;
 *  - a recipient with a missing value fails BEFORE any speech or frame is made, and is never spoken with a literal brace;
 *  - estimated word timing is never presented as verified; captions / "appears when spoken" only follow measured timing;
 *  - a job is "done" only when the stored file passed the checks below; nothing about a recipient is logged.
 */
import type { PreviewInputProps, PreviewLayer, PreviewLayerKind } from '../../preview/types'
import { MAX_AUDIO_TRACKS, newAudioTrack, type AudioTrack, type SpeechTrackInfo } from '../../preview/audioMix'
import { DEFAULT_CAPTION_STYLE } from '../../preview/captions'
import { totalDurationInFrames } from '../../preview/presets'
import { buildTrackTimingPlan, publishTrackPlan } from '../speech/trackTimingPlan'
import { resolveTemplate } from '../../registry/variableRegistry'
import type { WebExportResult } from '../../webExport'
import { runSpeechQa, audioStats, type ProbeResult, type QaCheck } from '../qa/speechQa'
import { qaForRecipient, type RecipientQa } from '../qa/batchQa'
import type { BatchRecord, Processor } from './BatchPersonalizationQueue'
import type { AudioBlobStore } from './speechBatch'
import { applyPronunciations, parsePronunciationPairs, type Recipient } from './recipients'
import { SpeechCache, modelRevisionFor, type CachedSpeech, type SpeechKeyParts } from './speechIsolationCache'
// @ts-ignore -- untyped JS modules
import { speechRequest, limitsFor } from '../../../../../../lib/editor/agent/smartSpeech.js'
// @ts-ignore
import { planSpeechFit } from '../../../../../../lib/editor/agent/speechFit.js'

// @ts-ignore -- untyped JS module: the speech registry is the one list of engines
import { FREE_PROVIDER_IDS, checkChoice, voicesFor } from '../../../../../../lib/editor/agent/speechRegistry.js'

export type FreeProvider = 'piper' | 'local' | 'head' | 'multi'
export const FREE_PROVIDERS = FREE_PROVIDER_IDS as FreeProvider[]
export const isFreeProvider = (p: string): p is FreeProvider => (FREE_PROVIDERS as readonly string[]).includes(p)

export type VisualKind = 'businessName' | 'headline' | 'offer' | 'cta'
export type VisualTemplates = Partial<Record<VisualKind, string>>

export interface VideoBatchConfig {
  batchId: string
  provider: FreeProvider
  voice: string
  language: string
  speed: number
  /** Spoken line with {{tokens}}. */
  script: string
  /** On-screen text per layer kind with {{tokens}}; blank = keep what the approved design shows. */
  visual: VisualTemplates
  /** Where in the video the speech starts (seconds). */
  startSec: number
  /** Most seconds the video may be lengthened so a long line is never cut. */
  allowExtendSec: number
  /** Height in pixels of every video (width follows the design's shape). Absent = the size of the approved design. Smaller is faster and lighter. */
  outputHeight?: number
  /**
   * Per-recipient language: when a recipient's language (the CSV Language column) differs from `language`, the spoken line and the on-screen
   * headline / offer / call to action are translated into it on this device (names, business names, links, numbers and `protectedTerms` stay as
   * written) and the recipient is spoken with the first working voice of that language. Set only when the person allowed the translation download.
   */
  translate?: boolean
  /** Words that must come through translation unchanged (product names, brand terms), besides the recipient's own name, business, website and phone. */
  protectedTerms?: string[]
}

/** The approved composition every recipient's video starts from, plus facts measured once for the whole batch. */
export interface TemplateAnalysis { template: PreviewInputProps; plannedSec: number; width: number; height: number; fps: number }

export interface OutputChecks {
  hasVideo: boolean
  hasAudio: boolean
  videoCodec?: string
  audioCodec?: string
  durationSec: number
  plannedSec: number
  /** RMS of the decoded audio of the finished file, or null when this browser could not decode it. */
  outputRms: number | null
  outputPeak: number | null
  checks: Array<Pick<QaCheck, 'id' | 'status' | 'detail'>>
}

/** What the batch list and the manifest keep of a recipient's quality check (no audio, no more text than the recipient's own line). */
export interface BatchRowQa {
  /** False when something failed that must be fixed before this video is sent. */
  ok: boolean
  summary: RecipientQa['summary']
  firstProblem?: string
  checks: Array<{ id: string; label: string; status: QaCheck['status']; detail: string; fix?: string }>
}
export const rowQa = (q: RecipientQa): BatchRowQa => ({ ok: !q.blocked, summary: q.summary, ...(q.firstProblem ? { firstProblem: q.firstProblem } : {}), checks: q.checks.map((c) => ({ id: c.id, label: c.label, status: c.status, detail: c.detail, ...(c.fix ? { fix: c.fix } : {}) })) })

export interface VideoJobResult {
  videoKey: string
  fileName: string
  extension: string
  bytes: number
  spokenText: string
  /** The sha-256 of the speech's isolation key (not reversible to the text). */
  speechKey: string
  speechCacheHit: boolean
  speechSec: number
  timingSource: SpeechTrackInfo['source']
  timingVerified: boolean
  provider: FreeProvider
  voice: string
  language: string
  speed: number
  modelRevision: string
  /** The text laid on the picture for this recipient. */
  onScreen: Partial<Record<VisualKind, string>>
  /** Present when this recipient's text was translated: from, to, which free translator ran, and how many on-screen texts were translated. */
  translation?: { from: string; to: string; engines: string[]; onScreenTranslated: number; warnings: string[] }
  output: OutputChecks
  /** The quality check of this recipient's own video: its text, spoken line, timing and the finished file (qa/batchQa.ts). */
  qa: BatchRowQa
  ms: { speech: number; render: number; verify: number; total: number }
  warnings: string[]
}

/** A tiny async mutex: lanes keep memory low by letting only one heavy step of a kind run at a time. */
export class Lane {
  private tail: Promise<unknown> = Promise.resolve()
  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.tail.then(fn, fn)
    this.tail = next.catch(() => undefined)
    return next
  }
}

export interface BatchDeps {
  /** Make speech with a free local voice. Resolves a WAV and the timing the voice measured itself (if any). */
  speak(req: { provider: FreeProvider; text: string; voice: string; speed: number; language?: string; recipientId?: string }, signal: AbortSignal): Promise<{ wav: Blob; nativeTiming?: unknown }>
  decode(wav: Blob): Promise<{ samples: Float32Array; sampleRate: number; durationSec: number }>
  /** Word timing for the speech (native when the voice gave it, else estimated). */
  timing(args: { wav: Blob; nativeTiming?: unknown; script: string; language: string; signal: AbortSignal }): Promise<{ source: SpeechTrackInfo['source']; verified: boolean; confidence: number; words: SpeechTrackInfo['words']; speechStartSec: number; speechEndSec: number } | null>
  render(props: PreviewInputProps, o: { signal: AbortSignal; onProgress: (p: number) => void }): Promise<WebExportResult>
  /** Translate one text on this device (free). `terms` are carried through unchanged. Absent = this run cannot translate. */
  translate?(req: { text: string; from: string; to: string; terms: string[]; signal: AbortSignal }): Promise<{ text: string; engine: string; warnings?: string[] }>
  /** Decode the audio of the finished file and measure it; null when that is not possible here. */
  measureOutputAudio(blob: Blob): Promise<{ rms: number; peak: number } | null>
  now(): number
}

/** On-screen texts that are translated for a recipient of another language (the business name is a name, never translated). */
const TRANSLATABLE_VISUALS: VisualKind[] = ['headline', 'offer', 'cta']

/** Values that must survive translation untouched: the recipient's name, business, website, phone, email, and the batch's protected terms. */
export function protectedValues(profile: BatchRecord['profile'], extra: string[] = []): string[] {
  const v = (profile.variables ?? {}) as Record<string, unknown>
  const keys = ['firstName', 'lastName', 'fullName', 'name', 'businessName', 'company', 'companyName', 'website', 'url', 'phone', 'email', 'city', 'address']
  const out = [...extra, ...keys.map((k) => v[k]).filter((x): x is string => typeof x === 'string' && x.trim().length > 1).map((x) => x.trim())]
  return [...new Set(out)].sort((a, b) => b.length - a.length)
}

const stripBlob = (u: string | null | undefined) => (u && /^blob:/i.test(u) ? null : u ?? null)

/** The text a person sees for one visual kind, resolved for this recipient. */
function resolveVisuals(visual: VisualTemplates, profile: BatchRecord['profile']): { values: Partial<Record<VisualKind, string>>; missing: string[] } {
  const values: Partial<Record<VisualKind, string>> = {}
  const missing: string[] = []
  for (const kind of ['businessName', 'headline', 'offer', 'cta'] as const) {
    const tpl = visual[kind]
    if (!tpl || !tpl.trim()) continue
    const r = resolveTemplate(tpl, profile)
    if (r.missing.length) missing.push(...r.missing)
    else values[kind] = r.text.replace(/\s{2,}/g, ' ').trim()
  }
  return { values, missing }
}

const BRAND_FIELD: Record<VisualKind, 'businessName' | 'headline' | 'offer' | 'cta'> = { businessName: 'businessName', headline: 'headline', offer: 'offer', cta: 'cta' }

export interface PersonalizeInputOptions {
  visual: VisualTemplates
  speech?: { track: AudioTrack; info: SpeechTrackInfo | null; extendSec: number; startSec: number }
}

/**
 * A copy of the approved composition for ONE recipient. The template is never changed. Anything in it that names another business or
 * person (the sample business name on a layer, captions from other words) is replaced or removed, never carried into the copy.
 */
export function personalizeInputProps(template: PreviewInputProps, profile: BatchRecord['profile'], opts: PersonalizeInputOptions): { props: PreviewInputProps; missing: string[]; onScreen: Partial<Record<VisualKind, string>> } {
  const { values, missing } = resolveVisuals(opts.visual, profile)
  const t = template
  const fps = t.settings.fps > 0 ? t.settings.fps : 30

  // What the approved design says today, so literal copies of it on layers can follow the recipient too.
  const swap = new Map<string, string>()
  for (const kind of Object.keys(values) as VisualKind[]) {
    const old = String(t.brand[BRAND_FIELD[kind]] ?? '').trim()
    if (old && values[kind]) swap.set(old, values[kind] as string)
  }
  const resolveText = (s: string | undefined): string | undefined => {
    if (s === undefined) return s
    const r = resolveTemplate(s, profile)
    if (r.missing.length) { for (const m of r.missing) if (!missing.includes(m)) missing.push(m); return s }
    return swap.get(r.text.trim()) ?? r.text
  }

  const layers: PreviewLayer[] = t.settings.layers.map((l) => {
    const next: PreviewLayer = { ...l }
    const own = (values as Record<string, string | undefined>)[l.kind as VisualKind]
    if (own !== undefined && (['businessName', 'headline', 'offer', 'cta'] as PreviewLayerKind[]).includes(l.kind)) next.text = own
    else if (l.text !== undefined) next.text = resolveText(l.text)
    if (l.textSlotOverrides) next.textSlotOverrides = Object.fromEntries(Object.entries(l.textSlotOverrides).map(([k, v]) => [k, resolveText(v) ?? v]))
    return next
  })

  const brand = { ...t.brand }
  for (const kind of Object.keys(values) as VisualKind[]) (brand as Record<string, unknown>)[BRAND_FIELD[kind]] = values[kind]

  let settings = { ...t.settings, layers }
  // Library animations carry copies of the brand text they were made with.
  if (settings.libraryAnimations?.length) {
    settings = { ...settings, libraryAnimations: settings.libraryAnimations.map((a) => ({ ...a, props: Object.fromEntries(Object.entries(a.props ?? {}).map(([k, v]) => [k, typeof v === 'string' ? (swap.get(v.trim()) ?? resolveText(v) ?? v) : v])) as typeof a.props })) }
  }

  // Audio: keep the approved design's own non-speech tracks (music), add this recipient's voiceover. No other recipient's speech can be here.
  const keep = (settings.audioTracks ?? []).filter((x) => !(x.kind === 'voiceover' && x.speech))
  let captions = settings.captions
  if (opts.speech) {
    const tracks = [...keep, opts.speech.track].slice(-MAX_AUDIO_TRACKS)
    settings = { ...settings, audioTracks: tracks }
    if (opts.speech.extendSec > 0) settings = { ...settings, durationInFrames: settings.durationInFrames + Math.ceil(opts.speech.extendSec * fps) }
    const info = opts.speech.info
    if (info && info.verified && info.source !== 'estimated' && info.words.length) {
      // Measured timing: captions from the spoken words and each brand item appearing when it is said.
      const textOf = (kind: string) => settings.layers.find((l) => l.kind === kind && l.visible)?.text
      const timingPlan = buildTrackTimingPlan({ info, layers: settings.layers, brand: { businessName: textOf('businessName'), headline: textOf('headline'), offer: textOf('offer'), cta: textOf('cta') }, startSec: opts.speech.startSec, fps, videoSec: settings.durationInFrames / fps, trackId: opts.speech.track.id })
      publishTrackPlan(timingPlan, 'batch')
      captions = { enabled: true, cues: timingPlan.captions, style: settings.captions?.style ?? DEFAULT_CAPTION_STYLE, language: info.language }
      const plan = timingPlan.visual
      if (plan.patches.length) settings = { ...settings, layers: settings.layers.map((l) => { const p = plan.patches.find((x) => x.layerId === l.id); return p ? { ...l, startFrame: p.startFrame, animationDelay: p.animationDelay } : l }) }
    } else if (captions?.cues?.length) {
      // The approved design's captions belong to other words: never keep them for this recipient.
      captions = { ...captions, enabled: false, cues: [] }
    }
  } else if (keep.length !== (settings.audioTracks ?? []).length) settings = { ...settings, audioTracks: keep.length ? keep : undefined }
  if (captions) settings = { ...settings, captions }

  return { props: { ...t, brand, settings }, missing, onScreen: values }
}

export interface ProcessorOptions {
  config: VideoBatchConfig
  analysis: TemplateAnalysis
  recipients: Map<string, Recipient>
  blobs: AudioBlobStore
  cache: SpeechCache
  deps: BatchDeps
  speechLane: Lane
  renderLane: Lane
  /** Counts for the run summary. */
  stats?: { cacheHits: number; cacheMisses: number }
}

const sanitizeFile = (s: string) => s.normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'recipient'
export const videoFileName = (recipientId: string, label: string, ext: string) => `${sanitizeFile(recipientId)}__${sanitizeFile(label)}.${ext}`

/** Quiet = the voice produced no usable sound. */
const SILENT_RMS = 0.005

export function personalizedVideoProcessor(o: ProcessorOptions): Processor<VideoJobResult> {
  const c = o.config
  return async (record: BatchRecord, ctx) => {
    if (!isFreeProvider(c.provider)) throw new Error('Only the free local voices can be used for a batch.')
    const recipient = o.recipients.get(record.id)
    if (!recipient) throw new Error('The recipient is no longer available.')
    const t0 = o.deps.now()
    const profile = record.profile
    const warnings: string[] = []
    const aborted = () => { if (ctx.signal.aborted) throw new Error('Cancelled.') }

    // 1. Values first: nothing is generated for a recipient that cannot be completed.
    const script = resolveTemplate(c.script, profile)
    const visuals = resolveVisuals(c.visual, profile)
    const missing = [...new Set([...script.missing, ...visuals.missing])]
    if (missing.length) throw new Error(`Missing ${missing.join(', ')}`)
    let translateLayersLater: ((text: string) => Promise<string>) | null = null
    const { personalLimit, limit } = limitsFor(c.provider)
    const language = recipient.language ?? c.language
    // 1b. Per-recipient language: translate the line and the on-screen texts (names, links, numbers and protected terms are carried through unchanged).
    const translating = !!c.translate && language !== c.language
    let spokenText = script.text.replace(/\s{2,}/g, ' ').trim()
    const trInfo: NonNullable<VideoJobResult['translation']> = { from: c.language, to: language, engines: [], onScreenTranslated: 0, warnings: [] }
    let visualValues: Partial<Record<VisualKind, string>> = visuals.values
    if (translating) {
      if (!o.deps.translate) throw new Error('This run cannot translate: nothing was generated for this recipient.')
      const terms = protectedValues(profile, c.protectedTerms)
      const tr = async (text: string) => {
        aborted()
        const r = await o.speechLane.run(async () => { aborted(); return o.deps.translate!({ text, from: c.language, to: language, terms, signal: ctx.signal }) })
        if (!trInfo.engines.includes(r.engine)) trInfo.engines.push(r.engine)
        for (const w of r.warnings ?? []) if (!trInfo.warnings.includes(w)) trInfo.warnings.push(w)
        return r.text
      }
      ctx.onProgress('Translating')
      spokenText = (await tr(spokenText)).replace(/\s{2,}/g, ' ').trim()
      visualValues = { ...visuals.values }
      for (const k of TRANSLATABLE_VISUALS) if (visuals.values[k]) { visualValues[k] = await tr(visuals.values[k] as string); trInfo.onScreenTranslated++ }
      translateLayersLater = tr
    }
    if (!spokenText) throw new Error('The line is empty for this recipient.')
    if (spokenText.length > Math.max(personalLimit, limit)) throw new Error(`The line is ${spokenText.length} characters; this voice allows ${Math.max(personalLimit, limit)}.`)

    // 2. Speech, through the isolation cache. The pronunciation respelling changes what is read, never what is shown.
    let voiceWanted = recipient.voice ?? c.voice
    if (translating && !recipient.voice) {
      // the first working voice of the recipient's language (listed in the manifest); a language with no voice stops this recipient, never another language's voice
      const first = (voicesFor(c.provider, language) as Array<[string, string]>)[0]
      if (!first) throw new Error(`${c.provider} has no working voice for ${language}. Nothing was generated for this recipient.`)
      voiceWanted = first[0]
    }
    const speed = recipient.speed ?? c.speed
    const pairs = parsePronunciationPairs(recipient.pronunciation)
    const readAloud = pairs.length ? applyPronunciations(spokenText, pairs) : spokenText
    // Fallback policy: the voice and language asked for (the batch's, or this recipient's own) are used as they are or this recipient is stopped with the reason. Another voice is never substituted.
    const choice = checkChoice({ provider: c.provider, voice: voiceWanted, language }) as { ok: boolean; reason?: string }
    if (!choice.ok) throw new Error(`${choice.reason} Nothing was generated for this recipient.`)
    const req = speechRequest({ provider: c.provider, voice: voiceWanted, language, speed, recipientId: record.id }, readAloud) as { provider: FreeProvider; text: string; voice: string; speed: number; language?: string }
    const revision = modelRevisionFor(c.provider)
    const parts: SpeechKeyParts = { recipientId: record.id, provider: c.provider, modelRevision: revision, voice: req.voice, language: req.language ?? language, speed: req.speed, pronunciation: recipient.pronunciation ?? '', text: readAloud }
    ctx.onProgress('Speaking')
    const tSpeech = o.deps.now()
    const found = await o.cache.get(parts)
    let speech: CachedSpeech
    let cacheHit = false
    if (found.hit) { speech = found.hit; cacheHit = true; if (o.stats) o.stats.cacheHits++ } else {
      if (o.stats) o.stats.cacheMisses++
      const made = await o.speechLane.run(async () => { aborted(); return o.deps.speak(req, ctx.signal) })
      aborted()
      const dec = await o.deps.decode(made.wav)
      const st = audioStats(dec.samples)
      if (st.rms < SILENT_RMS) throw new Error('The voice made no audible sound for this recipient. Try again or pick another voice.')
      speech = { wav: made.wav, durationSec: dec.durationSec, nativeTiming: made.nativeTiming, parts }
      await o.cache.put(found.key, speech)
    }
    aborted()
    const dec = await o.deps.decode(speech.wav)
    if (audioStats(dec.samples).rms < SILENT_RMS) throw new Error('The stored speech is silent. It was not used.')
    const tm = await o.deps.timing({ wav: speech.wav, nativeTiming: speech.nativeTiming, script: readAloud, language: parts.language, signal: ctx.signal })
    const msSpeech = o.deps.now() - tSpeech

    // 3. Fit the line into the video, lengthening it (never cutting words) up to the allowed amount.
    const an = o.analysis
    const timingInfo = tm ? { speechStartSec: tm.speechStartSec, speechEndSec: tm.speechEndSec } : null
    const fit = planSpeechFit({ audioSec: speech.durationSec, timing: timingInfo, target: { availableSec: Math.max(0.5, an.plannedSec - c.startSec), canTrim: false, canExtend: true }, speed: req.speed, speedMax: req.speed, maxSpeedUp: 1, allowExtendSec: c.allowExtendSec }) as { fits: boolean; extendSec: number; warning: string }
    if (!fit.fits) throw new Error(fit.warning || 'The line is longer than the video allows.')
    if (fit.extendSec > 0) warnings.push(`The video was lengthened by ${fit.extendSec.toFixed(1)} s to fit the line.`)

    // 4. The recipient's own copy of the composition.
    const url = URL.createObjectURL(speech.wav)
    try {
      const info: SpeechTrackInfo | null = tm && tm.words.length ? { language: parts.language, script: readAloud, source: tm.source, verified: tm.verified, confidence: tm.confidence, words: tm.words, ...(fit.extendSec ? { fit: { rate: 1, extendSec: fit.extendSec } } : {}) } : null
      const track = newAudioTrack({ url, name: 'Speech', kind: 'voiceover', start: c.startSec, ...(info ? { speech: info } : {}) })
      const built = personalizeInputProps(an.template, profile, { visual: translating ? (visualValues as VisualTemplates) : c.visual, speech: { track, info, extendSec: fit.extendSec, startSec: c.startSec } })
      if (translating && translateLayersLater) {
        // Scene-level text: any other headline / offer / call-to-action text of the approved design (not set by the batch's own on-screen fields) is translated too.
        const done = new Set(Object.values(visualValues).filter(Boolean) as string[])
        const layers = built.props.settings.layers
        const next = []
        for (const l of layers) {
          if (l.visible !== false && l.text && TRANSLATABLE_VISUALS.includes(l.kind as VisualKind) && !done.has(l.text)) { next.push({ ...l, text: await translateLayersLater(l.text) }); trInfo.onScreenTranslated++ } else next.push(l)
        }
        built.props = { ...built.props, settings: { ...built.props.settings, layers: next } } as PreviewInputProps
        for (const l of next) if (l.text && TRANSLATABLE_VISUALS.includes(l.kind as VisualKind) && l.visible !== false) (built.onScreen as Record<string, string>)[l.kind as string] = l.text
      }
      if (built.missing.length) throw new Error(`Missing ${[...new Set(built.missing)].join(', ')}`)
      if (!tm || !tm.verified) warnings.push('Word timing is estimated, so captions and on-screen timing were not synchronised to the speech.')
      const plannedSec = totalDurationInFrames(built.props.settings) / Math.max(1, built.props.settings.fps || 30)

      // 5. Render: one at a time (the web renderer holds the page's one render slot).
      aborted()
      let lastPct = -1
      const tRender = o.deps.now()
      const result = await o.renderLane.run(async () => {
        aborted()
        for (let tries = 0; tries < 120; tries++) {
          const r = await o.deps.render(built.props, { signal: ctx.signal, onProgress: (p) => { const pct = Math.floor(p * 20) * 5; if (pct !== lastPct) { lastPct = pct; ctx.onProgress(`Rendering ${pct}%`) } } })
          if (r.ok || r.reason !== 'busy') return r
          await new Promise((res) => setTimeout(res, 500)) // someone else's render (the single-video button) is still finishing
          aborted()
        }
        return { ok: false as const, reason: 'busy' as const, error: 'Another render kept the renderer busy.' }
      })
      const msRender = o.deps.now() - tRender
      aborted()
      if (!result.ok) throw new Error(result.error)
      if (result.warning) warnings.push(result.warning)

      // 6. Verify the real file, not the plan.
      ctx.onProgress('Checking the file')
      const tVerify = o.deps.now()
      const probe: ProbeResult | null = result.probe ?? null
      if (!probe) throw new Error('The finished file could not be read back, so it was not kept.')
      const out = await o.deps.measureOutputAudio(result.blob)
      const qa = runSpeechQa({ script: '', probe, planSec: plannedSec, samples: undefined })
      const checks: OutputChecks['checks'] = qa.filter((q) => q.id !== 'tokens').map((q) => ({ id: q.id, status: q.status, detail: q.detail }))
      if (out) checks.push(out.rms < SILENT_RMS ? { id: 'outputAudible', status: 'fail', detail: `The audio in the finished file is silent (level ${out.rms.toFixed(4)}).` } : { id: 'outputAudible', status: 'pass', detail: `Audio in the finished file: level ${out.rms.toFixed(3)}, peak ${out.peak.toFixed(2)}.` })
      else checks.push({ id: 'outputAudible', status: 'not-checked', detail: 'This browser could not decode the finished file’s audio to measure it; the voice itself was checked before rendering.' })
      const tol = Math.max(0.3, plannedSec * 0.05)
      if (Math.abs(probe.durationSec - plannedSec) > tol) checks.push({ id: 'durationTolerance', status: 'fail', detail: `The file is ${probe.durationSec.toFixed(2)} s; ${plannedSec.toFixed(2)} s was expected.` })
      const failed = checks.filter((k) => k.status === 'fail')
      if (failed.length) throw new Error(`The finished video failed its check: ${failed.map((f) => f.detail).join(' ')}`)
      // The same quality check the editor shows, run on this recipient's own text, line, timing and finished file; kept with the job.
      const v = profile.variables as Record<string, unknown> | undefined
      const str = (...keys: string[]) => { for (const k of keys) { const x = v?.[k]; if (typeof x === 'string' && x.trim()) return x.trim() } return undefined }
      const rq = qaForRecipient({
        id: record.id, label: record.label ?? record.id, name: str('firstName', 'fullName'), business: str('businessName', 'company', 'companyName'),
        texts: [spokenText, ...Object.values(built.onScreen).filter((t): t is string => !!t)], script: readAloud, language: parts.language,
        ...(info ? { timing: info } : {}), startSec: c.startSec, videoSec: plannedSec, probe, planSec: plannedSec,
        ...(str('offer') ? { offer: str('offer') } : {}), ...(str('callToAction') ? { cta: str('callToAction') } : {}),
        others: [...o.recipients.values()].filter((r) => r.id !== record.id).map((r) => { const rv = r.variables as Record<string, unknown>; const pick = (...ks: string[]) => { for (const k of ks) { const x = rv?.[k]; if (typeof x === 'string' && x.trim()) return x.trim() } return undefined }; return { id: r.id, name: pick('firstName', 'fullName'), business: pick('businessName', 'company', 'companyName') } }),
      })
      const rowQaResult = rowQa(rq)
      const msVerify = o.deps.now() - tVerify

      // 7. Keep it.
      const fileName = videoFileName(record.id, record.label ?? record.id, result.extension)
      const videoKey = `${c.batchId}/${fileName}`
      await o.blobs.put(videoKey, result.blob)
      return {
        videoKey, fileName, extension: result.extension, bytes: result.blob.size,
        spokenText, speechKey: found.key, speechCacheHit: cacheHit, speechSec: +speech.durationSec.toFixed(2),
        timingSource: tm?.source ?? 'estimated', timingVerified: !!tm?.verified,
        provider: c.provider, voice: parts.voice, language: parts.language, speed: parts.speed, modelRevision: revision,
        onScreen: built.onScreen,
        ...(translating ? { translation: trInfo } : {}),
        qa: rowQaResult,
        output: { hasVideo: probe.hasVideo, hasAudio: probe.hasAudio, videoCodec: probe.videoCodec, audioCodec: probe.audioCodec, durationSec: +probe.durationSec.toFixed(2), plannedSec: +plannedSec.toFixed(2), outputRms: out ? +out.rms.toFixed(4) : null, outputPeak: out ? +out.peak.toFixed(3) : null, checks },
        ms: { speech: Math.round(msSpeech), render: Math.round(msRender), verify: Math.round(msVerify), total: Math.round(o.deps.now() - t0) },
        warnings,
      }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

/** Facts measured once for the whole batch: the approved composition, its length and size. */
export function analyzeTemplate(template: PreviewInputProps, outputHeight?: number): TemplateAnalysis {
  let s = template.settings
  const fps = s.fps > 0 ? s.fps : 30
  if (outputHeight && s.height > 0 && outputHeight < s.height) {
    // Layers are placed in fractions of the frame, so the same design is drawn at a smaller size.
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
    s = { ...s, height: even(outputHeight), width: even((s.width * outputHeight) / s.height) }
  }
  const clean: PreviewInputProps = { ...template, settings: s, audioUrl: stripBlob(template.audioUrl) }
  return { template: clean, plannedSec: totalDurationInFrames(s) / fps, width: s.width, height: s.height, fps }
}

/** The browser implementations of the injected steps. */
export function browserDeps(): BatchDeps {
  return {
    async speak(req, signal) {
      const consent = async () => true // the panel asked for one explicit consent (size shown) before the batch could start
      // The speech registry runs the engine the request names (and refuses a voice / language / mode it does not have); the pronunciation dictionary
      // layers (this recipient, business, project, language, engine) are applied to the words first. Nothing falls back to another voice or a paid engine.
      const { dispatchSpeech } = await import('../../../../../../lib/editor/agent/speechRegistry.js')
      const { withPronunciation } = await import('../../../../../../lib/editor/agent/pronunciationDictionary.js')
      const { nativeTimingFor } = await import('../../../../../../lib/editor/agent/speechNativeTiming.js')
      const { params } = withPronunciation(req as never) as { params: typeof req }
      const url: string | undefined = await dispatchSpeech(params, { signal, confirmDownload: consent })
      if (!url) throw new Error('This voice engine cannot be used for a batch.')
      const nativeTiming = req.provider === 'head' ? nativeTimingFor(url) : undefined
      try { return { wav: await (await fetch(url)).blob(), ...(nativeTiming ? { nativeTiming } : {}) } } finally { URL.revokeObjectURL(url) }
    },
    async translate({ text, from, to, terms, signal }) {
      // The same free on-device translator Smart Speech uses (browser translator, OPUS-MT pair, never a paid service). The person allowed the
      // download with the panel's translation box before the run could start; the large M2M100 model is not used for a batch.
      const { translateLine } = await import('../../../../../../lib/editor/agent/speechTranslate.js')
      const r = await translateLine({ text, from, to, terms, signal, confirmDownload: async () => true, disabled: ['m2m100'] }) as { text: string; engine: string; warnings?: string[] }
      return { text: r.text, engine: r.engine, warnings: r.warnings }
    },
    async decode(wav) {
      const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext
      if (!Ctx) throw new Error('This browser cannot decode audio.')
      const ctx = new Ctx()
      try {
        const buf = await ctx.decodeAudioData(await wav.arrayBuffer())
        return { samples: buf.getChannelData(0).slice(), sampleRate: buf.sampleRate, durationSec: buf.duration }
      } finally { void ctx.close().catch(() => undefined) }
    },
    async timing({ wav, nativeTiming, script, language, signal }) {
      const url = URL.createObjectURL(wav)
      try {
        const { rememberNativeTiming } = await import('../../../../../../lib/editor/agent/speechNativeTiming.js')
        if (nativeTiming) rememberNativeTiming(url, nativeTiming)
        const { buildTtsTiming } = await import('../../../../../../lib/editor/agent/speechTiming.js')
        // No confirmDownload: the batch never downloads a recogniser by itself, so timing is native or honestly estimated.
        const t = await buildTtsTiming({ url, script, language, signal })
        if (!t) return null
        return { source: t.source, verified: !!t.verified, confidence: t.confidence, words: t.words, speechStartSec: t.speechStartSec, speechEndSec: t.speechEndSec }
      } catch { return null } finally {
        try { (await import('../../../../../../lib/editor/agent/speechNativeTiming.js')).forgetNativeTiming(url) } catch { /* nothing to forget */ }
        URL.revokeObjectURL(url)
      }
    },
    async render(props, { signal, onProgress }) {
      const { exportPersonalizedVideo } = await import('../../webExport')
      return exportPersonalizedVideo({ inputProps: props, signal, onProgress })
    },
    async measureOutputAudio(blob) {
      try {
        const { ALL_FORMATS, BlobSource, Input, AudioBufferSink } = await import('mediabunny')
        const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) })
        const track = await input.getPrimaryAudioTrack()
        if (!track || !(await track.canDecode())) return null
        const sink = new AudioBufferSink(track)
        let sum = 0, n = 0, peak = 0
        for await (const { buffer } of sink.buffers()) {
          const ch = buffer.getChannelData(0)
          for (let i = 0; i < ch.length; i++) { const v = ch[i]; sum += v * v; const a = Math.abs(v); if (a > peak) peak = a }
          n += ch.length
        }
        return n ? { rms: Math.sqrt(sum / n), peak } : null
      } catch { return null }
    },
    now: () => performance.now(),
  }
}
