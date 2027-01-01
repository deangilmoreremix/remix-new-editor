/**
 * "Capture complete composition": one frame of the finished personalized video (source video + overlays + logo +
 * captions), drawn by the same in-browser renderer the download uses. Free, in the browser, nothing is uploaded.
 * It is NOT the viewer's "Capture source frame" (which grabs only the raw video picture).
 *
 * Like the download it renders what the project says, never a viewer's own picture/caption adjustments.
 */
import type React from 'react'
import { PersonalizationComposition } from './PersonalizationComposition'
import { totalDurationInFrames } from './presets'
import { keepViewerAdjustments, stripViewerOverride } from './viewerOverride'
import type { PreviewInputProps } from './types'
import { ensureMasks } from './cutout/maskStore'
import { claimRenderSlot, friendlyRenderError, rasterizeSvgImages } from '../webExport'
import { PERSONALIZATION_COMPOSITION_ID } from '../finalOutput'
import { compositeLibraryOverStill, hasLibraryOverlays } from './libraryAnimations'
import { withTextShadowAlphaFix } from '../templates/designs/webExportCompat/textShadowAlpha'
import { withExportRenderScale } from '../templates/designs/webExportCompat/exportRenderScale'

export type StillFailureReason = 'busy' | 'cancelled' | 'unsupported-browser' | 'render-failed'
export type StillResult = { ok: true; blob: Blob; width: number; height: number; frame: number } | { ok: false; reason: StillFailureReason; error: string }

type RenderStill = (options: {
  composition: { id: string; component: React.ComponentType<PreviewInputProps>; width: number; height: number; fps: number; durationInFrames: number; defaultProps: PreviewInputProps }
  inputProps: PreviewInputProps
  frame: number
  signal?: AbortSignal
  scale?: number
}) => Promise<{ blob: () => Promise<Blob> }>

export interface CaptureCompositionOptions {
  inputProps: PreviewInputProps
  frame: number
  signal?: AbortSignal
  /** Output size factor (1 = the project's own size). */
  scale?: number
  /** Same opt-in as the download: keep the person's sanitised viewing changes in the capture. Default false. */
  applyViewerAdjustments?: boolean
  /** Test seam: the renderer to use instead of @remotion/web-renderer. */
  renderStill?: RenderStill
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

async function loadRenderStill(): Promise<RenderStill> {
  const mod = (await import('@remotion/web-renderer')) as unknown as { renderStillOnWeb: RenderStill }
  return mod.renderStillOnWeb
}

/** Never throws: every failure is a classified result with a plain-language message. */
export async function captureCompositionFrame(options: CaptureCompositionOptions): Promise<StillResult> {
  const { signal, scale = 1 } = options
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false, reason: 'unsupported-browser', error: 'Capturing the finished frame needs a browser.' }
  }
  if (signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Capture cancelled.' }

  const slot = claimRenderSlot()
  if (!slot) return { ok: false, reason: 'busy', error: 'A video render is still running. Try again when it finishes.' }
  const forwardAbort = () => slot.controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })
  try {
    const inputProps = await rasterizeSvgImages(options.applyViewerAdjustments ? keepViewerAdjustments(options.inputProps) : stripViewerOverride(options.inputProps))
    const settings = inputProps.settings
    const width = even((settings?.width ?? 0) * scale)
    const height = even((settings?.height ?? 0) * scale)
    const fps = settings?.fps && settings.fps > 0 ? settings.fps : 30
    const durationInFrames = Math.max(1, settings ? totalDurationInFrames(settings) : 1)
    const frame = Math.max(0, Math.min(durationInFrames - 1, Math.round(options.frame) || 0))

    if (settings?.cutout?.enabled && inputProps.videoUrl && !inputProps.isImageSource) {
      try {
        await ensureMasks(inputProps.videoUrl, { signal: slot.controller.signal })
      } catch (error) {
        if (slot.controller.signal.aborted) return { ok: false, reason: 'cancelled', error: 'Capture cancelled.' }
        return { ok: false, reason: 'render-failed', error: `Background removal could not be prepared: ${error instanceof Error ? error.message : String(error)}` }
      }
    }

    let renderStill: RenderStill
    try {
      renderStill = options.renderStill ?? (await loadRenderStill())
    } catch (error) {
      return { ok: false, reason: 'unsupported-browser', error: `Could not load the in-browser renderer: ${error instanceof Error ? error.message : String(error)}` }
    }

    // Only overlays are drawn on a frame (and only then is the full-size frame needed); intros and outros are separate scenes.
    const withLibrary = !!settings && hasLibraryOverlays(settings)
    const result = await withExportRenderScale(withLibrary ? 1 : scale, () => withTextShadowAlphaFix(() => renderStill({
      composition: { id: PERSONALIZATION_COMPOSITION_ID, component: PersonalizationComposition, width: settings?.width ?? width, height: settings?.height ?? height, fps, durationInFrames, defaultProps: inputProps },
      inputProps,
      frame,
      signal: slot.controller.signal,
      // Library overlays are drawn on the full-size frame and the result is then scaled, so they land where the player shows them.
      scale: withLibrary ? 1 : scale,
    })))
    let blob = await result.blob()
    if (withLibrary && settings) {
      const drawn = await compositeLibraryOverStill(blob, settings, { width: settings.width, height: settings.height, durationInFrames }, frame, scale, slot.controller.signal)
      if (!drawn.ok) return { ok: false, reason: drawn.cancelled ? 'cancelled' : 'render-failed', error: drawn.error }
      blob = drawn.blob
    }
    return { ok: true, blob, width, height, frame }
  } catch (error) {
    if (slot.controller.signal.aborted) return { ok: false, reason: 'cancelled', error: 'Capture cancelled.' }
    return { ok: false, reason: 'render-failed', error: friendlyRenderError(error) }
  } finally {
    signal?.removeEventListener('abort', forwardAbort)
    slot.release()
  }
}
