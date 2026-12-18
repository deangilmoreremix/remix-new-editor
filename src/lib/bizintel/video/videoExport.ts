/**
 * Browser export of a business video: Remotion's web renderer (WebCodecs) to MP4 / WebM, the same pathway the
 * personalization final render uses. Lazy-loaded; capability is checked before any frame is rendered so an unsupported
 * browser gets a clear message instead of a stuck progress bar. Nothing leaves the device.
 */
import type { BizComposition } from './registry'

export const REMOTION_LICENSE_KEY: string = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_REMOTION_LICENSE_KEY || 'free-license'

export type VideoExportResult = { ok: true; blob: Blob; container: 'mp4' | 'webm'; mime: string } | { ok: false; error: string }

export async function exportBizVideo(comp: BizComposition, opts: { container?: 'mp4' | 'webm'; scale?: number; signal?: AbortSignal; onProgress?: (renderedFrames: number, total: number) => void } = {}): Promise<VideoExportResult> {
  const container = opts.container ?? 'mp4'
  const wr: any = await import('@remotion/web-renderer')
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
  const videoCodec = container === 'mp4' ? 'h264' : 'vp9'
  const audioCodec = null
  const width = even(comp.width), height = even(comp.height)
  try {
    const cap = await wr.canRenderMediaOnWeb({ container, videoCodec, audioCodec, width, height, muted: true, ...(opts.scale && opts.scale < 1 ? { scale: opts.scale } : {}) })
    if (!cap.canRender) {
      const why = (cap.issues ?? []).filter((i: any) => i.severity === 'error').map((i: any) => i.message).join(' ')
      return { ok: false, error: `This browser cannot encode ${container.toUpperCase()} video here. ${why}`.trim() }
    }
  } catch (e) {
    return { ok: false, error: `Could not check video encoding support: ${e instanceof Error ? e.message : String(e)}` }
  }
  try {
    const result = await wr.renderMediaOnWeb({
      composition: { id: comp.id, component: comp.component, width, height, fps: comp.fps, durationInFrames: comp.durationInFrames, defaultProps: comp.inputProps },
      inputProps: comp.inputProps, container, videoCodec, audioCodec, muted: true, licenseKey: REMOTION_LICENSE_KEY,
      ...(opts.scale && opts.scale < 1 ? { scale: opts.scale } : {}),
      ...(opts.signal ? { signal: opts.signal } : {}),
      onProgress: (p: { renderedFrames?: number }) => opts.onProgress?.(p.renderedFrames ?? 0, comp.durationInFrames),
    })
    const blob: Blob = await result.getBlob()
    return { ok: true, blob, container, mime: container === 'mp4' ? 'video/mp4' : 'video/webm' }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
