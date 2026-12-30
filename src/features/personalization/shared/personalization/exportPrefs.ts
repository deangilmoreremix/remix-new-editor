/**
 * Export settings the customer picks before a render (resolution, format, quality). Pure helpers plus a tiny store, so the same
 * choice reaches the Simple Mode render, the Advanced Mode render and the extra-shape export, and survives a reload.
 *
 * Nothing here renders: `resolveExportOptions` turns the choice into the options `exportPersonalizedVideo` already accepts
 * (`scale`, `videoCodec`, `videoBitrate`). Frame rate is NOT stored here; it is the project's own `fps` setting (the preview and the
 * file must agree), shown in the same panel.
 */
// Type-only on purpose: `webExport` pulls in the renderer and the composition, which must stay out of the main bundle (it is imported lazily).
import type { WebExportQuality, WebExportVideoCodec } from './webExport'

/** Same list as `WEB_EXPORT_QUALITIES` in `webExport.ts` (a test keeps them equal). */
const QUALITIES: readonly WebExportQuality[] = ['very-low', 'low', 'medium', 'high', 'very-high']
/** Widest animated GIF in pixels (a test keeps it equal to `GIF_EXPORT_LIMITS.maxWidth`). */
export const GIF_MAX_WIDTH = 480
const SHORT_SIDE: Record<'720p' | '1080p', number> = { '720p': 720, '1080p': 1080 }

/** Same rule as `exportScaleForResolution` in `webExport.ts` (a test keeps them equal): shorter side to the target, never enlarged, exact fraction. */
export function scaleForResolution(settings: { width: number; height: number }, resolution: '720p' | '1080p'): number {
  const short = Math.max(1, Math.min(settings.width, settings.height))
  return Math.max(0.25, Math.min(1, SHORT_SIDE[resolution] / short))
}

export type ExportResolutionChoice = 'source' | '1080p' | '720p'
/** 'auto' = the browser's best (MP4 when it can, else WebM). */
export type ExportFormatChoice = 'auto' | 'mp4' | 'webm' | 'gif' | 'webp'
export type ExportQualityChoice = 'default' | WebExportQuality

export interface ExportPrefs {
  resolution: ExportResolutionChoice
  format: ExportFormatChoice
  quality: ExportQualityChoice
  /** WebM with an alpha channel: only your layers, nothing behind them (Automatic or WebM format only). Absent = off. */
  transparent?: boolean
}

export const DEFAULT_EXPORT_PREFS: ExportPrefs = { resolution: 'source', format: 'auto', quality: 'default' }

export const EXPORT_RESOLUTIONS: readonly { id: ExportResolutionChoice; label: string }[] = [
  { id: 'source', label: 'Same as the project' },
  { id: '1080p', label: '1080p' },
  { id: '720p', label: '720p' },
]
export const EXPORT_FORMATS_CHOICES: readonly { id: ExportFormatChoice; label: string }[] = [
  { id: 'auto', label: 'Automatic' },
  { id: 'mp4', label: 'MP4 (H.264)' },
  { id: 'webm', label: 'WebM (VP9/VP8)' },
  { id: 'gif', label: 'Animated GIF' },
  { id: 'webp', label: 'Animated WebP' },
]
export const EXPORT_QUALITY_LABELS: Record<ExportQualityChoice, string> = {
  default: 'Default (high)', 'very-low': 'Smallest file', low: 'Small file', medium: 'Balanced', high: 'High', 'very-high': 'Highest',
}

/** Coerces anything (a stored value, a hand-edited one) into valid prefs. */
export function normalizeExportPrefs(raw: unknown): ExportPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ExportPrefs, unknown>>
  const pick = <T extends string>(v: unknown, ok: readonly T[], fallback: T): T => (typeof v === 'string' && (ok as readonly string[]).includes(v) ? (v as T) : fallback)
  return {
    resolution: pick(r.resolution, ['source', '1080p', '720p'] as const, 'source'),
    format: pick(r.format, ['auto', 'mp4', 'webm', 'gif', 'webp'] as const, 'auto'),
    quality: pick(r.quality, ['default', ...QUALITIES] as const, 'default'),
    ...(r.transparent === true ? { transparent: true } : {}),
  }
}

/** What `exportPersonalizedVideo` gets for these prefs. A project already smaller than the chosen size is never enlarged. */
export function resolveExportOptions(prefs: ExportPrefs, settings: { width: number; height: number }): { scale?: number; videoCodec?: WebExportVideoCodec; videoBitrate?: WebExportQuality; gif?: true; webp?: true; transparent?: true } {
  const out: { scale?: number; videoCodec?: WebExportVideoCodec; videoBitrate?: WebExportQuality; gif?: true; webp?: true; transparent?: true } = {}
  // An animated GIF has its own fixed size (480 px wide at most) and no codec or bitrate.
  if (prefs.format === 'gif') return { gif: true }
  if (prefs.format === 'webp') return { webp: true }
  if (prefs.resolution !== 'source') {
    const scale = scaleForResolution(settings, prefs.resolution)
    if (scale < 1) out.scale = scale
  }
  if (prefs.format === 'mp4') out.videoCodec = 'h264'
  // WebM: VP9 first; the render engine names the alternative if the browser cannot encode it (VP8 is slower and chosen on request only).
  if (prefs.format === 'webm') out.videoCodec = 'vp9'
  // Transparent output only exists in WebM (VP9/VP8 carry alpha; H.264 cannot), so it applies to Automatic and WebM and is ignored for MP4.
  if (prefs.transparent && (prefs.format === 'auto' || prefs.format === 'webm')) { out.transparent = true; out.videoCodec = 'vp9' }
  if (prefs.quality !== 'default') out.videoBitrate = prefs.quality
  return out
}

/** The pixel size a file will have for these prefs (even numbers, as the encoder needs). */
export function exportOutputSize(prefs: ExportPrefs, settings: { width: number; height: number } | undefined | null): { width: number; height: number } | null {
  if (!settings || !(settings.width > 0) || !(settings.height > 0)) return null
  // A GIF is at most `GIF_MAX_WIDTH` wide whatever the size choice (`gifExport.ts` keeps the same number).
  const scale = (prefs.format === 'gif' || prefs.format === 'webp') ? Math.min(1, GIF_MAX_WIDTH / settings.width) : resolveExportOptions(prefs, settings).scale ?? 1
  const even = (n: number) => { const r = Math.max(2, Math.round(n)); return r % 2 === 0 ? r : r + 1 }
  return { width: even(settings.width * scale), height: even(settings.height * scale) }
}

// ── store ────────────────────────────────────────────────────────────────────

const KEY = 'smartvideo.exportPrefs.v1'
let current: ExportPrefs = DEFAULT_EXPORT_PREFS
let loaded = false
const listeners = new Set<() => void>()

function load(): void {
  if (loaded) return
  loaded = true
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    if (raw) current = normalizeExportPrefs(JSON.parse(raw))
  } catch { /* unreadable storage: defaults */ }
}

export function getExportPrefs(): ExportPrefs { load(); return current }

export function setExportPrefs(patch: Partial<ExportPrefs>): ExportPrefs {
  load()
  current = normalizeExportPrefs({ ...current, ...patch })
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* private mode */ }
  listeners.forEach((l) => l())
  return current
}

export function subscribeExportPrefs(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Test seam. */
export function resetExportPrefs(): void { loaded = true; current = DEFAULT_EXPORT_PREFS; listeners.forEach((l) => l()) }
