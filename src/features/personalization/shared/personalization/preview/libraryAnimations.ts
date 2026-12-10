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
 * The model shown in the sandboxed preview frame: the overlay animations only, on a transparent background. Intros and outros play
 * before and after the video, so they are not laid over it; they appear in the exported file.
 */
export async function libraryPreviewModel(animations: readonly LibraryAnimation[], size: LibraryModelSize): Promise<Record<string, unknown>> {
  const layers = await libraryAnimationLayers(animations.filter((a) => placementOf(a) === 'overlay'), size.fps)
  const last = Math.max(1, ...layers.map((l) => Number(l.from) + Number(l.durationInFrames)))
  return { version: 1, fps: size.fps, width: size.width, height: size.height, durationInFrames: last, background: 'transparent', layers, audio: [], transitions: [], fonts: [] }
}

export interface LibraryPassOptions {
  /** Called with 0..1 for this pass only. */
  onProgress?: (progress: number) => void
  signal?: AbortSignal
}

export type LibraryPassResult =
  | { ok: true; blob: Blob; mimeType: 'video/mp4'; extension: 'mp4' }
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
  if (options.signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
  const url = URL.createObjectURL(video)
  try {
    const { exportModel } = await import('../../../../../lib/editor/remotion/exportClient.js')
    const plan = planLibraryTimeline(animations, size.durationInFrames)
    const layers = await libraryAnimationLayers(animations, fps, plan.startOf, true)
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
      container: 'mp4',
      quality: size.height > 1200 ? '4k' : '1080p',
      onProgress: (p: number) => options.onProgress?.(Math.min(1, Math.max(0, Number(p) || 0))),
      signal: options.signal,
    })
    return { ok: true, blob, mimeType: 'video/mp4', extension: 'mp4' }
  } catch (error) {
    if (options.signal?.aborted) return { ok: false, reason: 'cancelled', error: 'Render cancelled.' }
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, reason: 'render-failed', error: `The animations could not be added: ${message}` }
  } finally {
    URL.revokeObjectURL(url)
  }
}
