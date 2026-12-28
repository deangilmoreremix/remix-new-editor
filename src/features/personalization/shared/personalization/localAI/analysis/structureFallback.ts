import { detectShots, type SampledFrame } from './shots'
import { silentRanges } from './silences'
import { KEYFRAME_W, SAMPLE_H, SAMPLE_W, THUMB_W, sampleTimes, type FrameResult, type StructureOptions, type StructureResult } from './structureTypes'

/**
 * The same reading through a <video> element, for browsers without WebCodecs (or where the worker cannot start). Slower and on the
 * main thread, so it is only used when the worker path is not available.
 */
const abort = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })
const blobOf = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No picture'))), 'image/jpeg', q))

function openVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video')
    v.muted = true; v.preload = 'auto'
    v.onloadeddata = () => resolve(v)
    v.onerror = () => reject(new Error('This browser cannot play this video, so it could not be analysed.'))
    v.src = url
  })
}
const seek = (v: HTMLVideoElement, t: number) => new Promise<void>((res) => { v.onseeked = () => res(); v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.01)) })
function draw(v: HTMLVideoElement, w: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = Math.max(1, Math.round(w * (v.videoHeight / v.videoWidth)))
  c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
  return c
}

export async function structureOnMainThread(file: Blob, o: StructureOptions & { signal?: AbortSignal; onProgress?: (stage: string, p: number) => void } = {}): Promise<StructureResult> {
  const url = URL.createObjectURL(file)
  try {
    const v = await openVideo(url)
    const durationSec = v.duration
    const times = sampleTimes(durationSec, o)
    const sc = document.createElement('canvas'); sc.width = SAMPLE_W; sc.height = SAMPLE_H
    const sctx = sc.getContext('2d', { willReadFrequently: true })!
    const frames: SampledFrame[] = []
    for (const [i, t] of times.entries()) {
      if (o.signal?.aborted) throw abort()
      await seek(v, t)
      sctx.drawImage(v, 0, 0, SAMPLE_W, SAMPLE_H)
      frames.push({ t, width: SAMPLE_W, height: SAMPLE_H, data: sctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data })
      o.onProgress?.('frames', (i + 1) / times.length)
    }
    const shots = detectShots(frames, durationSec)
    const thumbs: StructureResult['thumbs'] = []
    const keyframes: StructureResult['keyframes'] = []
    for (const s of shots) {
      if (o.signal?.aborted) throw abort()
      await seek(v, s.keyFrameSec)
      const big = draw(v, Math.min(KEYFRAME_W, v.videoWidth))
      keyframes.push({ atSec: s.keyFrameSec, blob: await blobOf(big, 0.85) })
      thumbs.push({ atSec: s.keyFrameSec, url: draw(v, THUMB_W) .toDataURL('image/jpeg', 0.7) })
    }
    let hasAudio = false, audioReadable = false
    let silences: StructureResult['silences'] = []
    try {
      const Ctx = globalThis.AudioContext || (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Ctx) {
        const ctx = new Ctx()
        try {
          const buf = await ctx.decodeAudioData(await file.arrayBuffer())
          hasAudio = buf.length > 0; audioReadable = true
          silences = silentRanges(buf.getChannelData(0), buf.sampleRate)
        } finally { void ctx.close?.() }
      }
    } catch { /* no decodable audio: reported as no audio, nothing is guessed */ }
    return { durationSec, width: v.videoWidth, height: v.videoHeight, hasAudio, audioReadable, shots, thumbs, keyframes, silences, framesSampled: frames.length, engine: 'video-element' }
  } finally { URL.revokeObjectURL(url) }
}

export async function frameOnMainThread(file: Blob, atSec: number): Promise<FrameResult> {
  const url = URL.createObjectURL(file)
  try {
    const v = await openVideo(url)
    await seek(v, atSec)
    return { atSec, keyframe: await blobOf(draw(v, Math.min(KEYFRAME_W, v.videoWidth)), 0.85), thumb: draw(v, THUMB_W).toDataURL('image/jpeg', 0.7) }
  } finally { URL.revokeObjectURL(url) }
}
