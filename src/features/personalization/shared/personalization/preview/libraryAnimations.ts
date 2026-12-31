/**
 * Animations from the animation library (HyperFrames blocks, Remotion items and motion graphics), added to a personalized video.
 *
 * They are not drawn by the personalization composition: the library items run in the timeline editor's sandboxed frames
 * (preview: `code-preview.html`, export: `export-runner.html`). So here they are plain data on the settings, and
 *  - the player lays the preview frame over the video (`LibraryAnimationsLayer`),
 *  - the export renders the personalized video first, then lays the animations over that file with the timeline's own export engine
 *    (`addLibraryAnimationsToVideo`). Both run in the browser: no server, no sign-in, no credits.
 */

import type { PersonalizationPreviewSettings } from './types'

export type LibraryPlacement = 'overlay' | 'intro' | 'outro'

/** One library animation placed on the personalized video. Times are frames of the whole composition (scenes included). */
export interface LibraryAnimation {
  id: string
  /** Library id: a HyperFrames block (`lt-clean-bar`), `rui:<name>`, `tpl:<repo>:<name>` or a motion graphic (`mg:<id>`). */
  blockId: string
  /**
   * Where it goes. `overlay` is drawn over the personalized video (lower thirds, headlines, callouts...). `intro` and `outro` are
   * full-frame animations (scenes, charts, code, backgrounds...) that play on their own before or after it, so they never cover it.
   */
  placement?: LibraryPlacement
  title: string
  startFrame: number
  /** Frames it stays on screen. */
  durationInFrames: number
  /** The customer's values for the animation's editable fields, keyed like the library (`t1`, `t2`, colours...). */
  props: Record<string, string | number | boolean>
}

export const MAX_LIBRARY_ANIMATIONS = 8

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Reads saved data; anything malformed is dropped rather than trusted. */
export function normalizeLibraryAnimations(raw: unknown): LibraryAnimation[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: LibraryAnimation[] = []
  for (const r of raw.slice(0, MAX_LIBRARY_ANIMATIONS)) {
    if (!isRecord(r)) continue
    const blockId = typeof r.blockId === 'string' ? r.blockId : ''
    if (!blockId || typeof r.id !== 'string') continue
    const props: LibraryAnimation['props'] = {}
    if (isRecord(r.props)) {
      for (const [k, v] of Object.entries(r.props)) if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') props[k] = v
    }
    const start = typeof r.startFrame === 'number' && Number.isFinite(r.startFrame) ? Math.max(0, Math.round(r.startFrame)) : 0
    const length = typeof r.durationInFrames === 'number' && Number.isFinite(r.durationInFrames) ? Math.max(1, Math.round(r.durationInFrames)) : 120
    const placement: LibraryPlacement = r.placement === 'intro' || r.placement === 'outro' ? r.placement : 'overlay'
    out.push({ id: r.id, blockId, placement, title: typeof r.title === 'string' ? r.title : blockId, startFrame: start, durationInFrames: length, props })
  }
  return out.length ? out : undefined
}

/** Are there animations that are drawn OVER the video (as opposed to intros and outros, which are separate scenes)? */
export function hasLibraryOverlays(settings: Pick<PersonalizationPreviewSettings, 'libraryAnimations'> | undefined | null): boolean {
  return (settings?.libraryAnimations ?? []).some((a) => (a.placement ?? 'overlay') === 'overlay')
}

export function hasLibraryAnimations(settings: Pick<PersonalizationPreviewSettings, 'libraryAnimations'> | undefined | null): boolean {
  return (settings?.libraryAnimations?.length ?? 0) > 0
}

/** Brand text for the first two text fields of an animation (name, then offer/CTA), so it starts filled in. */
export function brandPropsFor(
  editables: ReadonlyArray<{ key: string; type: string; defaultValue: string | number | boolean; initialValue?: string | number | boolean }>,
  brand: { businessName?: string; headline?: string; offer?: string; cta?: string },
): LibraryAnimation['props'] {
  const props: LibraryAnimation['props'] = {}
  for (const e of editables) props[e.key] = e.initialValue ?? e.defaultValue
  const texts = editables.filter((e) => e.type === 'text')
  const first = brand.businessName?.trim() || brand.headline?.trim()
  const second = brand.offer?.trim() || brand.cta?.trim()
  if (texts[0] && first) props[texts[0].key] = first
  if (texts[1] && second) props[texts[1].key] = second
  return props
}

export interface LibraryModelSize {
  width: number
  height: number
  fps: number
  /** The personalized video's length. The preview model lasts at least this long, because the preview frame cannot seek past the
   *  model's end: a shorter model would freeze on the last overlay's final frame instead of showing the video without it. */
  durationInFrames?: number
}

export interface LibraryEditable {
  key: string
  type: string
  label?: string
  defaultValue: string | number | boolean
  initialValue?: string | number | boolean
}

/** What the panel and the export need to know about one library item, whichever catalog it comes from. */
export interface ResolvedLibraryItem {
  title: string
  /** Natural length in seconds. */
  seconds: number
  editables: LibraryEditable[]
  /** The composition layer (the timeline's own layer shape) for this animation, starting at `startFrame`. */
  layer: (animation: LibraryAnimation, fps: number, startFrame: number) => Record<string, unknown>
}

/**
 * Looks an item up in the library it belongs to: HyperFrames blocks, Remotion UI items and Remotion templates share one catalog; motion
 * graphics (`mg:`) have their own. Imported lazily: the catalogs are large and only needed once an animation is added.
 */
export async function resolveLibraryItem(blockId: string): Promise<ResolvedLibraryItem | undefined> {
  if (blockId.startsWith('mg:')) {
    const { loadMgTemplates, createMgOverlay, mgOverlayLayer } = await import('../../../../../cinegen/lib/occ/mg-templates')
    const raw = blockId.slice(3)
    // The motion graphics are downloaded on first use; if that fails the item is simply not found (the caller decides what to say).
    const t = await loadMgTemplates().then((all) => all.find((x) => x.id === raw || x.id === blockId), () => undefined)
    if (!t || !t.usable) return undefined
    return {
      title: t.name,
      seconds: t.durationInFrames / t.fps,
      editables: t.propSchema
        .filter((f) => f.type === 'text' || f.type === 'string')
        .map((f) => ({ key: f.key, type: 'text', label: f.label, defaultValue: String(f.defaultValue ?? t.props[f.key] ?? '') })),
      layer: (a, fps, startFrame) => {
        const clip = createMgOverlay(t, startFrame / fps)
        clip.id = a.id
        clip.start = startFrame / fps
        clip.end = (startFrame + a.durationInFrames) / fps
        clip.props = { ...clip.props, ...a.props }
        return mgOverlayLayer(clip, fps) as unknown as Record<string, unknown>
      },
    }
  }
  const { hyperframesItem, createHyperframesOverlay, hyperframesOverlayLayer } = await import('../../../../../cinegen/lib/hyperframes/overlay')
  const item = hyperframesItem(blockId)
  if (!item) return undefined
  return {
    title: item.title,
    seconds: item.duration,
    editables: item.editables as LibraryEditable[],
    layer: (a, fps, startFrame) => {
      const clip = createHyperframesOverlay(item, startFrame / fps)
      clip.id = a.id
      clip.start = startFrame / fps
      clip.end = (startFrame + a.durationInFrames) / fps
      clip.props = { ...clip.props, ...a.props }
      return hyperframesOverlayLayer(clip, fps) as unknown as Record<string, unknown>
    },
  }
}

/**
 * An overlay belongs over the personalized video only. With an outro after the video, one that runs past the video's end would
 * otherwise keep playing over the outro, so each overlay is cut at the video's end and one that starts after it is left out.
 */
export function clipOverlaysToVideo(animations: readonly LibraryAnimation[], videoFrames: number): LibraryAnimation[] {
  return animations.flatMap((a) => {
    if (placementOf(a) !== 'overlay') return [a]
    const room = videoFrames - a.startFrame
    if (room <= 0) return []
    return [room >= a.durationInFrames ? a : { ...a, durationInFrames: room }]
  })
}

export const placementOf = (a: Pick<LibraryAnimation, 'placement'>): LibraryPlacement => a.placement ?? 'overlay'

export interface LibraryTimelinePlan {
  introFrames: number
  outroFrames: number
  /** Frame each animation starts at on the final video (intros first, then the personalized video, then outros). */
  startOf: (animation: LibraryAnimation) => number
  totalFrames: number
}

/** Lays the animations out around the personalized video: intros before it, overlays on it, outros after it. */
export function planLibraryTimeline(animations: readonly LibraryAnimation[], videoFrames: number): LibraryTimelinePlan {
  const intros = animations.filter((a) => placementOf(a) === 'intro')
  const outros = animations.filter((a) => placementOf(a) === 'outro')
  const introFrames = intros.reduce((n, a) => n + a.durationInFrames, 0)
  const outroFrames = outros.reduce((n, a) => n + a.durationInFrames, 0)
  const starts = new Map<string, number>()
  let at = 0
  for (const a of intros) {
    starts.set(a.id, at)
    at += a.durationInFrames
  }
  at = introFrames + videoFrames
  for (const a of outros) {
    starts.set(a.id, at)
    at += a.durationInFrames
  }
  return {
    introFrames,
    outroFrames,
    startOf: (a) => starts.get(a.id) ?? introFrames + a.startFrame,
    totalFrames: introFrames + videoFrames + outroFrames,
  }
}

/**
 * Composition layers for the animations, each starting where `startOf` says. An animation that cannot be found is skipped in the
 * preview, but `strict` (the export) fails instead, so a video is never delivered with an animation silently missing.
 */
export async function libraryAnimationLayers(
  animations: readonly LibraryAnimation[],
  fps: number,
  startOf: (animation: LibraryAnimation) => number = (a) => a.startFrame,
  strict = false,
): Promise<Array<Record<string, unknown>>> {
  const layers: Array<Record<string, unknown>> = []
  for (const a of animations) {
    const item = await resolveLibraryItem(a.blockId)
    if (item) layers.push(item.layer(a, fps, startOf(a)))
    else if (strict) throw new Error(`"${a.title}" could not be loaded from the library`)
  }
  return layers
}

/**
 * The model shown in the sandboxed preview frame, on a transparent background. It follows the same timeline as the export: intros
 * first, then the personalized video (`size.durationInFrames` long), then outros, with each overlay cut at the video's end. The
 * player shifts the personalized video by the intros' length, so the frame number it sends here is the position on this timeline.
 */
export async function libraryPreviewModel(animations: readonly LibraryAnimation[], size: LibraryModelSize): Promise<Record<string, unknown>> {
  const videoFrames = Math.max(1, size.durationInFrames ?? 0)
  const plan = planLibraryTimeline(animations, videoFrames)
  const layers = await libraryAnimationLayers(clipOverlaysToVideo(animations, videoFrames), size.fps, plan.startOf)
  const last = Math.max(1, plan.totalFrames, ...layers.map((l) => Number(l.from) + Number(l.durationInFrames)))
  return { version: 1, fps: size.fps, width: size.width, height: size.height, durationInFrames: last, background: 'transparent', layers, audio: [], transitions: [], fonts: [] }
}

/**
 * The frame of the personalized video itself that a position on the preview timeline shows. Inside an intro it is the video's first
 * frame and inside an outro its last, so a capture there still shows the video.
 */
export function toVideoFrame(timelineFrame: number, introFrames: number, videoFrames: number): number {
  return Math.min(Math.max(0, videoFrames - 1), Math.max(0, Math.round(timelineFrame) - introFrames))
}

export interface LibraryPassOptions {
  /** The container and video codec the first pass was encoded with. The second pass uses the same ones, so a browser that
   *  can only encode VP8/VP9 is not asked for H.264. Defaults to MP4 / H.264. */
  container?: 'mp4' | 'webm' | 'mkv' | 'mov'
  videoCodec?: string
  /** The audio codec the first pass negotiated (null when no audio codec could be encoded), and whether it fell back to a silent
   *  video. Passing them on keeps that fallback; otherwise the renderer would pick its own audio codec and could reject the export. */
  audioCodec?: string | null
  muted?: boolean
  /** The customer's export size (0.25..1) and quality preset: the animations are laid out at the full project size, then the finished file is scaled and encoded with these. */
  scale?: number
  videoQuality?: 'very-low' | 'low' | 'medium' | 'high' | 'very-high'
  /** A number of bits per second instead of a preset (the customer's exact bitrate). */
  videoBitrate?: number
  /** Called with 0..1 for this pass only. */
  onProgress?: (progress: number) => void
  signal?: AbortSignal
}

const CONTAINER_MIME: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime' }

export type LibraryPassResult =
  | { ok: true; blob: Blob; mimeType: string; extension: string }
  | { ok: false; reason: 'cancelled' | 'render-failed'; error: string }

/**
 * Second export pass: the finished personalized video becomes the base video, and the timeline's export engine draws the library
 * animations over it. The first pass already holds the sound, so it is carried across unchanged.
 */
export async function addLibraryAnimationsToVideo(
  video: Blob,
  settings: Pick<PersonalizationPreviewSettings, 'libraryAnimations' | 'fps'>,
  size: { width: number; height: number; durationInFrames: number },
  options: LibraryPassOptions = {},
): Promise<LibraryPassResult> {
  const animations = settings.libraryAnimations ?? []
  const fps = settings.fps > 0 ? settings.fps : 30
  const container = options.container ?? 'mp4'
  if (options.signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
  const url = URL.createObjectURL(video)
  try {
    const { exportModel } = await import('../../../../../lib/editor/remotion/exportClient.js')
    const plan = planLibraryTimeline(animations, size.durationInFrames)
    const layers = await libraryAnimationLayers(clipOverlaysToVideo(animations, size.durationInFrames), fps, plan.startOf, true)
    // The loading above can take a while: a cancel that arrived meanwhile must not start the render.
    if (options.signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
    const model = {
      fps,
      width: size.width,
      height: size.height,
      durationInFrames: plan.totalFrames,
      durationInSeconds: plan.totalFrames / fps,
      background: '#0b0b0b',
      layers: [
        // The personalized video sits after any intros; its own sound goes with it.
        { id: 'personalized-video', kind: 'video', trackIndex: 0, from: plan.introFrames, durationInFrames: size.durationInFrames, effects: [], keyframes: null, src: url, volume: 1 },
        ...layers,
      ],
      fonts: [],
    }
    const blob: Blob = await exportModel(model, {
      container,
      ...(options.videoCodec ? { videoCodec: options.videoCodec } : {}),
      ...(options.audioCodec !== undefined ? { audioCodec: options.audioCodec } : {}),
      ...(options.muted !== undefined ? { muted: options.muted } : {}),
      ...(options.scale !== undefined && options.scale < 1 ? { scale: options.scale } : {}),
      ...(options.videoQuality ? { videoQuality: options.videoQuality } : {}),
      ...(typeof options.videoBitrate === 'number' ? { videoBitrate: options.videoBitrate } : {}),
      // Every animation here was asked for by the customer: a failure to draw one is an error, never a silent gap.
      strictCode: true,
      quality: size.height > 1200 ? '4k' : '1080p',
      onProgress: (p: number) => options.onProgress?.(Math.min(1, Math.max(0, Number(p) || 0))),
      signal: options.signal,
    })
    // A cancel that arrived too late for the runner to stop must not hand back a finished download.
    if (options.signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
    return { ok: true, blob, mimeType: CONTAINER_MIME[container] ?? 'video/mp4', extension: container }
  } catch (error) {
    if (options.signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, reason: 'render-failed', error: `The animations could not be added: ${message}` }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * The timeline model for ONE captured frame: the finished frame is the picture, and the overlay animations are drawn over it.
 * Intros and outros are separate scenes before and after the video, so a still of the video never includes them.
 */
export async function libraryStillModel(
  stillUrl: string,
  settings: Pick<PersonalizationPreviewSettings, 'libraryAnimations' | 'fps'>,
  size: { width: number; height: number; durationInFrames: number },
): Promise<Record<string, unknown>> {
  const fps = settings.fps > 0 ? settings.fps : 30
  const overlays = (settings.libraryAnimations ?? []).filter((a) => placementOf(a) === 'overlay')
  const layers = await libraryAnimationLayers(overlays, fps, (a) => a.startFrame, true)
  return {
    fps,
    width: size.width,
    height: size.height,
    durationInFrames: size.durationInFrames,
    durationInSeconds: size.durationInFrames / fps,
    background: '#0b0b0b',
    layers: [{ id: 'personalized-frame', kind: 'image', trackIndex: 0, from: 0, durationInFrames: size.durationInFrames, effects: [], keyframes: null, src: stillUrl }, ...layers],
    fonts: [],
  }
}

export type LibraryStillResult = { ok: true; blob: Blob } | { ok: false; error: string; cancelled?: boolean }

/**
 * Draws the overlay animations over a captured frame (PNG in, PNG out) with the timeline's sandboxed engine, so "Capture complete
 * composition", the clipboard copy and the GIF match what the player and the MP4 show. `scale` resizes the result (the GIF is small).
 */
export async function compositeLibraryOverStill(
  still: Blob,
  settings: Pick<PersonalizationPreviewSettings, 'libraryAnimations' | 'fps'>,
  size: { width: number; height: number; durationInFrames: number },
  frame: number,
  scale = 1,
  signal?: AbortSignal,
): Promise<LibraryStillResult> {
  if (!(settings.libraryAnimations ?? []).some((a) => placementOf(a) === 'overlay')) return { ok: true, blob: still }
  const cancelled: LibraryStillResult = { ok: false, error: 'Capture cancelled.', cancelled: true }
  if (signal?.aborted) return cancelled
  const url = URL.createObjectURL(still)
  try {
    const { renderStill } = await import('../../../../../lib/editor/remotion/exportClient.js')
    const model = await libraryStillModel(url, settings, size)
    if (signal?.aborted) return cancelled
    const { blob: jpeg, codeErrors } = (await renderStill(model, frame)) as { blob: Blob; codeErrors?: Record<string, unknown> }
    if (signal?.aborted) return cancelled
    // A block that could not load (a missing file, a failed script) is reported here, not thrown: never save an image without its animation.
    const fatal = Object.values(codeErrors ?? {}).map(String).filter((m) => !m.startsWith('[hyperframes:note] ')).map((m) => m.replace('[hyperframes:error] ', ''))
    if (fatal.length) return { ok: false, error: `The animations could not be drawn on the frame: ${fatal.join(' ')}` }
    const bitmap = await createImageBitmap(jpeg)
    const w = Math.max(2, Math.round((size.width * scale) / 2) * 2)
    const h = Math.max(2, Math.round((size.height * scale) / 2) * 2)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
    bitmap.close?.()
    const png: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    return png ? { ok: true, blob: png } : { ok: false, error: 'The animations could not be drawn on the frame.' }
  } catch (error) {
    return { ok: false, error: `The animations could not be drawn on the frame: ${error instanceof Error ? error.message : String(error)}` }
  } finally {
    URL.revokeObjectURL(url)
  }
}
