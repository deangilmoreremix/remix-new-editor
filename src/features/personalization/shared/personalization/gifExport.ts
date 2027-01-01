/**
 * Animated GIF as a FINAL export format (the third choice next to MP4 and WebM). `@remotion/web-renderer` 4.0.540 has no GIF container
 * (`WebRendererContainer` is mp4 | webm | mkv | mov | wav | mp3 | aac | ogg | flac), so the file is built from the renderer's own
 * frames: `renderFramesOnWeb` draws the real composition (same code as the video export, the preview and the still), and the free
 * `gifenc` encoder (already a dependency, used by the outreach thumbnails and the player's GIF preview) writes them to a GIF in the
 * browser, one frame at a time. Nothing is uploaded; there is no sound in a GIF.
 *
 * Limits are stated, never silent: 480 px wide at most, 12.5 frames a second (a 8/100 s delay, the GIF's own time unit), at most 32 s.
 * The length in seconds matches the video (every frame of the clip plays for the same time as in the MP4).
 */
import type React from 'react'
import { createGifWriter } from '../../../../lib/playback/gifStream.js'
import { PERSONALIZATION_COMPOSITION_ID } from './finalOutput'
import { ensureMasks } from './preview/cutout/maskStore'
import { PersonalizationComposition } from './preview/PersonalizationComposition'
import { totalDurationInFrames } from './preview/presets'
import { GIF_EXPORT_FPS, GIF_EXPORT_LIMITS, gifBlocker, planGifExport } from './gifPlan'
import type { PreviewInputProps } from './preview/types'
import { keepViewerAdjustments, stripViewerOverride } from './preview/viewerOverride'
import { buildAnimatedWebp, canvasEncodesWebp, WEBP_UNSUPPORTED_MESSAGE, type WebpFrame } from './webpAnim'
import { claimRenderSlot, clampProgress, friendlyRenderError, rasterizeSvgImages, type WebExportOptions, type WebExportResult } from './webExport'

type RenderFrames = (options: {
  composition: { id: string; component: React.ComponentType<PreviewInputProps>; width: number; height: number; fps: number; durationInFrames: number; defaultProps: PreviewInputProps }
  inputProps: PreviewInputProps
  frames: number[]
  signal?: AbortSignal
  scale?: number
  licenseKey?: string
}) => Promise<Array<{ canvas: () => Promise<OffscreenCanvas> }>>

export { GIF_EXPORT_FPS, GIF_EXPORT_LIMITS, gifBlocker, planGifExport }
export type { GifExportPlan } from './gifPlan'

export interface GifExportOptions extends Pick<WebExportOptions, 'inputProps' | 'onProgress' | 'signal' | 'applyViewerAdjustments'> {
  /** Test seam: the frame renderer to use instead of @remotion/web-renderer. */
  renderFrames?: RenderFrames
  /** 'webp' writes an animated WebP (same frames, plan and limits as the GIF; frames encoded by the browser, muxed by `webpAnim.ts`). */
  animated?: 'gif' | 'webp'
  /** Test seam: encodes the scratch canvas as a still WebP. */
  encodeWebpFrame?: (canvas: HTMLCanvasElement) => Promise<Uint8Array>
}

async function canvasToWebp(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
  if (!blob || blob.type !== 'image/webp') throw new Error('This browser cannot encode WebP frames.')
  return new Uint8Array(await blob.arrayBuffer())
}

/** Never throws: every failure is a classified result, like `exportPersonalizedVideo`. */
export async function exportPersonalizedGif(options: GifExportOptions): Promise<WebExportResult> {
  const { onProgress, signal } = options
  if (typeof window === 'undefined' || typeof document === 'undefined') return { ok: false, reason: 'unsupported-browser', error: 'The GIF is made in your browser, which is not available right now.' }
  if (signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled before it started.' }
  // An animated WebP is made of canvas-encoded WebP frames: say so before rendering anything when the browser cannot (a test seam replaces the encoder).
  if (options.animated === 'webp' && !options.encodeWebpFrame && !canvasEncodesWebp()) return { ok: false, reason: 'unsupported-codec', error: WEBP_UNSUPPORTED_MESSAGE }
  const slot = claimRenderSlot()
  if (!slot) return { ok: false, reason: 'busy', error: 'Another render is still running or finishing. Try again in a moment.' }
  const forwardAbort = () => slot.controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })
  const cancelled = (): WebExportResult => ({ ok: false, reason: 'cancelled', error: 'Render cancelled.' })
  try {
    const inputProps = await rasterizeSvgImages(options.applyViewerAdjustments ? keepViewerAdjustments(options.inputProps) : stripViewerOverride(options.inputProps))
    const settings = inputProps.settings
    if (!settings) return { ok: false, reason: 'render-failed', error: 'There is nothing to export yet.' }
    const blocker = gifBlocker(settings)
    if (blocker) return { ok: false, reason: 'unsupported-codec', error: blocker }
    const total = totalDurationInFrames(settings)
    const plan = planGifExport(settings, total)
    if (!plan) return { ok: false, reason: 'render-failed', error: 'This video is too long for a GIF.' }

    if (settings.cutout?.enabled && inputProps.videoUrl && !inputProps.isImageSource) {
      try { await ensureMasks(inputProps.videoUrl, { signal: slot.controller.signal }) } catch (error) {
        if (slot.controller.signal.aborted) return cancelled()
        return { ok: false, reason: 'render-failed', error: `Background removal could not be prepared: ${error instanceof Error ? error.message : String(error)}` }
      }
    }

    let renderFrames: RenderFrames
    try {
      renderFrames = options.renderFrames ?? ((await import('@remotion/web-renderer')) as unknown as { renderFramesOnWeb: RenderFrames }).renderFramesOnWeb
    } catch (error) {
      return { ok: false, reason: 'unsupported-browser', error: `Could not load the in-browser renderer: ${error instanceof Error ? error.message : String(error)}` }
    }

    const asWebp = options.animated === 'webp'
    const writer = asWebp ? null : await createGifWriter()
    const webpFrames: WebpFrame[] = []
    const fps = settings.fps > 0 ? settings.fps : 30
    const composition = { id: PERSONALIZATION_COMPOSITION_ID, component: PersonalizationComposition, width: settings.width, height: settings.height, fps, durationInFrames: total, defaultProps: inputProps }
    const scratch = document.createElement('canvas')
    scratch.width = plan.width; scratch.height = plan.height
    const ctx = scratch.getContext('2d', { willReadFrequently: !asWebp })
    if (!ctx) return { ok: false, reason: 'unsupported-browser', error: 'This browser cannot read frames for a GIF.' }
    let done = 0
    for (let at = 0; at < plan.frames.length; at += GIF_EXPORT_LIMITS.chunk) {
      if (slot.controller.signal.aborted) return cancelled()
      const part = plan.frames.slice(at, at + GIF_EXPORT_LIMITS.chunk)
      const shots = await renderFrames({ composition, inputProps, frames: part, signal: slot.controller.signal, scale: plan.scale, licenseKey: 'free-license' })
      for (const shot of shots) {
        const canvas = await shot.canvas()
        ctx.clearRect(0, 0, plan.width, plan.height)
        ctx.drawImage(canvas as unknown as CanvasImageSource, 0, 0, plan.width, plan.height)
        if (asWebp) webpFrames.push({ bytes: await (options.encodeWebpFrame ?? canvasToWebp)(scratch), durationMs: GIF_EXPORT_LIMITS.delayMs })
        else writer!.add(ctx.getImageData(0, 0, plan.width, plan.height).data, plan.width, plan.height, GIF_EXPORT_LIMITS.delayMs)
        done += 1
      }
      onProgress?.(clampProgress(done / plan.frames.length) * 0.98)
    }
    if (slot.controller.signal.aborted) return cancelled()
    const bytes = asWebp ? buildAnimatedWebp(webpFrames) : writer!.finish()
    onProgress?.(1)
    const mimeType = asWebp ? 'image/webp' : 'image/gif'
    return { ok: true, blob: new Blob([bytes as BlobPart], { type: mimeType }), mimeType, extension: asWebp ? 'webp' : 'gif', warning: inputProps.audioUrl || settings.audioTracks?.length ? `${asWebp ? 'An animated WebP' : 'A GIF'} has no sound, so the audio was left out.` : null }
  } catch (error) {
    if (slot.controller.signal.aborted) return cancelled()
    return { ok: false, reason: 'render-failed', error: friendlyRenderError(error) }
  } finally {
    signal?.removeEventListener('abort', forwardAbort)
    slot.release()
  }
}
