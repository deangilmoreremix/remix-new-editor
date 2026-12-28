import type { ThumbPiece } from './analysisRecord'
import type { Shot } from './shots'

export interface StructureOptions { intervalSec?: number; maxFrames?: number }
export interface StructureResult {
  durationSec: number
  width: number
  height: number
  /** the file has an audio track */
  hasAudio: boolean
  /** the audio track could be decoded, so silence ranges are real (otherwise they are empty and unknown) */
  audioReadable: boolean
  shots: Shot[]
  thumbs: ThumbPiece[]
  /** One larger picture per scene (the key frame) for the text and description readers. Never stored. */
  keyframes: Array<{ atSec: number; blob: Blob }>
  silences: Array<{ startSec: number; endSec: number }>
  framesSampled: number
  engine: 'webcodecs-worker' | 'video-element'
}
export type StructureStage = 'frames' | 'keyframes' | 'audio'
export interface FrameResult { atSec: number; thumb: string; keyframe: Blob }

export const SAMPLE_W = 64
export const SAMPLE_H = 36
export const THUMB_W = 160
export const KEYFRAME_W = 640

/** Evenly spaced sample times: at most every `intervalSec` seconds and at most `maxFrames` samples. */
export function sampleTimes(durationSec: number, o: StructureOptions = {}): number[] {
  const interval = Math.max(o.intervalSec ?? 0.5, durationSec / (o.maxFrames ?? 240))
  const out: number[] = []
  for (let t = 0; t < durationSec; t += interval) out.push(Math.round(t * 1000) / 1000)
  return out.length ? out : [0]
}
