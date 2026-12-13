/**
 * Trim and speed of the source video, as plain numbers the composition reads. Pure, so the preview, the browser
 * export and the tests all agree on what part of the clip plays.
 */
import type { PersonalizationPreviewSettings } from './types'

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
export function hasVideoRetiming(settings: Pick<PersonalizationPreviewSettings, 'videoTrimStart' | 'videoRate'>): boolean {
  const trim = settings.videoTrimStart
  return (typeof trim === 'number' && Number.isFinite(trim) && trim > 0) || videoPlaybackRate(settings) !== 1
}
