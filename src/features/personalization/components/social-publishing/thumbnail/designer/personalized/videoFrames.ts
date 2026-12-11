/**
 * Frame extraction in the browser with its OWN video element, so the page's player is never disturbed.
 * Everything temporary is released: the object URL, the video, the canvases and (optionally) the face model.
 */
import { candidateTimes, pickFrames, sampleCount, type Box, type PickResult, type SampledFrame } from './framePick'

export interface ExtractOptions { count?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void; detectFaces?: boolean }
export interface ExtractResult extends PickResult { duration: number; width: number; height: number; thumbs: Record<number, string>; note: string | null }
export type SeekDraw = (time: number, width: number) => Promise<{ ctx: CanvasRenderingContext2D; canvas: HTMLCanvasElement }>
export interface FrameSource { capture(time: number, maxWidth?: number): Promise<string>; dispose(): void; duration: number; width: number; height: number; /** Seeks and draws a small copy for scoring; used by extractBest. */ seekDraw?: SeekDraw }

const abortError = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

function seek(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const off = () => { v.removeEventListener('seeked', done); v.removeEventListener('error', fail); v.removeEventListener('emptied', gone); v.removeEventListener('abort', gone) }
    const done = () => { off(); resolve() }
    const fail = () => { off(); reject(new Error('The video could not be read at that point.')) }
    // Releasing the video (load() with no source) drops a queued seeked event, so a waiting seek must end here instead of hanging.
    const gone = () => { off(); reject(Object.assign(new Error('Cancelled'), { name: 'AbortError' })) }
    v.addEventListener('seeked', done); v.addEventListener('error', fail); v.addEventListener('emptied', gone); v.addEventListener('abort', gone)
    v.currentTime = Math.min(Math.max(0, t), Math.max(0, (v.duration || t) - 0.05))
  })
}

/** Opens a video (File, Blob or URL) in a private element. Call dispose() when finished. */
export async function openFrameSource(src: File | Blob | string): Promise<FrameSource> {
  const v = document.createElement('video')
  v.muted = true; v.playsInline = true; v.preload = 'auto'
  let objectUrl: string | null = null
  if (typeof src === 'string') { if (!src.startsWith('blob:') && !src.startsWith('data:')) v.crossOrigin = 'anonymous'; v.src = src } else { objectUrl = URL.createObjectURL(src); v.src = objectUrl }
  const release = () => { try { v.removeAttribute('src'); v.load() } catch { /* already released */ } if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null } }
  try {
    await new Promise<void>((resolve, reject) => {
      v.onloadedmetadata = () => resolve()
      v.onerror = () => reject(new Error('This video could not be opened. Try an MP4 or WebM file.'))
    })
    if (!isFinite(v.duration) || v.duration <= 0) throw new Error('This video has no length the browser can read.')
  } catch (e) { release(); throw e }
  const canvas = document.createElement('canvas')
  const draw = (w: number) => {
    const k = Math.min(1, w / v.videoWidth)
    canvas.width = Math.max(2, Math.round(v.videoWidth * k)); canvas.height = Math.max(2, Math.round(v.videoHeight * k))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Drawing is not supported in this browser.')
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
    return ctx
  }
  return {
    duration: v.duration, width: v.videoWidth, height: v.videoHeight,
    async capture(time, maxWidth = 1280) { await seek(v, time); draw(maxWidth); return canvas.toDataURL('image/jpeg', 0.92) },
    dispose() { try { v.pause() } catch { /* already released */ } release(); canvas.width = 0; canvas.height = 0 },
    seekDraw: async (t: number, w: number) => { await seek(v, t); const ctx = draw(w); return { ctx, canvas } },
  } as FrameSource
}

/** Finds a face detector without sending anything anywhere: the browser's own, else the app's local MediaPipe model (asks before downloading it). */
async function faceFinder(): Promise<{ detect: (c: HTMLCanvasElement) => Promise<Box[] | null>; close: () => void; note: string | null } | null> {
  try {
    const { nativeFaceDetectorAvailable, detectFaceBoxes } = await import('@ohb/shared/personalization/intelligence/faceZones')
    if (nativeFaceDetectorAvailable()) return { detect: (c) => detectFaceBoxes(c, c.width, c.height), close: () => {}, note: null }
  } catch { /* fall through */ }
  try {
    const { createMediaPipeDetector, boxOf } = await import('@ohb/shared/personalization/localAI/face/FaceTrackingEngine')
    const d = await createMediaPipeDetector()
    return { detect: async (c) => (await d.detect(c)).map((lm: unknown) => boxOf(lm as never) as unknown as Box).map((b: Box) => ({ x: b.x, y: b.y, w: b.w, h: b.h })), close: () => d.close(), note: null }
  } catch (e) {
    // No detector ran, so every frame keeps faces = null and is not scored as "no face".
    return { detect: async () => null, close: () => {}, note: (e as Error)?.name === 'AbortError' ? 'Face checks skipped (model not downloaded): frames were ranked by sharpness, light and contrast.' : 'Face checks are not available in this browser: frames were ranked by sharpness, light and contrast.' }
  }
}

/** Samples 12-30 frames, scores them and returns the best six. Cancellable; releases everything it opened. */
export async function extractBest(src: FrameSource, o: ExtractOptions = {}): Promise<ExtractResult> {
  const total = o.count ?? sampleCount(src.duration, navigator.hardwareConcurrency || 4)
  const times = candidateTimes(src.duration, total)
  const seekDraw = src.seekDraw
  if (!seekDraw) throw new Error('This video source cannot be sampled.') // checked first, so no detector is started for nothing
  const finder = o.detectFaces === false ? null : await faceFinder()
  const frames: SampledFrame[] = []
  const thumbs: Record<number, string> = {}
  try {
    for (let i = 0; i < times.length; i++) {
      if (o.signal?.aborted) throw abortError()
      const { ctx, canvas } = await seekDraw(times[i], 320)
      if (o.signal?.aborted) throw abortError()
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
      let faces: Box[] | null = null
      if (finder) { try { faces = await finder.detect(canvas) } catch { faces = null } }
      if (o.signal?.aborted) throw abortError()
      thumbs[times[i]] = canvas.toDataURL('image/jpeg', 0.7)
      frames.push({ time: times[i], image: { data: image.data, width: image.width, height: image.height }, faces })
      o.onProgress?.(i + 1, times.length)
    }
  } finally { finder?.close() }
  if (o.signal?.aborted) throw abortError()
  const picked = pickFrames(frames)
  return { ...picked, duration: src.duration, width: src.width, height: src.height, thumbs, note: finder?.note ?? (o.detectFaces === false ? 'Face checks were turned off.' : null) }
}
