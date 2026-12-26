/**
 * Animated GIF export planning: which frames, how big, and when a project cannot be a GIF. Light on purpose (no renderer import),
 * so the export settings panel can use it without pulling the renderer into the main bundle. The encoder is in `gifExport.ts`.
 */
import { GIF_MAX_WIDTH } from './exportPrefs'
import { hasLibraryAnimations } from './preview/libraryAnimations'
import { totalDurationInFrames } from './preview/presets'

export const GIF_EXPORT_LIMITS = Object.freeze({ maxWidth: GIF_MAX_WIDTH, delayMs: 80, maxFrames: 400, chunk: 16 })
/** Frames per second of the GIF (delay is 80 ms = 8 hundredths of a second). */
export const GIF_EXPORT_FPS = 1000 / GIF_EXPORT_LIMITS.delayMs

export interface GifExportPlan {
  /** Composition frame drawn for each GIF frame, in order. */
  frames: number[]
  /** Pixel size of the GIF and the renderer scale that gives it. */
  width: number
  height: number
  scale: number
  seconds: number
}

/** Which composition frames become GIF frames, and the output size. `null` when the clip is too long for a GIF. */
export function planGifExport(settings: { width: number; height: number; fps: number }, totalFrames: number): GifExportPlan | null {
  const fps = settings.fps > 0 ? settings.fps : 30
  const seconds = Math.max(1, totalFrames) / fps
  const count = Math.max(1, Math.round(seconds * GIF_EXPORT_FPS))
  if (count > GIF_EXPORT_LIMITS.maxFrames) return null
  const frames = Array.from({ length: count }, (_, i) => Math.min(totalFrames - 1, Math.max(0, Math.round((i * fps) / GIF_EXPORT_FPS))))
  const scale = Math.min(1, GIF_EXPORT_LIMITS.maxWidth / Math.max(1, settings.width))
  const even = (n: number) => Math.max(2, Math.round(n))
  return { frames, width: even(settings.width * scale), height: even(settings.height * scale), scale, seconds }
}

/** Why a project cannot be a GIF, or null when it can. */
export function gifBlocker(settings: Parameters<typeof totalDurationInFrames>[0] & Parameters<typeof hasLibraryAnimations>[0] & { width: number; height: number; fps: number } | undefined | null): string | null {
  if (!settings) return null
  if (hasLibraryAnimations(settings)) return 'GIF is not available for projects that use Timeline library animations (they are drawn in a second pass that cannot be written as GIF frames). Choose MP4 or WebM.'
  const total = totalDurationInFrames(settings)
  if (!planGifExport(settings, total)) return `A GIF can be at most ${Math.floor(GIF_EXPORT_LIMITS.maxFrames / GIF_EXPORT_FPS)} seconds long. Shorten the video or choose MP4 or WebM.`
  return null
}

