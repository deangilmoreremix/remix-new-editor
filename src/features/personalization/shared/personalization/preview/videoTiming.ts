/**
 * Trim and speed of the source video, as plain numbers the composition reads. Pure, so the preview, the browser
 * export and the tests all agree on what part of the clip plays.
 */
import type { PersonalizationPreviewSettings } from './types'

export const MAX_FREEZE_SECONDS = 30

/** A stored freeze frame, or undefined unless it holds for a visible time. */
export function normalizeVideoFreeze(raw: unknown): { at: number; hold: number } | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const at = typeof r.at === 'number' && Number.isFinite(r.at) ? Math.max(0, Math.min(3600, r.at)) : NaN
  const hold = typeof r.hold === 'number' && Number.isFinite(r.hold) ? Math.min(MAX_FREEZE_SECONDS, r.hold) : NaN
  if (!Number.isFinite(at) || !Number.isFinite(hold) || hold < 0.1) return undefined
  return { at: Math.round(at * 100) / 100, hold: Math.round(hold * 100) / 100 }
}

/** The freeze in output frames (start of the hold and its length), or null when there is none. */
export function videoFreezeFrames(settings: Pick<PersonalizationPreviewSettings, 'videoFreeze' | 'fps'>): { start: number; hold: number } | null {
  const f = normalizeVideoFreeze(settings.videoFreeze)
  if (!f) return null
  const fps = settings.fps > 0 ? settings.fps : 30
  const hold = Math.round(f.hold * fps)
  return hold > 0 ? { start: Math.round(f.at * fps), hold } : null
}

export const MIN_VIDEO_RATE = 0.25
export const MAX_VIDEO_RATE = 4

export function videoPlaybackRate(settings: Pick<PersonalizationPreviewSettings, 'videoRate'>): number {
  const r = settings.videoRate
  if (typeof r !== 'number' || !Number.isFinite(r)) return 1
  return Math.min(MAX_VIDEO_RATE, Math.max(MIN_VIDEO_RATE, r))
}

/** Frames of the source to skip at the start. */
export function trimBeforeFrames(settings: Pick<PersonalizationPreviewSettings, 'videoTrimStart' | 'fps'>): number {
  const s = settings.videoTrimStart
  if (typeof s !== 'number' || !Number.isFinite(s) || s <= 0) return 0
  return Math.round(s * (settings.fps > 0 ? settings.fps : 30))
}

/**
 * The longest output length (seconds) that stays inside the source for this trim and speed:
 * the source has (duration - start) seconds left, and playing at `rate` uses `rate` source seconds per output second.
 */
export function maxOutputSeconds(sourceSeconds: number, trimStart: number, rate: number): number {
  const left = Math.max(0, sourceSeconds - Math.max(0, trimStart))
  return left / Math.min(MAX_VIDEO_RATE, Math.max(MIN_VIDEO_RATE, rate || 1))
}

/** Whether the preview plays the source video from a later point or at another speed. Lip sync is made from the whole original video, so it would not line up. */
export function hasVideoRetiming(settings: Pick<PersonalizationPreviewSettings, 'videoTrimStart' | 'videoRate'> & { videoFreeze?: { at: number; hold: number }; videoSegments?: VideoSegment[] }): boolean {
  if (normalizeVideoSegments(settings.videoSegments)) return true
  const trim = settings.videoTrimStart
  return (typeof trim === 'number' && Number.isFinite(trim) && trim > 0) || videoPlaybackRate(settings) !== 1 || normalizeVideoFreeze(settings.videoFreeze) !== undefined
}

// ── Cuts and sequence ────────────────────────────────────────────────────────────────────────────────────────
/** One stretch of the source clip: `start`..`end` in source seconds, played at `rate` (absent = 1). */
export interface VideoSegment { start: number; end: number; rate?: number }

export const MAX_VIDEO_SEGMENTS = 24
export const MIN_SEGMENT_SECONDS = 0.1

/** Saved segments, cleaned: finite numbers, end after start, rate in range, at most MAX_VIDEO_SEGMENTS. Undefined when none are left. */
export function normalizeVideoSegments(raw: unknown): VideoSegment[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: VideoSegment[] = []
  for (const r of raw.slice(0, MAX_VIDEO_SEGMENTS)) {
    if (!r || typeof r !== 'object') continue
    const s = r as Record<string, unknown>
    if (typeof s.start !== 'number' || typeof s.end !== 'number' || !Number.isFinite(s.start) || !Number.isFinite(s.end)) continue
    const start = Math.max(0, Math.min(36000, s.start))
    const end = Math.max(0, Math.min(36000, s.end))
    if (end - start < MIN_SEGMENT_SECONDS) continue
    const seg: VideoSegment = { start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100 }
    if (typeof s.rate === 'number' && Number.isFinite(s.rate) && s.rate !== 1) seg.rate = Math.min(MAX_VIDEO_RATE, Math.max(MIN_VIDEO_RATE, s.rate))
    out.push(seg)
  }
  return out.length ? out : undefined
}

export interface SegmentPlan {
  /** First output frame (on the video clock) of this segment. */
  from: number
  /** Output frames the segment plays. */
  length: number
  /** Source frames to skip at the start of the segment. */
  trimBefore: number
  rate: number
}

/** Where every segment sits on the output clock, back to back. Empty without segments. */
export function planVideoSegments(settings: Pick<PersonalizationPreviewSettings, 'videoSegments' | 'fps'>): SegmentPlan[] {
  const segs = normalizeVideoSegments(settings.videoSegments)
  if (!segs) return []
  const fps = settings.fps > 0 ? settings.fps : 30
  let from = 0
  return segs.map((s) => {
    const rate = s.rate ?? 1
    const length = Math.max(1, Math.round(((s.end - s.start) / rate) * fps))
    const plan = { from, length, trimBefore: Math.round(s.start * fps), rate }
    from += length
    return plan
  })
}

/** Output frames of all segments together (0 without segments). */
export function videoSegmentsTotalFrames(settings: Pick<PersonalizationPreviewSettings, 'videoSegments' | 'fps'>): number {
  const p = planVideoSegments(settings)
  return p.length ? p[p.length - 1].from + p[p.length - 1].length : 0
}

/** The source-clip time (seconds) shown at output frame `frame`, honouring cuts, trim, speed and freeze. Used by the luma-based text scrim. */
export function sourceSecondsAtFrame(settings: Pick<PersonalizationPreviewSettings, 'videoSegments' | 'videoTrimStart' | 'videoRate' | 'videoFreeze' | 'fps'>, frame: number): number {
  const fps = settings.fps > 0 ? settings.fps : 30
  const plan = planVideoSegments(settings)
  if (plan.length) {
    const seg = plan.find((p) => frame >= p.from && frame < p.from + p.length) ?? plan[plan.length - 1]
    const local = Math.min(seg.length - 1, Math.max(0, frame - seg.from))
    return (seg.trimBefore + local * seg.rate) / fps
  }
  return (trimBeforeFrames(settings) + frame * videoPlaybackRate(settings)) / fps
}
