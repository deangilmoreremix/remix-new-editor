/**
 * Face tracking across video frames, in the browser.
 *
 * Samples frames at `fps`, finds faces with the injected detector (MediaPipe, see FaceTrackingEngine), and FOLLOWS one face: the largest one at
 * the start (or the one the person points at), then on every frame the face that overlaps the previous one most. Each frame gets a confidence and
 * flags, so a caller can stop or warn instead of processing footage where the face was lost or jumped to someone else.
 *
 * Confidence is a heuristic (overlap with the previous frame, face size, edges, head turn), not a model score: the detector does not give one.
 */
import { assessFace, boxOf, type FaceDetector, type Landmark, type TrackedFace } from './FaceTrackingEngine'

export interface FrameSource {
  duration: number
  /** The frame at time t (seconds), as something the detector can read. */
  frameAt(t: number): Promise<CanvasImageSource>
  dispose?(): void
}

export interface TrackedFrame {
  t: number
  found: boolean
  /** 0-1. 0 when no face was found. */
  confidence: number
  flags: string[]
  box?: TrackedFace['box']
  landmarks?: Landmark[]
  /** How many faces were visible (more than one is worth knowing when the wrong one could be followed). */
  faceCount: number
}

export interface FaceTrack {
  fps: number
  start: number
  end: number
  frames: TrackedFrame[]
}

export interface TrackSummary {
  frames: number
  foundFrames: number
  coverage: number
  /** Share of frames that are found AND have confidence of at least `okConfidence`. */
  okShare: number
  longestLostSec: number
  jumps: number
  multiFaceFrames: number
}

export const TRACK_RULES = { okConfidence: 0.6, jumpIou: 0.3, minCoverage: 0.9 } as const

export function iou(a: TrackedFace['box'], b: TrackedFace['box']): number {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h)
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0)
  const union = a.w * a.h + b.w * b.h - inter
  return union <= 0 ? 0 : inter / union
}

export interface TrackOptions {
  fps?: number
  start?: number
  end?: number
  /** Normalized point (0-1) inside the face to follow at the first frame; default is the largest face. */
  pick?: { x: number; y: number }
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}

const contains = (b: TrackedFace['box'], p: { x: number; y: number }) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h

export class VideoFaceTracker {
  constructor(private detector: FaceDetector) {}

  async track(source: FrameSource, o: TrackOptions = {}): Promise<FaceTrack> {
    const fps = o.fps ?? 5
    const start = Math.max(0, o.start ?? 0)
    const end = Math.min(source.duration, o.end ?? source.duration)
    const total = Math.max(1, Math.floor((end - start) * fps) + 1)
    const frames: TrackedFrame[] = []
    let prev: TrackedFace['box'] | null = null
    for (let i = 0; i < total; i++) {
      if (o.signal?.aborted) throw new Error('Cancelled.')
      const t = Math.min(end, start + i / fps)
      const img = await source.frameAt(t)
      const raw = await this.detector.detect(img)
      const faces = raw.map((landmarks) => { const box = boxOf(landmarks); return { index: 0, landmarks, box, area: box.w * box.h } })
      let chosen: (typeof faces)[number] | undefined
      let overlap = 0
      if (faces.length) {
        if (prev) {
          chosen = faces.reduce((best, f) => (iou(f.box, prev!) > iou(best.box, prev!) ? f : best), faces[0])
          overlap = iou(chosen.box, prev)
        } else {
          chosen = (o.pick && faces.find((f) => contains(f.box, o.pick!))) || faces.reduce((a, b) => (b.area > a.area ? b : a), faces[0])
          overlap = 1
        }
      }
      if (!chosen) {
        frames.push({ t, found: false, confidence: 0, flags: ['lost'], faceCount: 0 })
        continue // keep `prev`: the face may come back where it was
      }
      const flags: string[] = []
      const a = assessFace(chosen)
      if (!a.ok) flags.push(...a.reasons.map((r) => (/small/.test(r) ? 'small' : /edge/.test(r) ? 'edge' : /turned/.test(r) ? 'turned' : 'poor')))
      if (prev && overlap < TRACK_RULES.jumpIou) flags.push('jump')
      if (faces.length > 1) flags.push('multiple-faces')
      // confidence: continuity dominates; quality problems pull it down
      let confidence = 0.2 + 0.8 * Math.min(1, overlap / 0.6)
      if (flags.includes('small') || flags.includes('edge')) confidence *= 0.7
      if (flags.includes('turned')) confidence *= 0.6
      confidence = Math.max(0, Math.min(1, confidence))
      frames.push({ t, found: true, confidence, flags, box: chosen.box, landmarks: chosen.landmarks, faceCount: faces.length })
      prev = chosen.box
      o.onProgress?.(i + 1, total)
    }
    return { fps, start, end, frames }
  }
}

export function summarize(track: FaceTrack): TrackSummary {
  const f = track.frames
  const found = f.filter((x) => x.found).length
  let longest = 0, run = 0
  for (const x of f) { if (!x.found) { run++; longest = Math.max(longest, run) } else run = 0 }
  return {
    frames: f.length, foundFrames: found, coverage: f.length ? found / f.length : 0,
    okShare: f.length ? f.filter((x) => x.found && x.confidence >= TRACK_RULES.okConfidence).length / f.length : 0,
    longestLostSec: longest / track.fps, jumps: f.filter((x) => x.flags.includes('jump')).length, multiFaceFrames: f.filter((x) => x.faceCount > 1).length,
  }
}

export interface RangeVerdict { ok: boolean; reasons: string[]; summary: TrackSummary }

/**
 * Is it safe to process [start, end]? Stops short of "yes" when the face is missing for a stretch, jumped to another face, or is mostly low
 * confidence: callers should refuse or warn rather than regenerate a mouth on the wrong person.
 */
export function assessRange(track: FaceTrack, start: number, end: number, minCoverage: number = TRACK_RULES.minCoverage): RangeVerdict {
  const frames = track.frames.filter((x) => x.t >= start - 1e-6 && x.t <= end + 1e-6)
  const sub: FaceTrack = { ...track, frames }
  const s = summarize(sub)
  const reasons: string[] = []
  if (!frames.length) reasons.push('No frames were tracked for this part of the video.')
  else {
    if (s.coverage < minCoverage) reasons.push(`The face was found in only ${Math.round(s.coverage * 100)}% of this part (needs ${Math.round(minCoverage * 100)}%).`)
    if (s.longestLostSec >= 0.5) reasons.push(`The face was lost for ${s.longestLostSec.toFixed(1)} s in a row.`)
    if (s.jumps > 0) reasons.push(`The tracker jumped to a different face ${s.jumps} time${s.jumps > 1 ? 's' : ''}; check it followed the right person.`)
    if (s.okShare < 0.7 && s.coverage >= minCoverage) reasons.push('The face is often small, near the edge or turned away, so the result may look wrong.')
  }
  return { ok: reasons.length === 0, reasons, summary: s }
}

/** Light temporal smoothing of the box (exponential), so a renderer does not jitter. Landmarks are kept as detected. */
export function smoothBoxes(track: FaceTrack, alpha = 0.5): FaceTrack {
  let prev: TrackedFace['box'] | null = null
  const frames = track.frames.map((f) => {
    if (!f.box) return f
    const b: TrackedFace['box'] = prev ? { x: prev.x + alpha * (f.box.x - prev.x), y: prev.y + alpha * (f.box.y - prev.y), w: prev.w + alpha * (f.box.w - prev.w), h: prev.h + alpha * (f.box.h - prev.h) } : f.box
    prev = b
    return { ...f, box: b }
  })
  return { ...track, frames }
}

export interface TrackCache { get(key: string): Promise<FaceTrack | undefined>; set(key: string, t: FaceTrack): Promise<void> }
export function memoryTrackCache(): TrackCache { const m = new Map<string, FaceTrack>(); return { async get(k) { return m.get(k) }, async set(k, t) { m.set(k, t) } } }
export function idbTrackCache(prefix = 'personalization-face-track:'): TrackCache {
  const mem = memoryTrackCache(); const usable = typeof indexedDB !== 'undefined'
  return {
    async get(k) { if (!usable) return mem.get(k); try { return (await (await import('idb-keyval')).get<FaceTrack>(prefix + k)) ?? (await mem.get(k)) } catch { return mem.get(k) } },
    async set(k, t) { await mem.set(k, t); if (!usable) return; try { await (await import('idb-keyval')).set(prefix + k, t) } catch { /* memory only */ } },
  }
}

/** Track with a cache: the same video, range and rate is analysed once and reused (for example across many personalized variants). */
export async function trackCached(tracker: VideoFaceTracker, source: FrameSource, key: string, cache: TrackCache, o: TrackOptions = {}): Promise<{ track: FaceTrack; fromCache: boolean }> {
  const k = `${key}|${o.fps ?? 5}|${o.start ?? 0}|${o.end ?? source.duration}|${o.pick ? `${o.pick.x},${o.pick.y}` : 'auto'}`
  const hit = await cache.get(k)
  if (hit) return { track: hit, fromCache: true }
  const track = await tracker.track(source, o)
  await cache.set(k, track)
  return { track, fromCache: false }
}

/** Real frame source: a hidden <video> element, seeked to each time. The video must be same-origin or CORS-enabled. */
export async function videoFrameSource(url: string, maxSide = 640): Promise<FrameSource> {
  const v = document.createElement('video')
  v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = url
  await new Promise<void>((res, rej) => { v.onloadedmetadata = () => res(); v.onerror = () => rej(new Error('This video could not be opened.')) })
  if (!Number.isFinite(v.duration)) throw new Error('This video has no known length.')
  const k = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight))
  const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k)
  const ctx = c.getContext('2d')!
  return {
    duration: v.duration,
    async frameAt(t) {
      await new Promise<void>((res) => { v.onseeked = () => res(); v.currentTime = Math.min(v.duration, Math.max(0, t)) })
      ctx.drawImage(v, 0, 0, c.width, c.height)
      return c
    },
    dispose() { v.removeAttribute('src'); v.load() },
  }
}
