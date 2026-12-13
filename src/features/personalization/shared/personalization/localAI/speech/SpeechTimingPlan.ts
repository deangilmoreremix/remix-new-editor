/**
 * SpeechTimingPlan: the canonical timing of narration against scenes. Preview and export both read this one object, so they cannot
 * disagree about when a word, caption or visual cue happens.
 */
import type { PhonemeTiming, TimestampSource, VisemeTiming, WordTiming } from './SpeechProvider'

export interface CaptionCue { text: string; startSec: number; endSec: number }
export interface VisualCue {
  /** The variable or phrase that triggers it, e.g. 'businessName'. */
  trigger: string
  layerId: string
  startSec: number
  endSec: number
  /** Where the trigger time came from. 'estimated' cues are flagged for review. */
  source: TimestampSource
}

export interface SceneTiming {
  sceneId: string
  startFrame: number
  endFrame: number
  /** Resolved (variables filled) script spoken in this scene. */
  script: string
  speechStartSec: number
  speechEndSec: number
  speechDurationSec: number
  audioAssetId: string
  playbackRate: number
  words: WordTiming[]
  phonemes?: PhonemeTiming[]
  visemes?: VisemeTiming[]
  timestampSource: TimestampSource | null
  /** 0..1. Estimated timing is capped low so it is never treated as verified. */
  confidence: number
  captions: CaptionCue[]
  visualCues: VisualCue[]
  /** Frames the scene must grow so the narration fits; 0 when it already fits. */
  extensionFrames: number
  /** Set when the plan cannot guarantee a good result without a person. */
  needsReview: string[]
  locked?: boolean
}

export interface SpeechTimingPlan {
  version: 1
  fps: number
  scenes: SceneTiming[]
  totalFrames: number
}

export const MAX_ESTIMATED_CONFIDENCE = 0.4

export const secToFrame = (sec: number, fps: number) => Math.round(sec * fps)

export function confidenceFor(source: TimestampSource | null, measured?: number): number {
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  if (source === null || source === 'estimated') return Math.min(MAX_ESTIMATED_CONFIDENCE, clamp(measured ?? MAX_ESTIMATED_CONFIDENCE))
  return clamp(measured ?? (source === 'native' ? 0.95 : source === 'forced' ? 0.85 : 0.7))
}

/** Plain-language problems with a plan; empty means every scene is usable as is. */
export function planIssues(plan: SpeechTimingPlan): string[] {
  const issues: string[] = []
  for (const s of plan.scenes) {
    if (s.speechEndSec < s.speechStartSec) issues.push(`Scene ${s.sceneId}: speech ends before it starts.`)
    if (s.timestampSource === 'estimated' || s.timestampSource === null) issues.push(`Scene ${s.sceneId}: timing is estimated, not verified.`)
    for (const n of s.needsReview) issues.push(`Scene ${s.sceneId}: ${n}`)
  }
  return issues
}

/** Re-derives frames and total length after a scene was extended. Speech and cue times move with their scene. */
export function recomputeFrames(plan: SpeechTimingPlan): SpeechTimingPlan {
  let cursor = 0
  const scenes = plan.scenes.map((s) => {
    const len = s.endFrame - s.startFrame + s.extensionFrames
    const dt = (cursor - s.startFrame) / plan.fps
    const shift = <T extends { startSec: number; endSec: number }>(x: T): T => ({ ...x, startSec: x.startSec + dt, endSec: x.endSec + dt })
    const out: SceneTiming = {
      ...s, startFrame: cursor, endFrame: cursor + len, extensionFrames: 0,
      speechStartSec: s.speechStartSec + dt, speechEndSec: s.speechEndSec + dt,
      words: s.words.map(shift), phonemes: s.phonemes?.map(shift), visemes: s.visemes?.map(shift),
      captions: s.captions.map(shift), visualCues: s.visualCues.map(shift),
    }
    cursor += len
    return out
  })
  return { ...plan, scenes, totalFrames: cursor }
}
