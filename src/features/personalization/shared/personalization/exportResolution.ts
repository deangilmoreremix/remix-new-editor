/**
 * REN-019 / REN-020 / REN-021: the picture size of the finished video from the Personalization Modal. The composition is drawn at 1080 on its short
 * side (see preview/presets.ts getCompositionDimensions); the renderer's `scale` multiplies that, so 720p is 2/3 and 4K is 2x. 4K is offered only when
 * the browser's video encoder accepts that frame size (lib/export/exportCapabilities.ts probes it), never assumed.
 */
import { getExportPrefs, resolveExportOptions } from './exportPrefs'

export type ExportResolution = '720p' | '1080p' | '4k'
export const EXPORT_RESOLUTIONS: Array<{ id: ExportResolution; label: string; shortEdge: number }> = [
  { id: '720p', label: '720p (smaller file)', shortEdge: 720 },
  { id: '1080p', label: '1080p (default)', shortEdge: 1080 },
  { id: '4k', label: '4K (largest, needs a capable browser)', shortEdge: 2160 },
]
const KEY = 'smartvideo-export-resolution'
let current: ExportResolution = '1080p'
try { const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null; if (v === '720p' || v === '1080p' || v === '4k') current = v } catch { /* storage unavailable */ }
export const getExportResolution = (): ExportResolution => current
export function setExportResolution(r: ExportResolution): void { current = r; try { localStorage.setItem(KEY, r) } catch { /* ignore */ } }
/** Renderer scale for a composition whose short side is `shortSide` px (1080 for every shape the modal draws). */
export const scaleForResolution = (r: ExportResolution, shortSide = 1080): number => (EXPORT_RESOLUTIONS.find((x) => x.id === r)?.shortEdge ?? 1080) / Math.max(1, shortSide)

/**
 * The size, format and quality for a render: the settings the customer chose in the Export settings panel win (`exportPrefs.ts`); when they left
 * the size at "same as the project", the video size picked in the Export files panel (720p, 1080p or 4K, `exportResolution.ts`) applies.
 */
export function resolveModalExportOptions(settings: { width: number; height: number }): ReturnType<typeof resolveExportOptions> {
  const chosen = resolveExportOptions(getExportPrefs(), settings)
  if (chosen.scale !== undefined || chosen.gif) return chosen
  const scale = scaleForResolution(current)
  return scale !== 1 ? { ...chosen, scale } : chosen
}
