/**
 * Animations from the Timeline Editor's library (HyperFrames blocks and Remotion UI items), added to a personalized video.
 *
 * They are not drawn by the personalization composition: the library items run in the timeline editor's sandboxed frames
 * (preview: `code-preview.html`, export: `export-runner.html`). So here they are plain data on the settings, and
 *  - the player lays the preview frame over the video (`LibraryAnimationsLayer`),
 *  - the export renders the personalized video first, then lays the animations over that file with the timeline's own export engine
 *    (`addLibraryAnimationsToVideo`). Both run in the browser: no server, no sign-in, no credits.
 */

import type { PersonalizationPreviewSettings } from './types'

/** One library animation placed on the personalized video. Times are frames of the whole composition (scenes included). */
export interface LibraryAnimation {
  id: string
  /** Library id: a HyperFrames block (`lt-clean-bar`), `rui:<name>` or `tpl:<repo>:<name>`. */
  blockId: string
  title: string
  startFrame: number
  /** Frames it stays on screen. */
  durationInFrames: number
  /** The customer's values for the animation's editable fields, keyed like the library (`t1`, `t2`, colours...). */
  props: Record<string, string | number | boolean>
}

/** Which library groups the personalization modal offers. Widen as each group is checked in the free export. */
export const LIBRARY_ANIMATION_GROUPS: readonly string[] = ['Lower thirds']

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
    out.push({ id: r.id, blockId, title: typeof r.title === 'string' ? r.title : blockId, startFrame: start, durationInFrames: length, props })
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

/**
 * Composition layers (the timeline's own layer shape) for the animations. Imported lazily: the library catalog is large and only
 * needed once an animation is added.
 */
export async function libraryAnimationLayers(animations: readonly LibraryAnimation[], fps: number): Promise<Array<Record<string, unknown>>> {
  const { hyperframesItem, createHyperframesOverlay, hyperframesOverlayLayer } = await import('../../../../../cinegen/lib/hyperframes/overlay')
  const layers: Array<Record<string, unknown>> = []
  for (const a of animations) {
    const item = hyperframesItem(a.blockId)
    if (!item) continue
    const clip = createHyperframesOverlay(item, a.startFrame / fps)
    clip.id = a.id
    clip.start = a.startFrame / fps
    clip.end = (a.startFrame + a.durationInFrames) / fps
    clip.props = { ...clip.props, ...a.props }
    layers.push(hyperframesOverlayLayer(clip, fps) as unknown as Record<string, unknown>)
  }
  return layers
}

/** The model shown in the sandboxed preview frame: the animations only, on a transparent background. */
export async function libraryPreviewModel(animations: readonly LibraryAnimation[], size: LibraryModelSize): Promise<Record<string, unknown>> {
  const layers = await libraryAnimationLayers(animations, size.fps)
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
    const layers = await libraryAnimationLayers(animations, fps)
    const model = {
      fps,
      width: size.width,
      height: size.height,
      durationInFrames: size.durationInFrames,
      durationInSeconds: size.durationInFrames / fps,
      background: '#000000',
      layers: [
        { id: 'personalized-video', kind: 'video', trackIndex: 0, from: 0, durationInFrames: size.durationInFrames, effects: [], keyframes: null, src: url, volume: 1 },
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
