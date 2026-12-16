/**
 * Batch video rendering: one talking-photo video per prospect, through the same queue as the spoken-line batch.
 *
 * One authorized photo (the "spokesperson") is prepared once and reused for every contact; the face-animation model is loaded once. Per contact:
 * resolve the script with their own details, speak it with the local voice, animate the face from the audio, and record a WebM with the audio.
 * Recording runs in real time and needs this tab visible, so jobs run one at a time. The finished video is stored under a key (the queue's
 * checkpoint holds only small metadata), so a reload keeps finished videos.
 */
import type { BatchRecord, Processor } from './BatchPersonalizationQueue'
import type { AudioBlobStore } from './speechBatch'
import type { LocalVoiceEngine } from '../voice/LocalVoiceEngine'
import { AudioToFaceEngine, type WindowRunner } from '../face/AudioToFaceEngine'
import { recordTalkingPhoto, type MouthGeometry, type RecordOptions } from '../face/talkingPhoto'
import { validateTemplates } from '../../registry/variableRegistry'

export interface VideoJobResult { spokenText: string; durationSec: number; videoKey: string; bytes: number }

export interface Spokesperson { image: CanvasImageSource; imageSize: { w: number; h: number }; geometry: MouthGeometry }

export interface VideoBatchOptions {
  engine: Pick<LocalVoiceEngine, 'synthesize'>
  blobs: AudioBlobStore
  script: string
  voice?: string
  speed?: number
  spokesperson: Spokesperson
  /** Loads the face-animation model once; the same runner serves every job. */
  getRunner: () => Promise<WindowRunner>
  /** The canvas the recording draws on (one at a time: jobs are sequential). */
  canvas: () => HTMLCanvasElement
  /** Injectable for tests. */
  record?: (o: RecordOptions) => Promise<Blob | null>
  batchId: string
}

/** Calls `fn` once and shares the result: used so the model loads on the first job only. */
export function once<T>(fn: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null
  return () => (p ??= fn().catch((e) => { p = null; throw e }))
}

export function talkingVideoProcessor(o: VideoBatchOptions): Processor<VideoJobResult> {
  const record = o.record ?? recordTalkingPhoto
  return async (rec: BatchRecord, ctx) => {
    const issues = validateTemplates([o.script], rec.profile).filter((i) => i.severity === 'missing')
    if (issues.length) throw new Error(`Missing ${issues.map((i) => i.key).join(', ')}`)
    ctx.onProgress('Speaking…')
    const speech = await o.engine.synthesize({ script: o.script, profile: rec.profile, voice: o.voice, speed: o.speed })
    if (ctx.signal.aborted) throw new Error('Cancelled.')
    ctx.onProgress('Animating…')
    const animation = await new AudioToFaceEngine(await o.getRunner()).animate(speech.samples, speech.sampleRate, { signal: ctx.signal })
    ctx.onProgress('Recording (real time)…')
    const blob = await record({
      image: o.spokesperson.image, imageSize: o.spokesperson.imageSize, geometry: o.spokesperson.geometry, animation,
      audio: { samples: speech.samples, sampleRate: speech.sampleRate }, canvas: o.canvas(), signal: ctx.signal,
    })
    if (!blob || ctx.signal.aborted) throw new Error('Cancelled.')
    const videoKey = `${o.batchId}/${rec.id}.webm`
    await o.blobs.put(videoKey, blob)
    return { spokenText: speech.spokenText, durationSec: +speech.durationSec.toFixed(2), videoKey, bytes: blob.size }
  }
}
