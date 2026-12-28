/**
 * Frame-accurate animated GIF / WebP for the composition (slice designs3).
 *
 * Remotion 4.0.540 `AnimatedImage` (`decode-image.ts` getFrame) shows the frame whose START time is CLOSEST to the current time, so a frame is
 * visible only until half way to the next frame's start: a 1.5 s frame next to a 0.5 s frame is shown for 1.0 s and the short one for 1.0 s.
 * This wrapper decodes the picture itself (WebCodecs `ImageDecoder`, the same API Remotion uses), keeps every frame as a bitmap with its start and
 * duration, and draws the frame that CONTAINS the current time (looping over the total duration) on a canvas. It works in the Player, in the
 * still capture and in the MP4 export (a canvas is drawn by the web renderer; `delayRender` holds each frame until the bitmap is painted).
 *
 * Pure helpers (`frameTimeline`, `frameIndexAt`, `fitRect`) are exported for unit tests. When the picture cannot be decoded here (no
 * `ImageDecoder`, too many frames, too large) the component renders Remotion's own `AnimatedImage`, so nothing regresses.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatedImage, useCurrentFrame, useDelayRender, useVideoConfig } from 'remotion'

export interface TimelineFrame {
  /** Start of the frame in seconds. */
  start: number
  /** Duration of the frame in seconds (at least 1 ms). */
  duration: number
}

/** A frame without a duration (some GIFs) lasts 100 ms, as browsers show it. */
export const DEFAULT_FRAME_SECONDS = 0.1
const MAX_FRAMES = 400
const MAX_BITMAP_PIXELS = 160_000_000

/** Start times and durations from the decoder's `timestamp` / `duration` (microseconds, either may be missing). */
export function frameTimeline(raw: Array<{ timestamp: number | null; duration: number | null }>): { frames: TimelineFrame[]; total: number } {
  const frames: TimelineFrame[] = []
  let cursor = 0
  for (const r of raw) {
    const duration = r.duration && r.duration > 0 ? r.duration / 1e6 : DEFAULT_FRAME_SECONDS
    const start = r.timestamp !== null && r.timestamp !== undefined && Number.isFinite(r.timestamp) ? r.timestamp / 1e6 : cursor
    frames.push({ start, duration })
    cursor = start + duration
  }
  const last = frames[frames.length - 1]
  return { frames, total: last ? last.start + last.duration : 0 }
}

/** The index of the frame that CONTAINS `timeSeconds` (start <= t < start + duration), looping over the whole animation. */
export function frameIndexAt(frames: TimelineFrame[], total: number, timeSeconds: number, loop = true): number {
  if (frames.length === 0) return -1
  let t = Math.max(0, timeSeconds)
  if (total > 0) {
    if (loop) t = t % total
    else if (t >= total) return frames.length - 1
  }
  // Last frame whose start is at or before t (frames are in time order).
  let lo = 0, hi = frames.length - 1, found = 0
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (frames[mid].start <= t + 1e-9) { found = mid; lo = mid + 1 } else hi = mid - 1
  }
  return found
}

/** Source rectangle placement for `object-fit`: where a `sw` x `sh` bitmap lands in a `cw` x `ch` canvas. */
export function fitRect(fit: 'cover' | 'contain' | 'fill', sw: number, sh: number, cw: number, ch: number): { x: number; y: number; w: number; h: number } {
  if (fit === 'fill' || sw <= 0 || sh <= 0) return { x: 0, y: 0, w: cw, h: ch }
  const k = fit === 'cover' ? Math.max(cw / sw, ch / sh) : Math.min(cw / sw, ch / sh)
  const w = sw * k, h = sh * k
  return { x: (cw - w) / 2, y: (ch - h) / 2, w, h }
}

interface Decoded {
  bitmaps: ImageBitmap[]
  frames: TimelineFrame[]
  total: number
}

type Status = 'loading' | 'ready' | 'fallback'

export interface ExactAnimatedImageProps {
  src: string
  width: number
  height: number
  fit?: 'cover' | 'contain' | 'fill'
}

async function decodeAll(src: string, signal: AbortSignal): Promise<Decoded> {
  const Decoder = (globalThis as unknown as { ImageDecoder?: new (init: unknown) => any }).ImageDecoder
  if (!Decoder) throw new Error('ImageDecoder is not available')
  const res = await fetch(src, { signal })
  if (!res.ok || !res.body) throw new Error(`could not load ${src}: ${res.status}`)
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim() || (/\.webp(\?|#|$)/i.test(src) ? 'image/webp' : 'image/gif')
  const decoder = new Decoder({ data: res.body, type })
  try {
    await decoder.tracks.ready
    const track = decoder.tracks.selectedTrack
    const count: number = track?.frameCount ?? 0
    if (count < 1 || count > MAX_FRAMES) throw new Error(`unsupported frame count ${count}`)
    const bitmaps: ImageBitmap[] = []
    const raw: Array<{ timestamp: number | null; duration: number | null }> = []
    let pixels = 0
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i, completeFramesOnly: true })
      pixels += image.displayWidth * image.displayHeight
      if (pixels > MAX_BITMAP_PIXELS) { image.close(); bitmaps.forEach((b) => b.close()); throw new Error('animation is too large to hold in memory') }
      raw.push({ timestamp: image.timestamp, duration: image.duration })
      bitmaps.push(await createImageBitmap(image))
      image.close()
    }
    const { frames, total } = frameTimeline(raw)
    return { bitmaps, frames, total }
  } finally {
    decoder.close()
  }
}

const ExactInner: React.FC<ExactAnimatedImageProps & { onFail: () => void }> = ({ src, width, height, fit = 'fill', onFail }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const { delayRender, continueRender } = useDelayRender()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [decoded, setDecoded] = useState<Decoded | null>(null)
  const [loadHandle] = useState(() => delayRender(`Decoding animated picture ${src}`))
  const released = useRef(false)
  const release = () => { if (!released.current) { released.current = true; continueRender(loadHandle) } }

  useEffect(() => {
    const controller = new AbortController()
    let live: Decoded | null = null
    decodeAll(src, controller.signal).then((d) => {
      if (controller.signal.aborted) { d.bitmaps.forEach((b) => b.close()); return }
      live = d
      setDecoded(d)
    }).catch((err) => {
      if (controller.signal.aborted) return
      console.warn('[ExactAnimatedImage] falling back to Remotion AnimatedImage:', err?.message ?? err)
      release()
      onFail()
    })
    return () => { controller.abort(); live?.bitmaps.forEach((b) => b.close()); release() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!decoded || !canvas) return
    const index = frameIndexAt(decoded.frames, decoded.total, frame / fps)
    const bitmap = decoded.bitmaps[index]
    const ctx = canvas.getContext('2d')
    if (!bitmap || !ctx) { release(); return }
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const r = fitRect(fit, bitmap.width, bitmap.height, canvas.width, canvas.height)
    ctx.drawImage(bitmap, r.x, r.y, r.w, r.h)
    release()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decoded, frame, fps, fit, width, height])

  return <canvas ref={canvasRef} data-exact-animated-image width={Math.max(1, Math.round(width))} height={Math.max(1, Math.round(height))} style={{ width, height, display: 'block' }} />
}

export const ExactAnimatedImage: React.FC<ExactAnimatedImageProps> = (props) => {
  const [status, setStatus] = useState<Status>('loading')
  if (status === 'fallback') return <AnimatedImage {...props} fit={props.fit ?? 'fill'} />
  return <ExactInner {...props} onFail={() => setStatus('fallback')} />
}

export default ExactAnimatedImage
