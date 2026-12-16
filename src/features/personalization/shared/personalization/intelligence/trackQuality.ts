/**
 * Subject-aware checks over TIME. The static layout check compares overlays with fixed zones; with a subject track it can
 * compare each overlay (moved by its keyframes) with where the subject actually is at each moment, and say when.
 */
import type { PreviewLayer } from '../preview/types'
import type { QualityIssue } from '../preview/placement/types'
import { focusAt } from '../preview/focusTrack'
import { keyframeStateFor } from '../preview/keyframes'
import { layerBoxMetrics } from '../guided/overlayGeometry'
import { buildTrack, chooseSamples, planAvoidKeyframes, rectAt, sourceRectToComposition, type Priority, type Rect, type SubjectTrack } from './subjectTrack'
import type { StoredTracking } from './trackStore'

export const TRACKED_KINDS: ReadonlySet<string> = new Set(['businessName', 'headline', 'tagline', 'offer', 'cta', 'logo', 'productImage', 'serviceImage'])
const IMAGE_KINDS: ReadonlySet<string> = new Set(['logo', 'productImage', 'serviceImage'])
const NAME: Record<string, string> = { businessName: 'Business name', headline: 'Headline', tagline: 'Tagline', offer: 'Offer', cta: 'Call to action', logo: 'Logo', productImage: 'Product image', serviceImage: 'Service image' }
/** Share of a layer's own area that must lie on the subject before it counts as covering it (matches the static check). */
export const OVERLAP_RATIO = 0.1

export const trackFromStored = (s: StoredTracking | null | undefined): SubjectTrack | null =>
  s ? buildTrack(chooseSamples(s.frames, s.priority), s.duration, s.src, { smoothing: s.smoothing }) : null

type Geo = { width: number; height: number; fps: number; durationInFrames: number; videoFocus?: { x: number; y: number }; videoFocusTrack?: import('../preview/focusTrack').FocusPoint[] }

/** The subject in composition space at time t (accounts for a moving crop), or null when unknown. */
export function subjectInComposition(track: SubjectTrack, t: number, g: Geo): Rect | null {
  const r = rectAt(track, t)
  return r ? sourceRectToComposition(r, track.src, { w: g.width, h: g.height }, focusAt(g, Math.round(t * g.fps)) ?? { x: 0.5, y: 0.5 }) : null
}

const inter = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/** Issues for overlays that sit on the subject at some moment, each with the seconds it happens. Keyframed moves are respected. */
export function trackOverlapIssues(track: SubjectTrack, layers: PreviewLayer[], g: Geo, step = 0.3): QualityIssue[] {
  const issues: QualityIssue[] = []
  for (const l of layers) {
    if (!l.visible || !TRACKED_KINDS.has(l.kind)) continue
    const m = layerBoxMetrics(l, g.width, g.height, l.text)
    const rest: Rect = { x: m.leftPx / g.width, y: m.topPx / g.height, w: m.widthPx / g.width, h: m.heightPx / g.height }
    const area = rest.w * rest.h
    if (area <= 0) continue
    const t0 = l.startFrame / g.fps, t1 = Math.min(g.durationInFrames, l.endFrame ?? g.durationInFrames) / g.fps
    let runStart: number | null = null, last = t0
    const close = () => {
      if (runStart == null) return
      const isImg = IMAGE_KINDS.has(l.kind)
      const span = last - runStart < 0.05 ? `at ${runStart.toFixed(1)} s` : `from ${runStart.toFixed(1)} s to ${last.toFixed(1)} s`
      issues.push({ code: isImg && l.kind !== 'logo' ? 'media-over-subject' : 'text-over-subject', severity: 'adjust', layerId: l.id, tStart: runStart, tEnd: last, fixable: false, source: 'track',
        message: `${NAME[l.kind] ?? l.kind} covers the subject ${span}.` })
      runStart = null
    }
    for (let t = t0; t <= t1 + 1e-6; t += step) {
      last = Math.min(t, t1)
      const s = subjectInComposition(track, t, g)
      let hit = false
      if (s) {
        const k = keyframeStateFor(l.keyframes, Math.round(t * g.fps) - 0)
        const box: Rect = { x: rest.x + k.dx, y: rest.y + k.dy, w: rest.w, h: rest.h }
        hit = inter(box, s) / area > OVERLAP_RATIO
      }
      if (hit) runStart ??= t
      else close()
    }
    close()
  }
  return issues
}

/** One fractional rect (left/top/right/bottom) covering the subject during the caption pages, for the caption clearance code. */
export function captionSubjectRect(track: SubjectTrack, g: Geo, windowsMs: { startMs: number; endMs: number }[]): { left: number; top: number; right: number; bottom: number } | null {
  const rects: Rect[] = []
  for (const w of windowsMs) for (let t = w.startMs / 1000; t <= w.endMs / 1000 + 1e-6; t += 0.4) { const s = subjectInComposition(track, t, g); if (s) rects.push(s) }
  if (!rects.length) return null
  const c = (v: number) => Math.min(1, Math.max(0, v))
  const left = c(Math.min(...rects.map((r) => r.x))), top = c(Math.min(...rects.map((r) => r.y)))
  const right = c(Math.max(...rects.map((r) => r.x + r.w))), bottom = c(Math.max(...rects.map((r) => r.y + r.h)))
  return right - left > 0.02 && bottom - top > 0.02 ? { left, top, right, bottom } : null
}
/** Keyframes that keep one layer off the subject while it is visible (shared by the panel and the layout check's Fix). */
export function avoidPlanForLayer(l: PreviewLayer, track: SubjectTrack, g: Geo, opts: { margin?: number; smoothing?: number } = {}) {
  const m = layerBoxMetrics(l, g.width, g.height, l.text)
  const box: Rect = { x: m.leftPx / g.width, y: m.topPx / g.height, w: m.widthPx / g.width, h: m.heightPx / g.height }
  return planAvoidKeyframes(box, (t) => subjectInComposition(track, t, g), { fps: g.fps, duration: g.durationInFrames / g.fps, startFrame: l.startFrame, endFrame: l.endFrame, margin: opts.margin, smoothing: opts.smoothing })
}

/** Whether the automatic fix may touch this layer: never a locked, hand-placed or already-keyframed one. */
export const mayAutoMove = (l: PreviewLayer): boolean => !l.locked && l.placementSource !== 'manual' && !l.keyframes?.length
export type { Priority }
