/**
 * Business footage placed INSIDE the personalized video, beside the source footage: a picture-in-picture inset, a framed window, or a
 * full-frame cut-in (B-roll). Pure data and helpers, so the preview, the export and the editor read the same box and the same timing.
 *
 * A clip is something a customer brought in on purpose: a discovered business video they confirmed they may use, fetched into this
 * browser tab. Nothing here downloads anything. The file lives in this tab only, so a saved project keeps the clip's settings and its
 * website address, and asks to bring the file in again after a reload (`url` is empty until then).
 */
import type { OverlayMediaRole } from './mediaRoles'

export type ClipMode = 'pip' | 'window' | 'broll'
export type ClipCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center'

export interface PreviewClip {
  id: string
  /** Where this tab plays the file from: a blob address made after the file was brought in. Empty until it is (for example after a reload). */
  url: string
  /** The https address of the video file the website published. */
  mediaUrl: string
  /** The page the video was published on. */
  sourceUrl?: string
  title: string
  /** The discovered video this came from, so a repeated discovery can match it. */
  videoId?: string
  mode: ClipMode
  /** When it appears, in seconds on the video's own clock. */
  startSec: number
  /** How long it stays on screen, in seconds. */
  durationSec: number
  /** Where in the clip it starts playing, in seconds. */
  trimStartSec: number
  /** Where the box sits (picture-in-picture and window only). */
  corner: ClipCorner
  /** Box width as a percent of the frame width (picture-in-picture and window only). */
  sizePct: number
  /** 0..1. The clip's own sound is off unless the customer turns it up. */
  volume: number
}

/**
 * Where footage sits in the stack. A full-frame cut-in replaces the picture, so it sits BEHIND every layer, like the source video it replaces; a
 * picture-in-picture or a window floats OVER every photo, logo and text layer (the highest of those reaches 6599) and under the captions (9000) and
 * the end card (10000). The export stacks by drawing order and the browser preview by z-index, so the composition draws cut-ins before the layers and
 * insets after them, and a cut-in carries NO z-index of its own (it is then painted in drawing order among the layers with a low z-index, exactly as
 * the export does) while an inset has a z-index above all the layers. With both agreeing, a frame is the same in the preview and in the downloaded file.
 */
export const CLIP_OVER_Z_INDEX = 7000
export type ClipGroup = 'behind' | 'over'
export const clipGroup = (c: Pick<PreviewClip, 'mode'>): ClipGroup => (c.mode === 'broll' ? 'behind' : 'over')
export const clipZIndex = (c: Pick<PreviewClip, 'mode'>, index: number): number | undefined => (clipGroup(c) === 'behind' ? undefined : CLIP_OVER_Z_INDEX + index)
export const MAX_CLIPS = 6
export const CLIP_MODE_LABEL: Record<ClipMode, string> = { pip: 'Picture-in-picture', window: 'Framed window', broll: 'Full-screen cut-in' }
export const CLIP_MODE_HINT: Record<ClipMode, string> = {
  pip: 'A small inset in a corner, over your video.',
  window: 'A larger framed window in the middle of the frame.',
  broll: 'Covers the whole frame for a few seconds, then returns to your video.',
}
export const CLIP_CORNER_LABEL: Record<ClipCorner, string> = {
  'bottom-right': 'Bottom right', 'bottom-left': 'Bottom left', 'top-right': 'Top right', 'top-left': 'Top left', center: 'Centre',
}

const MODES: readonly ClipMode[] = ['pip', 'window', 'broll']
const CORNERS: readonly ClipCorner[] = ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'center']
const isMode = (v: unknown): v is ClipMode => typeof v === 'string' && (MODES as readonly string[]).includes(v)
const isCorner = (v: unknown): v is ClipCorner => typeof v === 'string' && (CORNERS as readonly string[]).includes(v)
const num = (v: unknown, lo: number, hi: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback)
const isHttps = (v: unknown): v is string => typeof v === 'string' && /^https:\/\//i.test(v) && v.length <= 1200

/** Blob addresses created in THIS page session. A blob address saved by an earlier session points at nothing, so it is never trusted. */
const liveBlobs = new Set<string>()
export const registerClipBlob = (url: string): void => { if (url.startsWith('blob:')) liveBlobs.add(url) }
export const forgetClipBlob = (url: string): void => { liveBlobs.delete(url) }

/** The role a clip plays in the stacking order: a cut-in covers the frame, the others float over the footage. */
export function clipRole(c: Pick<PreviewClip, 'mode'>): OverlayMediaRole {
  return c.mode === 'broll' ? 'full-frame-replacement' : 'picture-in-picture'
}

/** Sensible starting values for a mode, so a clip added with one click lands somewhere good for the frame's shape. */
export function clipDefaults(mode: ClipMode, aspect: number | null): Pick<PreviewClip, 'corner' | 'sizePct' | 'startSec' | 'durationSec'> {
  const portrait = aspect !== null && aspect < 0.9
  if (mode === 'broll') return { corner: 'center', sizePct: 100, startSec: 2, durationSec: 4 }
  if (mode === 'window') return { corner: 'center', sizePct: portrait ? 84 : 62, startSec: 1, durationSec: 5 }
  return { corner: 'bottom-right', sizePct: portrait ? 44 : 30, startSec: 0, durationSec: 6 }
}

export function newClip(input: {
  id: string; mediaUrl: string; url: string; title: string; sourceUrl?: string; videoId?: string; mode: ClipMode; aspect: number | null
  videoSeconds?: number; clipSeconds?: number
}): PreviewClip {
  const d = clipDefaults(input.mode, input.aspect)
  // Never longer than the clip itself, and never past the end of the video.
  const startSec = input.videoSeconds && d.startSec >= input.videoSeconds ? 0 : d.startSec
  let durationSec = Math.min(d.durationSec, input.clipSeconds ?? d.durationSec, input.videoSeconds ? Math.max(0.5, input.videoSeconds - startSec) : d.durationSec)
  durationSec = Math.max(0.5, durationSec)
  registerClipBlob(input.url)
  return {
    id: input.id, url: input.url, mediaUrl: input.mediaUrl, ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}), title: input.title.slice(0, 160),
    ...(input.videoId ? { videoId: input.videoId } : {}), mode: input.mode, startSec, durationSec, trimStartSec: 0, corner: d.corner, sizePct: d.sizePct, volume: 0,
  }
}

/** Saved settings back into a safe list. A clip without a website address to bring it from again is dropped; a stale blob address is blanked. */
export function normalizeClips(raw: unknown): PreviewClip[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: PreviewClip[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const c = r as Record<string, unknown>
    const mediaUrl = isHttps(c.mediaUrl) ? c.mediaUrl : ''
    const url = typeof c.url === 'string' && c.url.startsWith('blob:') && liveBlobs.has(c.url) ? c.url : ''
    if (!mediaUrl && !url) continue
    const mode: ClipMode = isMode(c.mode) ? c.mode : 'pip'
    const base = clipDefaults(mode, null)
    let id = typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 80) : `clip-${out.length + 1}`
    for (let n = 2; seen.has(id); n += 1) id = `${id.replace(/-\d+$/, '')}-${n}`
    seen.add(id)
    const clip: PreviewClip = {
      id, url, mediaUrl, title: typeof c.title === 'string' ? c.title.slice(0, 160) : 'Business video', mode,
      startSec: num(c.startSec, 0, 3600, base.startSec), durationSec: num(c.durationSec, 0.5, 600, base.durationSec), trimStartSec: num(c.trimStartSec, 0, 3600, 0),
      corner: isCorner(c.corner) ? c.corner : base.corner, sizePct: num(c.sizePct, 12, 100, base.sizePct), volume: num(c.volume, 0, 1, 0),
    }
    if (isHttps(c.sourceUrl)) clip.sourceUrl = c.sourceUrl
    if (typeof c.videoId === 'string' && c.videoId.trim()) clip.videoId = c.videoId.trim().slice(0, 80)
    out.push(clip)
    if (out.length >= MAX_CLIPS) break
  }
  return out.length ? out : undefined
}

export interface ClipBox { left: number; top: number; width: number; height: number; fullFrame: boolean; radius: number }

/** The box in composition pixels. A cut-in is the whole frame; the others are 16:9 boxes in a corner or the centre, kept inside a margin. */
export function clipBox(c: Pick<PreviewClip, 'mode' | 'corner' | 'sizePct'>, compW: number, compH: number): ClipBox {
  if (c.mode === 'broll') return { left: 0, top: 0, width: compW, height: compH, fullFrame: true, radius: 0 }
  const short = Math.min(compW, compH)
  const width = Math.round(Math.min(compW * 0.96, compW * (c.sizePct / 100)))
  const height = Math.round(width * 9 / 16)
  const margin = Math.round(short * 0.045)
  const left = c.corner === 'center' ? Math.round((compW - width) / 2) : c.corner.endsWith('left') ? margin : compW - width - margin
  const top = c.corner === 'center' ? Math.round((compH - height) / 2) : c.corner.startsWith('top') ? margin : compH - height - margin
  // A large inset in a corner would run past the opposite edge, so the box is kept inside the frame.
  return { left: Math.min(Math.max(0, left), Math.max(0, compW - width)), top: Math.min(Math.max(0, top), Math.max(0, compH - height)), width, height, fullFrame: false, radius: Math.round(short * 0.02) }
}

/** The clip's place on the video's own clock, in frames, kept inside the video. */
export function clipFrames(c: Pick<PreviewClip, 'startSec' | 'durationSec'>, fps: number, totalFrames?: number): { from: number; duration: number } {
  const from = Math.max(0, Math.round(c.startSec * fps))
  let duration = Math.max(1, Math.round(c.durationSec * fps))
  if (totalFrames !== undefined && totalFrames > 0) duration = Math.max(1, Math.min(duration, totalFrames - from))
  return { from, duration }
}

/** What would stop a clip showing, in plain words (empty when it is fine). */
export function clipProblems(c: PreviewClip, videoSeconds?: number): string[] {
  const out: string[] = []
  if (!c.url) out.push('The file is not loaded in this tab. Bring it in again.')
  if (videoSeconds && c.startSec >= videoSeconds) out.push('It starts after your video ends.')
  else if (videoSeconds && c.startSec + c.durationSec > videoSeconds + 0.05) out.push('It runs past the end of your video, so it is cut short.')
  return out
}
