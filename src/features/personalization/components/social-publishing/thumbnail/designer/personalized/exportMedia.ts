/**
 * Export a design as an animated GIF plus its matching static fallback, within an email file-size limit.
 * Reuses the app's GIF encoder (src/lib/outreach/gifEncode.js via encodeGif, which runs in a worker when it can).
 * Rendering and encoding are injectable so the logic is testable without a browser.
 *
 * The first GIF frame is exactly the still image, which is also returned as the fallback for email apps that do not animate GIFs.
 */
import { animationFrames, type Compiled } from './compile'
import { degradeSteps, EMAIL_GIF_DEFAULT, EMAIL_GIF_MAX_BYTES, frameCount, type GifSettings } from './gifPlan'
import type { DesignProject } from '../model'
import { ensureTemplateFonts } from './templateFonts'
import type { RenderAssets } from '../render'

export interface GifExportOptions {
  /** Starting settings (defaults to the email preset: 600x338, 3 s, 8 fps, 256 colours). */
  settings?: Partial<GifSettings>
  maxBytes?: number
  /** Real video pictures to use as the moving background (one per step). */
  backgrounds?: string[]
  /** Reduce size automatically when over the limit. When false, a too-big GIF is returned as is and flagged. */
  autoReduce?: boolean
  signal?: AbortSignal
  onProgress?: (message: string) => void
}
export interface GifExportResult {
  gif: Blob
  /** The first frame as a JPEG: the fallback for email apps that show only a static picture. */
  still: Blob
  settings: GifSettings
  frames: number
  bytes: number
  maxBytes: number
  fits: boolean
  /** Settings that were lowered to fit, for the user to see. */
  reduced: string[]
  attempts: number
}
export interface ExportDeps {
  renderRgba: (project: DesignProject, assets: RenderAssets, width: number, height: number) => Uint8ClampedArray
  renderJpeg: (project: DesignProject, assets: RenderAssets, width: number, height: number) => Promise<Blob>
  encode: (frames: Uint8ClampedArray[], width: number, height: number, fps: number, o: { maxBytes: number; colors: number; signal?: AbortSignal }) => Promise<Blob>
}

const heightFor = (p: DesignProject, w: number) => Math.max(2, Math.round((w * p.height) / p.width))
/** The animation renderer draws at most this many frames, so a longer or faster request is shortened to match what is really made. */
export const MAX_GIF_FRAMES = 60
const framesFor = (s: GifSettings) => Math.min(MAX_GIF_FRAMES, frameCount(s))
/** Every frame is held as raw pixels (4 bytes each) before it is encoded, so a size and length that would need more than about 400 MB is skipped. */
export const GIF_PIXEL_BUDGET = 100_000_000
const aborted = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

export function describeReduction(from: GifSettings, to: GifSettings): string[] {
  const out: string[] = []
  if (to.width !== from.width) out.push(`size ${from.width}×${from.height} → ${to.width}×${to.height}`)
  if (to.fps !== from.fps) out.push(`${from.fps} → ${to.fps} frames a second`)
  if (to.seconds !== from.seconds) out.push(`${from.seconds} → ${to.seconds} seconds`)
  if (to.colors !== from.colors) out.push(`${from.colors} → ${to.colors} colours`)
  return out
}

export async function exportGif(c: Compiled, assets: RenderAssets, deps: ExportDeps, o: GifExportOptions = {}): Promise<GifExportResult> {
  if (o.signal?.aborted) throw aborted()
  // Wait for the fonts, but let Cancel end this wait without cancelling the font load other exports share.
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => reject(aborted())
    o.signal?.addEventListener('abort', onAbort, { once: true })
    ensureTemplateFonts().then(resolve, resolve).finally(() => o.signal?.removeEventListener('abort', onAbort))
  })
  const start: GifSettings = { ...EMAIL_GIF_DEFAULT, ...o.settings }
  start.height = heightFor(c.project, start.width)
  const maxBytes = o.maxBytes ?? EMAIL_GIF_MAX_BYTES
  const steps = o.autoReduce === false ? [start] : degradeSteps(start).map((s) => ({ ...s, height: heightFor(c.project, s.width) }))
  const cache = new Map<string, Uint8ClampedArray[]>()
  let last: { settings: GifSettings; blob: Blob } | null = null
  let attempts = 0
  for (const s of steps) {
    if (o.signal?.aborted) throw aborted()
    const n = framesFor(s)
    if (s.width * s.height * n > GIF_PIXEL_BUDGET) continue // would need too much memory: try the next, smaller step
    attempts++
    o.onProgress?.(`Making the GIF (${s.width}×${s.height}, ${s.fps} fps, ${s.colors} colours)…`)
    const key = `${s.width}x${n}`
    let rgba = cache.get(key)
    if (!rgba) {
      rgba = animationFrames(c, n, { backgrounds: o.backgrounds }).map((f) => deps.renderRgba(f, assets, s.width, s.height))
      cache.set(key, rgba)
    }
    // The encoder is given no size limit of its own: this loop is the one place that lowers settings, so what is
    // reported (and shown to the person) is exactly what was made, and a "keep my settings" export is never changed.
    const blob = await deps.encode(rgba, s.width, s.height, n / s.seconds, { maxBytes: Infinity, colors: s.colors, signal: o.signal })
    if (o.signal?.aborted) throw aborted()
    last = { settings: s, blob }
    if (blob.size <= maxBytes) break
  }
  if (!last) throw new Error('This size is too large for a GIF. Choose a smaller size, or a shorter or slower animation.')
  const { settings, blob } = last
  const n = framesFor(settings)
  const first = animationFrames(c, n, { backgrounds: o.backgrounds })[0]
  const still = await deps.renderJpeg(first, assets, settings.width, settings.height)
  if (o.signal?.aborted) throw aborted()
  const reduced = describeReduction(start, settings)
  if (frameCount(start) > MAX_GIF_FRAMES) reduced.push(`limited to ${MAX_GIF_FRAMES} frames`)
  return { gif: blob, still, settings, frames: n, bytes: blob.size, maxBytes, fits: blob.size <= maxBytes, reduced, attempts }
}

/** Browser implementations: draw with the same renderer as the editor, encode with the app's worker-backed GIF encoder. */
export async function browserDeps(): Promise<ExportDeps> {
  const { renderProject } = await import('../render')
  // @ts-expect-error plain JS module
  const { encodeGif } = await import('../../../../../../../lib/outreach/thumbnail.js')
  const draw = (p: DesignProject, assets: RenderAssets, w: number, h: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Drawing is not supported in this browser.')
    ctx.scale(w / p.width, h / p.height)
    renderProject(ctx, p, assets)
    return { canvas, ctx }
  }
  return {
    renderRgba: (p, assets, w, h) => { const { ctx } = draw(p, assets, w, h); ctx.setTransform(1, 0, 0, 1, 0, 0); return ctx.getImageData(0, 0, w, h).data },
    renderJpeg: (p, assets, w, h) => new Promise((resolve, reject) => draw(p, assets, w, h).canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The still picture could not be made.'))), 'image/jpeg', 0.88)),
    encode: (frames, w, h, fps, o) => encodeGif(frames, w, h, fps, { maxBytes: o.maxBytes, colors: o.colors, signal: o.signal }),
  }
}
