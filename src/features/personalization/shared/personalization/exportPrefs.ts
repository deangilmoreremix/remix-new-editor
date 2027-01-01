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
import { CONTAINER_VIDEO_CODECS, WEB_RENDER_CODEC_NAME, containerHoldsCodec, defaultContainerForCodec, type WebRenderContainer } from './finalOutput'

/** Numeric bitrate limits in kbps (the same 50 kbps .. 500 Mbps `validExportBitrate` in `webExport.ts` accepts; a test keeps them equal). */
export const MIN_BITRATE_KBPS = 50
export const MAX_BITRATE_KBPS = 500_000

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
export type ExportFormatChoice = 'auto' | 'mp4' | 'webm' | 'mkv' | 'mov' | 'gif' | 'webp'
/** 'auto' = the codec the chosen format normally uses (H.264 in MP4, VP9 in WebM). */
export type ExportCodecChoice = 'auto' | WebExportVideoCodec
export type ExportQualityChoice = 'default' | WebExportQuality

export interface ExportPrefs {
  resolution: ExportResolutionChoice
  format: ExportFormatChoice
  quality: ExportQualityChoice
  /** WebM with an alpha channel: only your layers, nothing behind them (Automatic or WebM format only). Absent = off. */
  transparent?: boolean
  /** Video codec (H.264, HEVC, VP9, VP8, AV1). Absent = automatic. Only for video formats; gated by what this browser can encode. */
  codec?: WebExportVideoCodec
  /** A number in kilobits per second instead of the quality preset (4000 = 4 Mbps). Absent = use the quality preset. */
  bitrateKbps?: number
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
  { id: 'webm', label: 'WebM (VP9/VP8/AV1)' },
  { id: 'mkv', label: 'MKV (Matroska)' },
  { id: 'mov', label: 'MOV (QuickTime)' },
  { id: 'gif', label: 'Animated GIF' },
  { id: 'webp', label: 'Animated WebP' },
]
export const EXPORT_CODEC_CHOICES: readonly { id: ExportCodecChoice; label: string }[] = [
  { id: 'auto', label: 'Automatic' },
  ...(['h264', 'h265', 'vp9', 'vp8', 'av1'] as const).map((id) => ({ id, label: WEB_RENDER_CODEC_NAME[id] })),
]
const CODECS: readonly WebExportVideoCodec[] = ['h264', 'h265', 'vp9', 'vp8', 'av1']
const CONTAINER_FORMATS = ['mp4', 'webm', 'mkv', 'mov'] as const

/** Can this file format (container) hold this codec? 'auto', GIF and WebP always can (they are decided elsewhere). */
export function formatHoldsCodec(format: ExportFormatChoice, codec: WebExportVideoCodec | undefined): boolean {
  if (!codec || format === 'auto' || format === 'gif' || format === 'webp') return true
  return containerHoldsCodec(format, codec)
}
/** The formats a codec can be saved as (for the settings panel's hint). */
export function formatsForCodec(codec: WebExportVideoCodec): WebRenderContainer[] {
  return CONTAINER_FORMATS.filter((f) => CONTAINER_VIDEO_CODECS[f].includes(codec))
}
export function formatLabel(format: WebRenderContainer): string { return format.toUpperCase().replace('WEBM', 'WebM') }
export const EXPORT_QUALITY_LABELS: Record<ExportQualityChoice, string> = {
  default: 'Default (high)', 'very-low': 'Smallest file', low: 'Small file', medium: 'Balanced', high: 'High', 'very-high': 'Highest',
}

/** Coerces anything (a stored value, a hand-edited one) into valid prefs. */
export function normalizeExportPrefs(raw: unknown): ExportPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ExportPrefs, unknown>>
  const pick = <T extends string>(v: unknown, ok: readonly T[], fallback: T): T => (typeof v === 'string' && (ok as readonly string[]).includes(v) ? (v as T) : fallback)
  const out: ExportPrefs = {
    resolution: pick(r.resolution, ['source', '1080p', '720p'] as const, 'source'),
    format: pick(r.format, ['auto', 'mp4', 'webm', 'mkv', 'mov', 'gif', 'webp'] as const, 'auto'),
    quality: pick(r.quality, ['default', ...QUALITIES] as const, 'default'),
    ...(r.transparent === true ? { transparent: true } : {}),
    ...(typeof r.codec === 'string' && (CODECS as readonly string[]).includes(r.codec) ? { codec: r.codec as WebExportVideoCodec } : {}),
    ...(typeof r.bitrateKbps === 'number' && Number.isFinite(r.bitrateKbps) && r.bitrateKbps >= MIN_BITRATE_KBPS && r.bitrateKbps <= MAX_BITRATE_KBPS ? { bitrateKbps: Math.round(r.bitrateKbps) } : {}),
  }
  // A codec the chosen file format cannot hold (HEVC in WebM, H.264 in WebM...) is dropped to Automatic format, so a stored or hand-edited pair never fails at render time.
  if (out.codec && !formatHoldsCodec(out.format, out.codec)) out.format = 'auto'
  return out
}

/** What `exportPersonalizedVideo` gets for these prefs. A project already smaller than the chosen size is never enlarged. */
export interface ResolvedExportOptions { scale?: number; videoCodec?: WebExportVideoCodec; container?: WebRenderContainer; videoBitrate?: WebExportQuality | number; gif?: true; webp?: true; transparent?: true }
export function resolveExportOptions(prefs: ExportPrefs, settings: { width: number; height: number }): ResolvedExportOptions {
  const out: ResolvedExportOptions = {}
  // An animated GIF has its own fixed size (480 px wide at most) and no codec or bitrate.
  if (prefs.format === 'gif') return { gif: true }
  if (prefs.format === 'webp') return { webp: true }
  if (prefs.resolution !== 'source') {
    const scale = scaleForResolution(settings, prefs.resolution)
    if (scale < 1) out.scale = scale
  }
  const isContainer = (CONTAINER_FORMATS as readonly string[]).includes(prefs.format)
  // A chosen codec wins; otherwise the format's own default (MP4: H.264, WebM: VP9 first - the render engine names the alternative if the browser cannot encode it).
  const codec = prefs.codec && formatHoldsCodec(prefs.format, prefs.codec) ? prefs.codec : undefined
  if (codec) out.videoCodec = codec
  else if (prefs.format === 'mp4' || prefs.format === 'mkv' || prefs.format === 'mov') out.videoCodec = 'h264'
  else if (prefs.format === 'webm') out.videoCodec = 'vp9'
  if (isContainer) out.container = prefs.format as WebRenderContainer
  else if (codec) out.container = defaultContainerForCodec(codec)
  // Transparent output only exists with VP9/VP8 in WebM or MKV (H.264 and HEVC have no alpha channel here): it applies to Automatic, WebM and MKV, and is ignored for MP4 and MOV.
  if (prefs.transparent && (prefs.format === 'auto' || prefs.format === 'webm' || prefs.format === 'mkv')) {
    out.transparent = true
    out.videoCodec = codec === 'vp8' ? 'vp8' : 'vp9'
    out.container = prefs.format === 'mkv' ? 'mkv' : 'webm'
  }
  // A number in kbps beats the quality preset.
  if (prefs.bitrateKbps !== undefined) out.videoBitrate = Math.round(prefs.bitrateKbps * 1000)
  else if (prefs.quality !== 'default') out.videoBitrate = prefs.quality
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
