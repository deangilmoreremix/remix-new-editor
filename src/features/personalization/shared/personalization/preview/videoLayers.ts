/**
 * Extra video clips placed on the frame (`settings.videoLayers`): picture-in-picture, a second camera, a screen recording.
 *
 * They are overlay items like shapes and Lottie clips (see `overlayItems.ts`): selectable on the stage, move/resize/rotate, lock,
 * hide, reorder, keyframes. The composition draws each with the same `@remotion/media` `<Video>` as the main clip, so the browser
 * export decodes the same frames and (unless muted) mixes the same sound as the live preview.
 *
 * Pure data and functions (no React). Optional on the settings: a project without `videoLayers` is unchanged.
 */
import { normalizeKeyframes, type LayerKeyframe } from './keyframes'
import { MAX_VIDEO_RATE, MIN_VIDEO_RATE } from './videoTiming'

export const MAX_VIDEO_LAYERS = 4

export interface VideoLayer {
  id: string
  /** Title shown in the editor. */
  name: string
  /** http(s), blob: or same-origin path. Never javascript: or data: URLs. */
  src: string
  visible: boolean
  /** Centre as 0..1 fractions of the frame; width as a fraction of the frame width. Height = width * compW / aspect. */
  x: number
  y: number
  width: number
  /** Width / height of the box the clip is drawn in (the clip is cropped to fill it). */
  aspect: number
  rotation: number
  opacity: number
  /** Corner radius as a fraction of the box's shorter side (0..0.5). */
  radius: number
  /** Seconds of the clip to skip at the start. */
  trimStart: number
  /** Playback speed 0.25..4. */
  rate: number
  muted: boolean
  /** 0..1 */
  volume: number
  /** First frame (on the video clock) the layer shows, and the last (absent = to the end). */
  startFrame: number
  endFrame?: number
  /** Drawn above the text layers. */
  front?: boolean
  locked?: boolean
  keyframes?: LayerKeyframe[]
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const num = (v: unknown, fallback: number, lo: number, hi: number) => (fin(v) ? clamp(v, lo, hi) : fallback)

/** Only addresses the browser can load as a video without running script. */
export function isSafeVideoSrc(src: unknown): src is string {
  if (typeof src !== 'string') return false
  const s = src.trim()
  if (!s || s.length > 4000) return false
  if (/^(https?:|blob:)/i.test(s)) return true
  return s.startsWith('/') && !s.startsWith('//')
}

export function defaultVideoLayer(id: string, name: string, src: string, over: Partial<VideoLayer> = {}): VideoLayer {
  return { id, name: name.slice(0, 80), src, visible: true, x: 0.78, y: 0.76, width: 0.32, aspect: 16 / 9, rotation: 0, opacity: 1, radius: 0.06, trimStart: 0, rate: 1, muted: true, volume: 1, startFrame: 0, ...over }
}

export function normalizeVideoLayers(raw: unknown): VideoLayer[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: VideoLayer[] = []
  const seen = new Set<string>()
  for (const r of raw.slice(0, MAX_VIDEO_LAYERS)) {
    if (!isRecord(r) || typeof r.id !== 'string' || !r.id || seen.has(r.id) || !isSafeVideoSrc(r.src)) continue
    seen.add(r.id)
    const layer = defaultVideoLayer(r.id, typeof r.name === 'string' && r.name ? r.name : 'Video', r.src.trim(), {
      visible: r.visible !== false,
      x: num(r.x, 0.78, -0.5, 1.5),
      y: num(r.y, 0.76, -0.5, 1.5),
      width: num(r.width, 0.32, 0.02, 2),
      aspect: num(r.aspect, 16 / 9, 0.2, 5),
      rotation: num(r.rotation, 0, -180, 180),
      opacity: num(r.opacity, 1, 0, 1),
      radius: num(r.radius, 0.06, 0, 0.5),
      trimStart: num(r.trimStart, 0, 0, 36000),
      rate: num(r.rate, 1, MIN_VIDEO_RATE, MAX_VIDEO_RATE),
      muted: r.muted !== false,
      volume: num(r.volume, 1, 0, 1),
      startFrame: Math.round(num(r.startFrame, 0, 0, 360000)),
    })
    if (fin(r.endFrame)) layer.endFrame = Math.max(layer.startFrame, Math.round(clamp(r.endFrame, 0, 360000)))
    if (r.front === true) layer.front = true
    if (r.locked === true) layer.locked = true
    const kfs = normalizeKeyframes(r.keyframes)
    if (kfs) layer.keyframes = kfs
    out.push(layer)
  }
  return out.length ? out : undefined
}

/** The layer's box in composition px (before rotation). */
export function videoLayerBoxPx(layer: Pick<VideoLayer, 'width' | 'aspect'>, compW: number): { width: number; height: number } {
  const w = Math.max(1, Math.round(layer.width * compW))
  return { width: w, height: Math.max(1, Math.round(w / Math.max(0.05, layer.aspect))) }
}

export function nextVideoLayerId(existing: readonly Pick<VideoLayer, 'id'>[]): string {
  const used = new Set(existing.map((c) => c.id))
  for (let i = 1; ; i++) if (!used.has(`videolayer-${i}`)) return `videolayer-${i}`
}
