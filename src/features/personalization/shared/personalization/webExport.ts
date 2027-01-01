/**
 * Browser export engine for the SmartVideo GO branded (overlay-only) render.
 *
 * The final branded video is produced IN THE BROWSER by
 * `@remotion/web-renderer` — never on a server. That means:
 *
 *   - no render worker, no API route, no headless browser, no storage upload
 *   - the finished file is handed straight to the user as a download
 *   - nothing here ever calls MuAPI, OpenAI or any other network service
 *
 * Capability detection runs BEFORE any frame is rendered, so an unsupported
 * browser/codec produces an explicit, actionable error instead of a hung
 * progress bar.
 *
 * The renderer itself is imported dynamically so the Next.js build keeps it out
 * of the main bundle: the provider `await import()`s this module inside the
 * branded-render branch only. The type-only imports below are erased at
 * runtime and never pull the package into a bundle.
 */

import { probeExport } from './localAI/qa/probeExport'
import { addLibraryAnimationsToVideo, hasLibraryAnimations } from './preview/libraryAnimations'
import { ensureMasks } from './preview/cutout/maskStore'
import { withTextShadowAlphaFix } from './templates/designs/webExportCompat/textShadowAlpha'
import { withExportRenderScale } from './templates/designs/webExportCompat/exportRenderScale'
import type {
  CanRenderMediaOnWebOptions,
  CanRenderMediaOnWebResult,
  WebRendererAudioCodec,
  WebRendererContainer,
  WebRendererVideoCodec,
} from '@remotion/web-renderer'
import type React from 'react'
import type { PreviewInputProps } from './preview/types'
import { PersonalizationComposition } from './preview/PersonalizationComposition'
import { currentUserAgent, describeEnvironmentIssues, detectBrowser, hasEnvironmentIssue } from './browserCompat'
import { missingLocalVideoMessage, prepareLocalVideoLayers } from './preview/localVideoFiles'
import { keepViewerAdjustments, stripViewerOverride } from './preview/viewerOverride'
import { totalDurationInFrames } from './preview/presets'
import { creditsForInput } from './provenanceWiring'
import {
  PERSONALIZATION_COMPOSITION_ID,
  TRANSPARENT_CONTAINERS,
  TRANSPARENT_MP4_MESSAGE,
  TRANSPARENT_VIDEO_CODECS,
  WEB_RENDER_EXTENSION,
  transparentBlocker,
  WEB_RENDER_MIME_TYPE,
  containerHoldsCodec,
  chooseWebExportProfile,
  preferredWebRenderProfile,
  webRenderUnsupportedMessage,
  type WebExportAudioSupport,
  type WebExportPlan,
  type WebRenderCodecSupport,
  type WebRenderContainer,
  type WebRenderVideoCodec,
} from './finalOutput'
import { withWorkerBlobCleanup } from './workerBlobCleanup'

const REMOTION_LICENSE_KEY: string =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_REMOTION_LICENSE_KEY || 'free-license'

/** Video codecs the export engine can ask the renderer for. */
export type WebExportVideoCodec = WebRenderVideoCodec

/** File containers the export can write. */
export type WebExportContainer = WebRenderContainer

/** Audio codecs the export engine can ask the renderer for. */
export type WebExportAudioCodec = 'aac' | 'opus' | 'vorbis'

/** Failure classes the caller must be able to act on differently. */
export type WebExportFailureReason =
  | 'unsupported-browser'
  | 'unsupported-codec'
  | 'render-failed'
  | 'cancelled'
  /** Another render is still running (or still finishing after a cancel). Only one runs at a time. */
  | 'busy'

export interface WebExportOptions {
  /** The approved preview props — exactly what the preview rendered. */
  inputProps: PreviewInputProps
  /** Force a video codec. Rejected when the browser cannot encode it. */
  videoCodec?: WebExportVideoCodec | null
  /** Force the file container (MP4, WebM, MKV, MOV). Absent: the one the codec normally goes into. Rejected when the container cannot hold the codec. */
  container?: WebExportContainer | null
  /** Force an audio codec. Falls back when the container cannot carry it. */
  audioCodec?: WebExportAudioCodec | null
  /** Real render progress, 0..1. */
  onProgress?: (progress: number) => void
  /** Aborting cancels the render and releases the renderer. */
  signal?: AbortSignal
  /**
   * Only when the person ticked "Include my changes in the download": keep their (sanitised) viewing-only picture, caption
   * and cover changes in the file. Default false: the file is exactly the project's design.
   */
  applyViewerAdjustments?: boolean
  /**
   * Written into the file's metadata as its description (MP4 `desc`): the credits for openly licensed media used in the video
   * (see `creditsForInput`). Absent: derived from the project's provenance; empty string writes nothing. Not carried through the library-animation second pass.
   */
  description?: string
  /**
   * OPTIONAL output size factor, 0.25..4 (default 1 = the project's own size; 720p = 2/3, 4K = 2). A 720p file from a 1080p project is
   * `scale: exportScaleForResolution(settings, '720p')`. The composition is laid out at its own size and the renderer scales the result.
   */
  scale?: number
  /**
   * OPTIONAL video bitrate: one of the renderer's quality presets, or a NUMBER of bits per second (4 Mbps = 4_000_000). Absent = the renderer's
   * default (high). With library animations it is applied to the final (second) pass.
   */
  videoBitrate?: WebExportQuality | number
  /** Make an animated GIF instead of a video (see `gifExport.ts`): 480 px wide at most, no sound, same length as the video. Codec/quality/scale are ignored. */
  gif?: boolean
  /** Make an animated WebP instead (same frames and limits as the GIF, see `gifExport.ts` / `webpAnim.ts`). */
  webp?: boolean
  /**
   * WebM with an alpha channel: the picture behind your layers (footage, backdrop colour, dim) is left transparent, so only text, logos and shapes are in the file.
   * Forces VP9 (or VP8); the footage's own sound is not included (it belongs to the hidden footage). Not available with library animations.
   */
  transparent?: boolean
}

/** The renderer's video quality presets, lowest to highest bitrate. */
export type WebExportQuality = 'very-low' | 'low' | 'medium' | 'high' | 'very-high'
export const WEB_EXPORT_QUALITIES: readonly WebExportQuality[] = ['very-low', 'low', 'medium', 'high', 'very-high']

/** A numeric video bitrate must be a whole number of bits per second in this range (50 kbps to 500 Mbps); anything else is ignored, never guessed. */
export const MIN_EXPORT_BITRATE = 50_000
export const MAX_EXPORT_BITRATE = 500_000_000
export function validExportBitrate(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_EXPORT_BITRATE && value <= MAX_EXPORT_BITRATE ? Math.round(value) : null
}
/** The quality preset or numeric bitrate the caller asked for, or null (renderer default). */
export function chosenExportBitrate(value: unknown): WebExportQuality | number | null {
  if (typeof value === 'string' && (WEB_EXPORT_QUALITIES as readonly string[]).includes(value)) return value as WebExportQuality
  return validExportBitrate(value)
}

/** Output resolutions by SHORT side (a 9:16 project at 720p is 720x1280). */
export type WebExportResolution = '720p' | '1080p'
export const WEB_EXPORT_RESOLUTION_SHORT_SIDE: Record<WebExportResolution, number> = { '720p': 720, '1080p': 1080 }

/** The `scale` that makes the shorter side of the project `resolution` pixels; never enlarges (max 1). */
export function exportScaleForResolution(settings: { width: number, height: number }, resolution: WebExportResolution): number {
  const short = Math.max(1, Math.min(settings.width, settings.height))
  return Math.max(0.25, Math.min(1, WEB_EXPORT_RESOLUTION_SHORT_SIDE[resolution] / short))
}

function clampExportScale(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 4 ? Math.max(0.25, value) : 1
}

export interface WebExportSuccess {
  ok: true
  blob: Blob
  mimeType: string
  extension: string
  /** Non-fatal notes, e.g. audio dropped because no audio codec is encodable. */
  warning: string | null
  /** What the finished file really contains (streams, codecs, lengths), read back after rendering; null when it could not be read. */
  probe?: import('./localAI/qa/speechQa').ProbeResult | null
  /** What the final-mix limiter did (null when no audio could be read): how far the unlimited mix would have peaked and the largest reduction. */
  mixLimiter?: { peakBeforeDb: number; peakAfterDb: number; maxReductionDb: number; limitedFrames: number; notes: string[] } | null
}

export interface WebExportFailure {
  ok: false
  error: string
  reason: WebExportFailureReason
}

export type WebExportResult = WebExportSuccess | WebExportFailure

/** Progress payload shape emitted by the renderer. */
interface RendererProgress {
  progress: number
}

/** Blob-producing result of a successful render. */
interface RendererResult {
  getBlob: () => Promise<Blob>
}

/**
 * The exact slice of the installed `@remotion/web-renderer` API this engine
 * uses. Declared locally (instead of importing the package's own generic option
 * types) because those generics are shaped for schema-driven compositions and
 * reject a typed prop object without an index signature.
 */
type LoadedWebRenderer = {
  canRenderMediaOnWeb: (
    options: CanRenderMediaOnWebOptions,
  ) => Promise<CanRenderMediaOnWebResult>
  getEncodableVideoCodecs: (
    container: WebRendererContainer,
  ) => Promise<WebRendererVideoCodec[]>
  getEncodableAudioCodecs: (
    container: WebRendererContainer,
  ) => Promise<WebRendererAudioCodec[]>
  renderMediaOnWeb: (options: {
    composition: {
      id: string
      component: React.ComponentType<PreviewInputProps>
      width: number
      height: number
      fps: number
      durationInFrames: number
      defaultProps: PreviewInputProps
    }
    inputProps: PreviewInputProps
    container: WebRendererContainer
    videoCodec: WebRendererVideoCodec
    audioCodec: WebRendererAudioCodec | null
    muted: boolean
    /** Container metadata tags (mediabunny `MetadataTags`); the export writes the credits as the description. */
    metadata?: { description?: string } | null
    scale?: number
    videoBitrate?: WebExportQuality | number
    transparent?: boolean
    licenseKey: string
    signal: AbortSignal
    onProgress: (progress: RendererProgress) => void
  }) => Promise<RendererResult>
}

/**
 * Aborting must reach the renderer even when the caller passed no signal, so
 * the UI can always cancel through `cancelActiveExport()`.
 */
let activeController: AbortController | null = null
/** When the active render was asked to cancel (0 = not cancelled). */
let cancelRequestedAt = 0
/**
 * After a cancel, a new render is refused for this long while the cancelled one unwinds. A real renderer settles
 * within milliseconds of an abort; if one ever hangs, this stops it from blocking every later render until reload.
 */
export const CANCEL_SETTLE_GRACE_MS = 5_000

/** True for an SVG file or data URL, the format the web renderer cannot draw. */
export function isSvgImageUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string' || !url) return false
  if (/^data:image\/svg\+xml/i.test(url)) return true
  return /\.svg(?:$|[?#])/i.test(url)
}

/** Longest side of the PNG an SVG is drawn into. */
const SVG_RASTER_SIZE = 3072

/** Draws an SVG into a PNG data URL, or returns null when it cannot be read. */
async function svgToPng(url: string): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null
  return new Promise((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      try {
        const w = image.naturalWidth || SVG_RASTER_SIZE
        const h = image.naturalHeight || SVG_RASTER_SIZE
        const k = SVG_RASTER_SIZE / Math.max(w, h)
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(w * k))
        canvas.height = Math.max(1, Math.round(h * k))
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/png'))
      } catch {
        resolve(null)
      }
    }
    image.onerror = () => resolve(null)
    image.src = url
  })
}

/**
 * Returns input props whose SVG images (brand logo/photos and layer images)
 * are PNG data URLs. Anything that cannot be converted is left as it was.
 */
export async function rasterizeSvgImages(inputProps: PreviewInputProps): Promise<PreviewInputProps> {
  const urls = new Set<string>()
  const add = (url: string | null | undefined) => {
    if (isSvgImageUrl(url)) urls.add(url as string)
  }
  add(inputProps.brand?.logoUrl)
  add(inputProps.brand?.productUrl)
  add(inputProps.brand?.serviceUrl)
  for (const layer of inputProps.settings?.layers ?? []) add(layer.imageUrl)
  if (urls.size === 0) return inputProps
  const converted = new Map<string, string>()
  await Promise.all(
    [...urls].map(async (url) => {
      const png = await svgToPng(url)
      if (png) converted.set(url, png)
    }),
  )
  if (converted.size === 0) return inputProps
  return applyConvertedImages(inputProps, converted)
}

/**
 * Swaps converted image URLs into the input props. What is KNOWN about an image (its measured aspect, transparent corners, light logo...) is
 * keyed by URL in `settings.imageHints`, so the hint is carried over to the converted URL: without that the export would style the PNG copy
 * of a logo differently from the preview (an end-card logo box that ignored a wide or tall logo, a transparent logo put on a tile).
 */
export function applyConvertedImages(inputProps: PreviewInputProps, converted: ReadonlyMap<string, string>): PreviewInputProps {
  const swap = (url: string | null | undefined) => (url && converted.get(url)) || url
  const hints = inputProps.settings.imageHints
  const swappedHints = hints
    ? { ...hints, ...Object.fromEntries(Object.entries(hints).filter(([k]) => converted.has(k)).map(([k, v]) => [converted.get(k) as string, v])) }
    : hints
  return {
    ...inputProps,
    brand: {
      ...inputProps.brand,
      logoUrl: swap(inputProps.brand.logoUrl) ?? null,
      productUrl: swap(inputProps.brand.productUrl) ?? null,
      serviceUrl: swap(inputProps.brand.serviceUrl) ?? null,
    },
    settings: {
      ...inputProps.settings,
      ...(swappedHints ? { imageHints: swappedHints } : {}),
      layers: inputProps.settings.layers.map((layer) =>
        layer.imageUrl && converted.has(layer.imageUrl) ? { ...layer, imageUrl: converted.get(layer.imageUrl) } : layer,
      ),
    },
  }
}

/** A render that makes no frame progress for this long is stopped (the renderer can wait forever on a source it cannot read). */
export const RENDER_STALL_MS = 60_000

/** Thrown into the render when nothing has moved for `RENDER_STALL_MS`. Carries the plain-language message shown to the person. */
export class RenderStalledError extends Error {
  constructor() {
    super('The video stopped making progress, so the render was stopped. Check that your video plays, then try again.')
    this.name = 'RenderStalledError'
  }
}

/**
 * A stall guard: `promise` rejects with `RenderStalledError` (and `onStall` runs, to abort the renderer) when `touch()` has not been called
 * for `ms`. Call `touch()` on every frame of progress and `stop()` when the render has settled.
 */
export function createStallGuard(ms: number, onStall: () => void): { promise: Promise<never>, touch: () => void, stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  let fire: (error: Error) => void = () => {}
  const promise = new Promise<never>((_, reject) => { fire = reject })
  // Nobody may be racing yet when it fires (or after the render ended): never leave an unhandled rejection behind.
  promise.catch(() => {})
  const arm = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      onStall()
      fire(new RenderStalledError())
    }, ms)
  }
  arm()
  return { promise, touch: arm, stop: () => clearTimeout(timer) }
}

/** Cancel the in-flight export, if any. Returns true when one was running. */
export function cancelActiveExport(): boolean {
  if (!activeController) return false
  if (!activeController.signal.aborted) cancelRequestedAt = Date.now()
  activeController.abort()
  return true
}

/**
 * Forgets any active render without waiting for it. For tests and for recovery from a renderer that never settles;
 * normal code cancels with `cancelActiveExport()` and lets the render finish unwinding.
 */
export function resetActiveExport(): void {
  activeController = null
  cancelRequestedAt = 0
}

/** True while a render is running, or still settling inside the grace period after a cancel. */
function renderBlocksNewOne(): boolean {
  if (!activeController) return false
  if (!activeController.signal.aborted) return true
  return Date.now() - cancelRequestedAt < CANCEL_SETTLE_GRACE_MS
}

/** True while an export is running. */
/**
 * Lets another renderer (a single-frame capture) share the export's "one render at a time" rule without touching
 * the export itself. Returns null while a render is running or still unwinding; otherwise the caller owns the slot
 * until it calls `release()`.
 */
export function claimRenderSlot(): { controller: AbortController, release: () => void } | null {
  if (renderBlocksNewOne()) return null
  const controller = new AbortController()
  activeController = controller
  cancelRequestedAt = 0
  return { controller, release: () => { if (activeController === controller) activeController = null } }
}

export function isExportActive(): boolean {
  return activeController !== null
}

/** Clamp a renderer progress value into 0..1. */
export function clampProgress(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

/**
 * Map the renderer's capability issues to one of our failure reasons. Codec and
 * container problems are "unsupported-codec"; a missing WebCodecs/WebGL stack
 * is "unsupported-browser"; anything else is a plain render failure.
 */
export function webExportFailureReason(
  issues: readonly { type: string }[],
): WebExportFailureReason {
  const types = new Set(issues.map((issue) => issue.type))
  if (types.has('webcodecs-unavailable') || types.has('webgl-unsupported')) {
    return 'unsupported-browser'
  }
  if (
    types.has('video-codec-unsupported') ||
    types.has('audio-codec-unsupported') ||
    types.has('container-codec-mismatch')
  ) {
    return 'unsupported-codec'
  }
  return 'render-failed'
}

/** h264 needs even dimensions; rounding also guards odd custom compositions. */
function evenDimension(value: number): number {
  const rounded = Math.max(2, Math.round(value))
  return rounded % 2 === 0 ? rounded : rounded + 1
}

/** Loads the renderer only when an export is actually requested. */
async function loadWebRenderer(): Promise<LoadedWebRenderer> {
  return (await import('@remotion/web-renderer')) as unknown as LoadedWebRenderer
}

/**
 * Which video/audio codecs this browser can actually encode, per container.
 * A failing probe is treated as "cannot encode", never as a guess.
 */
async function detectCodecSupport(renderer: LoadedWebRenderer): Promise<{
  video: WebRenderCodecSupport
  audio: WebExportAudioSupport
}> {
  const empty = [] as string[]
  const video = (c: WebRendererContainer) => renderer.getEncodableVideoCodecs(c).catch(() => empty)
  const audio = (c: WebRendererContainer) => renderer.getEncodableAudioCodecs(c).catch(() => empty)
  const [mp4Video, webmVideo, mkvVideo, movVideo, mp4Audio, webmAudio, mkvAudio, movAudio] = await Promise.all([
    video('mp4'), video('webm'), video('mkv'), video('mov'), audio('mp4'), audio('webm'), audio('mkv'), audio('mov'),
  ])
  // A codec is available when this browser can encode it into at least one container that can hold it.
  const any = (codec: string) => [mp4Video, webmVideo, mkvVideo, movVideo].some((list) => list.includes(codec as never))
  return {
    video: { h264: any('h264'), h265: any('h265'), vp9: any('vp9'), vp8: any('vp8'), av1: any('av1') },
    audio: { mp4: mp4Audio, webm: webmAudio, mkv: mkvAudio, mov: movAudio },
  }
}

/** What this browser can encode, for the export settings (no render is started). Never throws. */
export interface WebExportSupport {
  /** Per output format: can it be produced here, and with what; otherwise the plain-language reason. */
  mp4: { ok: boolean, codec: 'h264' | null, reason: string | null }
  webm: { ok: boolean, codec: 'vp9' | 'vp8' | null, reason: string | null }
  /** MKV / MOV: available when at least one codec that container can hold is encodable here. Absent in older callers' fixtures. */
  mkv?: { ok: boolean, reason: string | null }
  mov?: { ok: boolean, reason: string | null }
  /** Per video codec (H.264, HEVC, VP9, VP8, AV1): can this browser encode it, or the plain-language compatibility message. */
  codecs?: Record<WebExportVideoCodec, { ok: boolean, reason: string | null }>
  /**
   * Set when the renderer's own capability check (`canRenderMediaOnWeb`) reports an environment problem (no WebCodecs, no WebGL on an
   * OffscreenCanvas) although the encoders exist. Both formats are then unavailable and this is the message to show.
   */
  environment?: { ok: false, message: string, issues: string[] }
}

export { TRANSPARENT_VIDEO_CODECS, TRANSPARENT_CONTAINERS, TRANSPARENT_MP4_MESSAGE, transparentBlocker }

const CODEC_REASON: Partial<Record<WebExportVideoCodec, string>> = {
  h265: 'This browser cannot encode HEVC (H.265). Chrome and Edge only offer HEVC with supported hardware, Firefox never; Safari on a recent Mac can. Use H.264 (MP4) or AV1/VP9 instead.',
  av1: 'This browser cannot encode AV1. Use a recent Chrome, Edge or Firefox, or choose H.264 or VP9.',
  vp9: 'This browser cannot encode VP9. Choose H.264 (MP4).',
  vp8: 'This browser cannot encode VP8. Choose H.264 (MP4) or VP9.',
  h264: 'This browser cannot encode H.264. Use WebM (VP9), or a recent Chrome, Edge or Safari for MP4.',
}

export function describeExportSupport(video: WebRenderCodecSupport): WebExportSupport {
  const none = webRenderUnsupportedMessage()
  const webmCodec = video.vp9 ? 'vp9' : video.vp8 ? 'vp8' : null
  const codecs = {} as Record<WebExportVideoCodec, { ok: boolean, reason: string | null }>
  for (const codec of ['h264', 'h265', 'vp9', 'vp8', 'av1'] as const) {
    const ok = video[codec] === true
    codecs[codec] = { ok, reason: ok ? null : (CODEC_REASON[codec] ?? null) }
  }
  const anyEncodable = Object.values(codecs).some((c) => c.ok)
  const holds = (container: WebExportContainer) => (['h264', 'h265', 'vp9', 'vp8', 'av1'] as const).some((c) => video[c] === true && containerHoldsCodec(container, c))
  const containerEntry = (container: 'mkv' | 'mov') => holds(container) ? { ok: true, reason: null } : { ok: false, reason: anyEncodable ? `This browser cannot encode a video codec ${container.toUpperCase()} can hold here.` : none }
  return {
    mp4: video.h264 ? { ok: true, codec: 'h264', reason: null } : { ok: false, codec: null, reason: video.vp9 || video.vp8 ? 'This browser cannot encode MP4 (H.264) here. WebM is available instead. For MP4 use a recent Chrome, Edge or Safari.' : none },
    webm: webmCodec ? { ok: true, codec: webmCodec, reason: null } : { ok: false, codec: null, reason: video.h264 ? 'This browser cannot encode WebM here. MP4 is available instead.' : none },
    mkv: containerEntry('mkv'),
    mov: containerEntry('mov'),
    codecs,
  }
}

export async function probeWebExportSupport(options: { userAgent?: string } = {}): Promise<WebExportSupport> {
  try {
    const renderer = await loadWebRenderer()
    const codecs = await detectCodecSupport(renderer)
    const support = describeExportSupport(codecs.video)
    // The encoders being present is not enough: the renderer also needs WebGL on an OffscreenCanvas. Ask it for the profile we would use.
    const profile = preferredWebRenderProfile(codecs.video)
    if (!support.mp4.ok && !support.webm.ok && !support.codecs?.av1.ok && !support.codecs?.vp8.ok) return support
    try {
      const cap = await renderer.canRenderMediaOnWeb({ container: profile.container, videoCodec: profile.videoCodec, width: 1280, height: 720, muted: true })
      const errors = cap.issues.filter((i) => i.severity === 'error')
      if (!cap.canRender && hasEnvironmentIssue(errors)) {
        const message = describeEnvironmentIssues(errors, detectBrowser(options.userAgent ?? currentUserAgent()))
        if (message) {
          const blocked = { ok: false as const, codec: null, reason: message }
          return { mp4: blocked, webm: blocked, mkv: blocked, mov: blocked, ...(support.codecs ? { codecs: Object.fromEntries(Object.keys(support.codecs).map((k) => [k, blocked])) as unknown as NonNullable<WebExportSupport['codecs']> } : {}), environment: { ok: false, message, issues: errors.map((i) => i.type) } }
        }
      }
    } catch { /* the export itself runs the same check and reports its own error */ }
    return support
  } catch {
    return describeExportSupport({})
  }
}

/**
 * Export the approved personalization as a real video file, entirely in the
 * browser. Never throws: every failure comes back as a classified result.
 */
export async function exportPersonalizedVideo(
  options: WebExportOptions,
): Promise<WebExportResult> {
  // Extra videos chosen from the computer are blob: URLs that live in this tab. A dead one used to stall the render for ~28 s and fail
  // with a frame-extraction error; now it is re-made from the kept File for this export (and revoked after), or reported before rendering.
  const prepared = await prepareLocalVideoLayers(options.inputProps)
  if (prepared.missing.length) return { ok: false, reason: 'render-failed', error: missingLocalVideoMessage(prepared.missing) }
  try {
    return await exportPersonalizedVideoPrepared(prepared.props === options.inputProps ? options : { ...options, inputProps: prepared.props })
  } finally {
    prepared.cleanup()
  }
}

async function exportPersonalizedVideoPrepared(
  options: WebExportOptions,
): Promise<WebExportResult> {
  const { inputProps: rawInputProps, onProgress, signal } = options

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      ok: false,
      reason: 'unsupported-browser',
      error: 'The branded video is rendered in your browser, which is not available right now.',
    }
  }
  if (signal?.aborted) {
    return { ok: false, reason: 'cancelled', error: 'Render cancelled before it started.' }
  }

  if (options.gif || options.webp) {
    const { exportPersonalizedGif } = await import('./gifExport')
    return exportPersonalizedGif({ animated: options.webp ? 'webp' : 'gif', inputProps: rawInputProps, onProgress, signal, applyViewerAdjustments: options.applyViewerAdjustments })
  }

  // The web renderer cannot draw SVG images, so SVG logos and photos are
  // turned into PNGs first; the preview already shows them either way.
  // A viewer's own picture/caption adjustments are viewing-only and must never be rendered into a file.
  const rasterized = await rasterizeSvgImages(options.applyViewerAdjustments ? keepViewerAdjustments(rawInputProps) : stripViewerOverride(rawInputProps))
  // Final-mix safety limiter: the summed narration + music + video sound is measured from the real decoded audio and, where it
  // would pass the ceiling, every channel is lowered by the same per-frame gain (the preview applies the same plan).
  const { withMixLimiter } = await import('./localAI/audio/mixPlan')
  const mixed = await withMixLimiter(rasterized.settings, rasterized.isImageSource ? null : rasterized.videoUrl, rasterized.audioUrl)
  const mixedProps = mixed.settings === rasterized.settings ? rasterized : { ...rasterized, settings: mixed.settings }
  const transparent = options.transparent === true
  const inputProps = transparent ? { ...mixedProps, transparent: true } : mixedProps
  const settings = inputProps.settings
  // Library animations are drawn by a second pass: the first pass stays full size (the animations are laid out on it), and the
  // customer's size and quality are applied to the FINAL file by that second pass. Without animations they apply to the only pass.
  const withLibrary = hasLibraryAnimations(settings)
  const finalScale = clampExportScale(options.scale)
  const scale = withLibrary ? 1 : finalScale
  if (transparent && withLibrary) return { ok: false, reason: 'unsupported-codec', error: 'A transparent video cannot include library animations (they are drawn by a second pass that has no alpha). Remove them or turn transparency off.' }
  if (transparent) { const blocked = transparentBlocker(options.videoCodec ?? null, options.container ?? null); if (blocked) return { ok: false, reason: 'unsupported-codec', error: blocked } }
  const chosenQuality = chosenExportBitrate(options.videoBitrate)
  // The first pass of a library export is an intermediate that gets encoded again: it keeps the renderer's default quality.
  const quality = withLibrary ? null : chosenQuality
  const width = evenDimension(settings?.width ?? 0)
  const height = evenDimension(settings?.height ?? 0)
  const fps = settings?.fps && settings.fps > 0 ? settings.fps : 30
  if (finalScale > 1 && withLibrary) {
    return { ok: false, reason: 'render-failed', error: 'Animations from the library are drawn at the project size (1080p). Choose 1080p or smaller for this video, or remove the library animations.' }
  }
  // The export includes the opening and closing scenes around the video.
  const durationInFrames = Math.max(1, settings ? totalDurationInFrames(settings) : 1)

  // Background removal: the export draws the presenter from measured masks. If this page does not have them
  // yet (for example the project was just reopened), measure them first rather than exporting the original
  // background by mistake.
  if (settings?.cutout?.enabled && inputProps.videoUrl && !inputProps.isImageSource) {
    try {
      await ensureMasks(inputProps.videoUrl, { signal })
    } catch (error) {
      if (signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
      return {
        ok: false,
        reason: 'render-failed',
        error: `Background removal could not be prepared: ${error instanceof Error ? error.message : String(error)}`,
      }
    }
  }

  let renderer: LoadedWebRenderer
  try {
    renderer = await loadWebRenderer()
  } catch (error) {
    return {
      ok: false,
      reason: 'unsupported-browser',
      error: `Could not load the in-browser video renderer: ${
        error instanceof Error ? error.message : String(error)
      }`,
    }
  }

  // ── Capability detection, BEFORE anything is rendered ────────────────────
  let codecSupport: Awaited<ReturnType<typeof detectCodecSupport>>
  try {
    codecSupport = await detectCodecSupport(renderer)
  } catch (error) {
    return {
      ok: false,
      reason: 'unsupported-browser',
      error: `This browser could not report its video encoding support: ${
        error instanceof Error ? error.message : String(error)
      }`,
    }
  }

  const plan = chooseWebExportProfile({
    video: codecSupport.video,
    audio: codecSupport.audio,
    requestedVideoCodec: options.videoCodec ?? (transparent ? 'vp9' : null),
    requestedContainer: options.container ?? (transparent && !options.videoCodec ? 'webm' : null),
    requestedAudioCodec: options.audioCodec ?? null,
  })
  if (plan.error) {
    return { ok: false, reason: plan.errorReason, error: plan.error }
  }

  let capability: CanRenderMediaOnWebResult
  try {
    capability = await renderer.canRenderMediaOnWeb({
      container: plan.profile.container,
      videoCodec: plan.profile.videoCodec,
      audioCodec: plan.audioCodec,
      width: evenDimension(settings?.width ?? 0),
      height: evenDimension(settings?.height ?? 0),
      ...(scale !== 1 ? { scale } : {}),
      ...(quality ? { videoBitrate: quality } : {}),
      ...(transparent ? { transparent: true } : {}),
      muted: plan.muted,
    })
  } catch (error) {
    return {
      ok: false,
      reason: 'unsupported-browser',
      error: `This browser could not be checked for video encoding support: ${
        error instanceof Error ? error.message : String(error)
      }`,
    }
  }

  if (!capability.canRender) {
    const reason = webExportFailureReason(capability.issues)
    const details = capability.issues
      .filter((issue) => issue.severity === 'error')
      .map((issue) => issue.message)
      .join(' ')
    const fallback =
      reason === 'unsupported-browser'
        ? webRenderUnsupportedMessage(plan.profile)
        : 'The in-browser render could not be started.'
    // WebGL / WebCodecs problems get a message that names the browser and what to try, not the renderer's own wording.
    const environment = describeEnvironmentIssues(capability.issues, detectBrowser(currentUserAgent()))
    return { ok: false, reason, error: environment ?? (details || fallback) }
  }

  // ── Render ───────────────────────────────────────────────────────────────
  // One render at a time. `activeController` is cleared only when a render has fully settled, so a render that was
  // just cancelled still counts until it is done; a second one started in that window is refused rather than
  // overwriting the controller (which would leave "Cancel" aimed at the wrong render).
  if (renderBlocksNewOne()) {
    return {
      ok: false,
      reason: 'busy',
      error: 'Another render is still running or finishing. Try again in a moment.',
    }
  }
  const controller = new AbortController()
  activeController = controller
  cancelRequestedAt = 0
  const forwardAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) {
      activeController = null
      return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
    }
    signal.addEventListener('abort', forwardAbort, { once: true })
  }

  // The credits for openly licensed media in this video, unless the caller supplied its own text (empty string = write none).
  const creditsText = (options.description ?? creditsForInput(inputProps)).trim()
  // No frame progress for RENDER_STALL_MS: abort the renderer (releases it) and fail with a plain message instead of waiting forever.
  let stalled = false
  let lastProgress = -1
  const stallGuard = createStallGuard(RENDER_STALL_MS, () => {
    stalled = true
    controller.abort()
  })
  try {
    // The race sits INSIDE the wrappers, so the canvas patch and the worker-URL cleanup unwind even if the renderer never settles.
    // A transparent render makes mediabunny's colour/alpha splitter worker, whose script URL mediabunny keeps for the life of the page and reuses
    // for every later transparent render: revoking it (what the cleanup does) made the 3rd transparent export of a session fail with
    // "Color/alpha splitter worker error". That URL exists once per page, not per render, and a transparent render has no AAC worker to clean up.
    const cleanup: typeof withWorkerBlobCleanup = transparent ? (run) => run() : withWorkerBlobCleanup
    const result = await cleanup(() => withExportRenderScale(scale, () => withTextShadowAlphaFix(() => Promise.race([stallGuard.promise, renderer.renderMediaOnWeb({
      composition: {
        id: PERSONALIZATION_COMPOSITION_ID,
        component: PersonalizationComposition,
        // The composition keeps its own size; `scale` makes the file smaller (720p) without re-laying the text out.
        width: evenDimension(settings?.width ?? 0),
        height: evenDimension(settings?.height ?? 0),
        fps,
        durationInFrames,
        defaultProps: inputProps,
      },
      ...(scale !== 1 ? { scale } : {}),
      ...(quality ? { videoBitrate: quality } : {}),
      ...(transparent ? { transparent: true } : {}),
      inputProps,
      container: plan.profile.container,
      videoCodec: plan.profile.videoCodec,
      audioCodec: plan.audioCodec,
      muted: plan.muted,
      metadata: creditsText ? { description: creditsText.slice(0, 4000) } : null,
      // Remotion 4.x asks every web render for a licence key. A company licence can be supplied through
      // VITE_REMOTION_LICENSE_KEY; otherwise the free licence applies (same as the recorder and export runner).
      licenseKey: REMOTION_LICENSE_KEY,
      signal: controller.signal,
      onProgress: (progress) => {
        const clamped = clampProgress(progress.progress)
        // Only a frame that moved the bar forward counts as progress.
        if (clamped > lastProgress) {
          lastProgress = clamped
          stallGuard.touch()
        }
        // With library animations a second pass follows, so this pass fills the first 70% of the bar.
        onProgress?.(clamped * (withLibrary ? 0.7 : 1))
      },
    })])))) 
    stallGuard.stop()
    const blob = await result.getBlob()
    if (withLibrary) {
      // The animations come from the Timeline Editor's library and run in its sandboxed export frame: render them over the finished video.
      const second = await addLibraryAnimationsToVideo(blob, settings, { width, height, durationInFrames }, {
        // Same container and codec as the first pass, so a browser without H.264 still works.
        container: plan.profile.container,
        videoCodec: plan.profile.videoCodec,
        audioCodec: plan.audioCodec,
        muted: plan.muted,
        ...(finalScale < 1 ? { scale: finalScale } : {}),
        ...(typeof chosenQuality === 'string' ? { videoQuality: chosenQuality } : {}),
        ...(typeof chosenQuality === 'number' ? { videoBitrate: chosenQuality } : {}),
        signal: controller.signal,
        onProgress: (p) => onProgress?.(clampProgress(0.7 + p * 0.3)),
      })
      if (!second.ok) {
        return { ok: false, reason: second.reason === 'cancelled' ? 'cancelled' : 'render-failed', error: second.error }
      }
      return { ok: true, blob: second.blob, mimeType: second.mimeType, extension: second.extension, warning: plan.warning, probe: await probeExport(second.blob), mixLimiter: mixed.result && { peakBeforeDb: mixed.result.peakBeforeDb, peakAfterDb: mixed.result.peakAfterDb, maxReductionDb: mixed.result.maxReductionDb, limitedFrames: mixed.result.limitedFrames, notes: mixed.result.notes } }
    }
    return {
      ok: true,
      blob,
      mimeType: WEB_RENDER_MIME_TYPE[plan.profile.container],
      extension: WEB_RENDER_EXTENSION[plan.profile.container],
      warning: plan.warning,
      probe: await probeExport(blob),
      mixLimiter: mixed.result && { peakBeforeDb: mixed.result.peakBeforeDb, peakAfterDb: mixed.result.peakAfterDb, maxReductionDb: mixed.result.maxReductionDb, limitedFrames: mixed.result.limitedFrames, notes: mixed.result.notes },
    }
  } catch (error) {
    // The stall guard aborts the controller itself, so check it first: a stall is a failure, not a person's cancel.
    if (stalled || error instanceof RenderStalledError) {
      return { ok: false, reason: 'render-failed', error: new RenderStalledError().message }
    }
    if (controller.signal.aborted) {
      return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
    }
    return {
      ok: false,
      reason: 'render-failed',
      error: friendlyRenderError(error),
    }
  } finally {
    stallGuard.stop()
    if (signal) signal.removeEventListener('abort', forwardAbort)
    if (activeController === controller) activeController = null
  }
}

/**
 * A browser that cannot fetch the source video reports only "Failed to fetch" (Chrome), "Load failed" (Safari) or
 * "NetworkError…" (Firefox). Say what that means for the customer instead of printing the bare browser string.
 */
export function friendlyRenderError(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  if (/^(failed to fetch|load failed|networkerror)/i.test(message.trim())) {
    return "We couldn't read this video in your browser. Try a different demo or upload your own."
  }
  // The browser could not decode the video or picture (damaged file, or a format it does not support).
  if (/unsupported or unrecognizable format|unsupportedinputformat|no video track found|could not be decoded|failed to recognize format/i.test(message)) {
    return "Your browser can't read this video. The file may be damaged or in a format it doesn't support. Choose a different video (an MP4 works best) and try again."
  }
  // The renderer gave up waiting for the video to load.
  if (/delayrender|timeout|timed out/i.test(message)) {
    return 'The video took too long to load, so the render was stopped. Check your connection or choose a different video, then try again.'
  }
  // A long technical message (stack trace, file paths) is no use to the person; keep the details in the console.
  if (message.length > 240 || /\n\s*at\s/.test(message)) {
    console.error('[export] render failed:', error)
    return 'The video could not be rendered in this browser. Try again, or choose a different video.'
  }
  return message || 'The in-browser render failed.'
}

/** Hand the finished file to the user as a direct download. */
export function downloadWebExportBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // The download owns the blob once the click has been dispatched; the URL is
  // only kept around long enough for slow browsers to pick it up.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export type { WebExportPlan }
