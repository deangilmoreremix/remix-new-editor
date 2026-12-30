/**
 * One timing plan per voiceover, read by everything that needs to know when something is said.
 *
 * The clip stores the measured words (`track.speech`). This function turns them, with the layers and the brand's words, into the plan
 * (SpeechTimingPlan scenes with words, captions and visual cues, plus the exact caption cues and layer changes that are drawn). The
 * preview, the export, the quality check, the batch and the "sync to speech" buttons all call it, so none of them keeps its own idea of
 * when a word is spoken. The newest plan of each track is published on `globalThis.__smartSpeechPlans` so a test can compare it with
 * what the exported file really contains.
 */
import type { SpeechTrackInfo } from '../../preview/audioMix'
import type { CaptionCue as DrawnCaption } from '../../preview/captions'
import type { PreviewLayer } from '../../preview/types'
import { planVisualSync, speechCaptionCues, type BrandSpeechValues, type VisualSyncPlan } from './applySpeech'
import { confidenceFor, secToFrame, type SceneTiming, type SpeechTimingPlan } from './SpeechTimingPlan'
import { matchPhrasesToScenes, matchSentencesToScenes, sentenceTimes, type PhraseHit, type SceneBound, type SentenceScene } from '../alignment/sceneMatch'
import { lowConfidenceWords, syncWarnings, type SyncWarning } from '../alignment/timingAdjust'

export interface TrackTimingPlanInput {
  info: SpeechTrackInfo
  layers: readonly PreviewLayer[]
  brand: BrandSpeechValues
  /** Where the voiceover starts in the video, seconds. */
  startSec: number
  fps: number
  videoSec: number
  trackId?: string
  scenes?: readonly SceneBound[]
  cueSec?: number
  totalFrames?: number
  leadSec?: number
}

export interface TrackTimingPlan {
  version: 1
  trackId?: string
  startSec: number
  fps: number
  language: string
  source: SpeechTrackInfo['source']
  verified: boolean
  confidence: number
  /** The canonical plan: scenes with the words, captions and visual cues heard in each. */
  plan: SpeechTimingPlan
  /** The caption cues that are drawn (preview and export), in video seconds. */
  captions: DrawnCaption[]
  /** The layer changes that are applied and the cue behind each one. */
  visual: VisualSyncPlan
  sentences: SentenceScene[]
  phrases: PhraseHit[]
  warnings: SyncWarning[]
  /** Words whose time is a guess. */
  lowConfidence: ReturnType<typeof lowConfidenceWords>
}

const PHRASE_KEYS: Array<[string, keyof BrandSpeechValues]> = [['businessName', 'businessName'], ['headline', 'headline'], ['offer', 'offer'], ['cta', 'cta'], ['productName', 'productName'], ['serviceName', 'serviceName'], ['name', 'name']]

export function buildTrackTimingPlan(i: TrackTimingPlanInput): TrackTimingPlan {
  const { info, fps } = i
  const scenes: SceneBound[] = i.scenes?.length ? [...i.scenes] : [{ id: 'video', startSec: 0, endSec: Math.max(i.videoSec, 0.001) }]
  const captions = info.verified && info.source !== 'estimated' ? speechCaptionCues(info, i.startSec, i.trackId ? `speech-${i.trackId}` : 'speech') : []
  const visual = planVisualSync(info, i.layers, i.brand, i.startSec, fps, { cueSec: i.cueSec, totalFrames: i.totalFrames, leadSec: i.leadSec })
  const sentences = matchSentencesToScenes(sentenceTimes(info), scenes, i.startSec)
  const phrases = matchPhrasesToScenes(info, PHRASE_KEYS.map(([id, k]) => ({ id, phrase: String(i.brand[k] ?? '') })).filter((p) => p.phrase.trim()), scenes, i.startSec)
  const conf = confidenceFor(info.verified ? info.source : 'estimated', info.confidence)
  const sceneTimings: SceneTiming[] = scenes.map((sc) => {
    const words = info.words.map((w) => ({ ...w, startSec: i.startSec + w.startSec, endSec: i.startSec + w.endSec })).filter((w) => w.startSec >= sc.startSec - 1e-6 && w.startSec < sc.endSec)
    const first = words[0]?.startSec ?? sc.startSec, last = words[words.length - 1]?.endSec ?? sc.startSec
    const inScene = <T extends { start: number }>(x: T) => x.start >= sc.startSec - 1e-6 && x.start < sc.endSec
    return {
      sceneId: sc.id, startFrame: secToFrame(sc.startSec, fps), endFrame: secToFrame(sc.endSec, fps), script: words.map((w) => w.word).join(' '),
      speechStartSec: first, speechEndSec: last, speechDurationSec: Math.max(0, last - first), audioAssetId: i.trackId ?? 'speech', playbackRate: 1,
      words, timestampSource: info.verified ? info.source : 'estimated', confidence: conf,
      captions: captions.filter(inScene).map((c) => ({ text: c.text, startSec: c.start, endSec: c.end })),
      visualCues: visual.cues.filter((c) => c.startSec >= sc.startSec - 1e-6 && c.startSec < sc.endSec).map((c) => ({ trigger: c.trigger, layerId: c.layerId, startSec: c.startSec, endSec: c.endSec, source: c.source })),
      extensionFrames: 0, needsReview: [], ...(sc.locked ? { locked: true } : {}),
    }
  })
  const plan: SpeechTimingPlan = { version: 1, fps, scenes: sceneTimings, totalFrames: secToFrame(Math.max(...scenes.map((s) => s.endSec)), fps) }
  const warnings = syncWarnings({ info, startSec: i.startSec, videoSec: i.videoSec, scenes, cues: visual.cues.map((c) => ({ layerId: c.layerId, trigger: c.trigger, startSec: c.startSec })), shownAtSec: Object.fromEntries(i.layers.map((l) => [l.id, (l.startFrame + (l.animationDelay || 0)) / fps])), missing: visual.missing })
  return { version: 1, trackId: i.trackId, startSec: i.startSec, fps, language: info.language, source: info.source, verified: info.verified, confidence: info.confidence, plan, captions, visual, sentences, phrases, warnings, lowConfidence: info.source === 'estimated' ? [] : lowConfidenceWords(info) }
}

/** What the test hook keeps: small, no script text beyond what the words already are. */
export function publishTrackPlan(p: TrackTimingPlan, where: string): void {
  try {
    const g = globalThis as unknown as { __smartSpeechPlans?: Record<string, unknown> }
    const store = (g.__smartSpeechPlans ??= {})
    store[p.trackId ?? 'speech'] = { where, at: Date.now(), startSec: p.startSec, fps: p.fps, source: p.source, verified: p.verified, confidence: p.confidence, captions: p.captions.map((c) => ({ start: c.start, end: c.end, text: c.text })), cues: p.visual.cues, missing: p.visual.missing, scenes: p.plan.scenes.map((s) => ({ id: s.sceneId, startFrame: s.startFrame, endFrame: s.endFrame, words: s.words.length, captions: s.captions.length, cues: s.visualCues.length })), words: p.plan.scenes.flatMap((s) => s.words).map((w) => ({ w: w.word, s: w.startSec, e: w.endSec })), warnings: p.warnings.map((w) => w.code) }
  } catch { /* the hook is optional */ }
}
