/**
 * Animated GIF of a business video, for email. Frames come from Remotion's still renderer (`renderStillOnWeb`), encoding
 * is the existing gifenc-based `encodeGifBytes`, and the quality ladder is the existing `degradeSteps` plan so the file
 * fits the email budget. Both are injected (see `gifDeps.ts`) so this file is identical in every repo.
 */
import type { BizComposition } from './registry'
import { REMOTION_LICENSE_KEY } from './videoExport'

export interface GifSettings { width: number; height: number; fps: number; seconds: number; colors: number }
export interface GifDeps {
  encodeGifBytes: (frames: Uint8ClampedArray[], width: number, height: number, fps: number, o?: { maxBytes?: number; colors?: number }) => Promise<Uint8Array>
  degradeSteps: (start?: GifSettings) => GifSettings[]
  EMAIL_GIF_MAX_BYTES: number
}

/** Pure: which frame numbers to sample for a GIF of `seconds` at `fps` from a composition of `total` frames at `compFps`. */
export function sampleFrames(total: number, compFps: number, fps: number, seconds: number): number[] {
  const n = Math.max(2, Math.min(Math.round(fps * seconds), total))
  const span = Math.min(total - 1, Math.round(seconds * compFps))
  return Array.from({ length: n }, (_, i) => Math.round((i / (n - 1)) * span))
}

async function toRgba(blob: Blob, w: number, h: number): Promise<Uint8ClampedArray> {
  const bmp = await createImageBitmap(blob)
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
  const g = (c as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D
  g.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  return g.getImageData(0, 0, w, h).data
}

export async function exportBizGif(comp: BizComposition, deps: GifDeps, opts: { start?: GifSettings; signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}): Promise<{ ok: true; bytes: Uint8Array; settings: GifSettings; fits: boolean } | { ok: false; error: string }> {
  try {
    const wr: any = await import('@remotion/web-renderer')
    const aspect = comp.height / comp.width
    const start: GifSettings = opts.start ?? { width: 600, height: Math.round(600 * aspect), fps: 8, seconds: Math.min(4, comp.durationInFrames / comp.fps), colors: 256 }
    const steps = deps.degradeSteps(start)
    // Render the largest frame set once; lower rungs reuse a subset at the smaller size.
    const top = steps[0]!
    const frameNos = sampleFrames(comp.durationInFrames, comp.fps, top.fps, top.seconds)
    const stills: Blob[] = []
    for (let i = 0; i < frameNos.length; i++) {
      if (opts.signal?.aborted) return { ok: false, error: 'GIF export cancelled' }
      const r = await wr.renderStillOnWeb({
        composition: { id: comp.id, component: comp.component, width: comp.width, height: comp.height, fps: comp.fps, durationInFrames: comp.durationInFrames, defaultProps: comp.inputProps },
        frame: frameNos[i], inputProps: comp.inputProps, licenseKey: REMOTION_LICENSE_KEY,
        scale: top.width / comp.width, ...(opts.signal ? { signal: opts.signal } : {}),
      })
      stills.push(await r.blob({ format: 'png' }))
      opts.onProgress?.(i + 1, frameNos.length)
    }
    let last: { bytes: Uint8Array; settings: GifSettings } | null = null
    for (const s of steps) {
      const idx = sampleFrames(frameNos.length, top.fps, s.fps, s.seconds).map((j) => Math.min(j, stills.length - 1))
      const rgba = await Promise.all(idx.map((j) => toRgba(stills[j]!, s.width, s.height)))
      const bytes = await deps.encodeGifBytes(rgba, s.width, s.height, s.fps, { colors: s.colors })
      last = { bytes, settings: s }
      if (bytes.length <= deps.EMAIL_GIF_MAX_BYTES) return { ok: true, bytes, settings: s, fits: true }
    }
    return { ok: true, bytes: last!.bytes, settings: last!.settings, fits: false }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
