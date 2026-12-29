/**
 * Shapes (`settings.shapes`) and Lottie clips (`settings.lotties`) as editable overlay items.
 *
 * They are stored separately from the layer list (they have their own geometry and renderers), but the editor treats them like layers:
 * selectable on the stage, drag and resize handles, lock / hide / reorder / delete, keyframes and timing. This module is the pure side of
 * that: one `OverlayItem` view over both stores, the composition patch for every edit (a locked item refuses geometry edits), the boxes
 * the placement and quality checks use, and the stage resize math. No React; unit-tested.
 */
import { buildShapeGeometry, SHAPE_KIND_LABELS, type ShapeLayer } from './shapes'
import { shapeSweepBox, type SweepBox } from './shapeExtras'
import { lottieBoxPx, type LottieClip } from './lottie'
import { videoLayerBoxPx, type VideoLayer } from './videoLayers'
import { rotatedExtent } from './rotation'
import type { LayerKeyframe } from './keyframes'
import type { MotionBlurSettings } from './motionBlur'
import type { PreviewLayer, PreviewAnimationId } from './types'
import type { HandleId, Pt, TransformBox } from '../guided/editor/transform'
import { resizeBoxFree, resizeFromHandle } from '../guided/editor/transform'

export type OverlayItemSource = 'shape' | 'lottie' | 'video'
/** How the stage resize handles act: both sides independently, both sides together (aspect kept), or width only (lines). */
export type ItemResizeMode = 'free' | 'uniform' | 'horizontal'

export interface OverlayItem {
  id: string
  source: OverlayItemSource
  /** The shape kind, or 'lottie'. */
  kind: string
  label: string
  visible: boolean
  locked: boolean
  /** Centre as 0..1 fractions of the frame. */
  x: number
  y: number
  rotation: number
  opacity: number
  startFrame: number
  endFrame?: number
  animationDelay: number
  keyframes?: LayerKeyframe[]
  motionBlur?: MotionBlurSettings
  front: boolean
  /** Drawn box in composition px, before rotation. */
  w: number
  h: number
  resize: ItemResizeMode
  rotatable: boolean
  /** Video layers only: the clip, where its poster frame is taken (seconds into the clip) and the corner radius (fraction of the shorter side). */
  posterSrc?: string
  posterTime?: number
  posterRadius?: number
  /** A shape that moves along a path: the box it covers over its whole trip (composition px, rotation included). Collision checks and the stage use it instead of the base box. */
  sweep?: SweepBox
  /** A mask shape: it is not drawn (it clips another layer or the main picture), so it blocks nothing. */
  mask?: boolean
}

export interface ItemSettings {
  shapes?: ShapeLayer[]
  lotties?: LottieClip[]
  videoLayers?: VideoLayer[]
  width: number
  height: number
}

/** The part of the composition settings an item edit writes. */
export interface ItemCompositionPatch { shapes?: ShapeLayer[] | undefined; lotties?: LottieClip[] | undefined; videoLayers?: VideoLayer[] | undefined }

export type ItemPatch = Partial<{
  x: number; y: number; width: number; height: number; rotation: number; opacity: number
  visible: boolean; locked: boolean; startFrame: number; endFrame: number | undefined
  keyframes: LayerKeyframe[] | undefined; motionBlur: MotionBlurSettings | undefined; front: boolean; fontSize: number
}>

const GEOMETRY_KEYS: (keyof ItemPatch)[] = ['x', 'y', 'width', 'height', 'rotation', 'fontSize']
const UNIFORM_KINDS = new Set(['circle', 'polygon', 'star', 'counter', 'pie'])
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const r4 = (n: number) => Math.round(n * 10000) / 10000

export const isShapeItemId = (id: string) => id.startsWith('shape-')

function shapeItem(s: ShapeLayer, compW: number, compH: number): OverlayItem {
  const g = buildShapeGeometry(s, compW, compH)
  const linear = s.kind === 'line' || s.kind === 'divider'
  const h = s.kind === 'progress-bar' ? Math.max(2, Math.round(s.height * compW))
    : s.kind === 'counter' ? Math.round((s.fontSize ?? 0.08) * compW * 1.25)
    : linear ? Math.max(1, g.strokePx) : g.height
  return {
    id: s.id, source: 'shape', kind: s.kind, label: SHAPE_KIND_LABELS[s.kind], visible: s.visible, locked: !!s.locked,
    x: s.x, y: s.y, rotation: s.rotation, opacity: s.opacity, startFrame: s.startFrame, endFrame: s.endFrame, animationDelay: s.animationDelay,
    keyframes: s.keyframes, motionBlur: s.motionBlur, front: !!s.front, w: g.width, h,
    resize: linear ? 'horizontal' : UNIFORM_KINDS.has(s.kind) ? 'uniform' : 'free',
    rotatable: s.kind !== 'progress-bar' && s.kind !== 'counter',
    sweep: shapeSweepBox(s, g.width, h, compW, compH) ?? undefined,
    mask: s.maskTarget ? true : undefined,
  }
}

function lottieItem(c: LottieClip, compW: number): OverlayItem {
  const b = lottieBoxPx(c, compW)
  return {
    id: c.id, source: 'lottie', kind: 'lottie', label: c.name || 'Lottie animation', visible: c.visible, locked: !!c.locked,
    x: c.x, y: c.y, rotation: c.rotation, opacity: c.opacity, startFrame: c.startFrame, endFrame: c.endFrame, animationDelay: 0,
    keyframes: c.keyframes, motionBlur: c.motionBlur, front: !!c.front, w: b.width, h: b.height, resize: 'uniform', rotatable: true,
  }
}

function videoItem(c: VideoLayer, compW: number): OverlayItem {
  const b = videoLayerBoxPx(c, compW)
  return {
    id: c.id, source: 'video', kind: 'video', label: c.name || 'Video', visible: c.visible, locked: !!c.locked,
    x: c.x, y: c.y, rotation: c.rotation, opacity: c.opacity, startFrame: c.startFrame, endFrame: c.endFrame, animationDelay: 0,
    keyframes: c.keyframes, front: !!c.front, w: b.width, h: b.height, resize: 'uniform', rotatable: true,
    posterSrc: c.src, posterTime: c.trimStart, posterRadius: c.radius,
  }
}

/** Every shape, Lottie clip and video layer as an item, back to front: shapes behind text, Lotties behind text, shapes above text, Lotties above text. */
export function listOverlayItems(s: ItemSettings): OverlayItem[] {
  const shapes = (s.shapes ?? []).map((x, i) => ({ item: shapeItem(x, s.width, s.height), key: [x.front ? 2 : 0, 0, i] }))
  const lotties = (s.lotties ?? []).map((x, i) => ({ item: lottieItem(x, s.width), key: [x.front ? 2 : 0, 1, i] }))
  const videos = (s.videoLayers ?? []).map((x, i) => ({ item: videoItem(x, s.width), key: [x.front ? 2 : 0, 2, i] }))
  return [...shapes, ...lotties, ...videos].sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2]).map((e) => e.item)
}

export function findOverlayItem(s: ItemSettings, id: string): OverlayItem | undefined {
  return listOverlayItems(s).find((i) => i.id === id)
}

/** The box a rotated item covers, in composition px (left/top/width/height). */
export function itemRect(item: OverlayItem, compW: number, compH: number): { left: number; top: number; width: number; height: number } {
  // A shape on a motion path occupies everything it passes over, not only where it starts.
  if (item.sweep) return { left: item.sweep.left, top: item.sweep.top, width: item.sweep.right - item.sweep.left, height: item.sweep.bottom - item.sweep.top }
  const e = rotatedExtent(item.w, item.h, item.rotation)
  const cx = item.x * compW
  const cy = item.y * compH
  return { left: cx - e.w / 2, top: cy - e.h / 2, width: e.w, height: e.h }
}

/** The same extent as the Arrange tools' visual box. */
export function itemVisualBox(item: OverlayItem, compW: number, compH: number): { left: number; top: number; right: number; bottom: number } {
  const r = itemRect(item, compW, compH)
  return { left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height }
}

/** A PreviewLayer-shaped stand-in so the timeline bars and the keyframe panel (which read start, end and keyframes) work on items too. */
export function itemAsLayer(item: OverlayItem): PreviewLayer {
  return {
    id: item.id, kind: 'productImage', visible: item.visible, x: item.x, y: item.y, scale: 1, animation: 'none' as PreviewAnimationId,
    animationDelay: item.animationDelay, startFrame: item.startFrame, endFrame: item.endFrame, opacity: item.opacity, rotation: item.rotation,
    keyframes: item.keyframes, locked: item.locked,
  } as PreviewLayer
}

/** Seconds an item is on screen, [start, end], for the placement checks. */
export function itemWindowSeconds(item: OverlayItem, fps: number, durationInFrames: number, endCardStartFrame?: number | null): [number, number] {
  const start = Math.max(0, item.startFrame + (item.animationDelay || 0)) / Math.max(1, fps)
  const last = Math.min(item.endFrame ?? durationInFrames, endCardStartFrame ?? Infinity)
  return [start, Math.max(start, last / Math.max(1, fps))]
}

// ── edits ───────────────────────────────────────────────────────────────────────────────────────────────────
function mapShape(s: ItemSettings, id: string, fn: (x: ShapeLayer) => ShapeLayer): ItemCompositionPatch | null {
  const list = s.shapes ?? []
  if (!list.some((x) => x.id === id)) return null
  return { shapes: list.map((x) => (x.id === id ? fn(x) : x)) }
}
function mapVideo(s: ItemSettings, id: string, fn: (x: VideoLayer) => VideoLayer): ItemCompositionPatch | null {
  const list = s.videoLayers ?? []
  if (!list.some((x) => x.id === id)) return null
  return { videoLayers: list.map((x) => (x.id === id ? fn(x) : x)) }
}
function mapLottie(s: ItemSettings, id: string, fn: (x: LottieClip) => LottieClip): ItemCompositionPatch | null {
  const list = s.lotties ?? []
  if (!list.some((x) => x.id === id)) return null
  return { lotties: list.map((x) => (x.id === id ? fn(x) : x)) }
}
const drop = <T extends object>(o: T, key: keyof T): T => { const c = { ...o }; delete c[key]; return c }

/**
 * The composition patch for one edit to an item, or null when the id is unknown or the edit changes nothing. A locked item ignores
 * geometry edits (position, size, rotation) unless the same edit unlocks it, exactly like a locked layer.
 */
export function patchOverlayItem(s: ItemSettings, id: string, patch: ItemPatch): ItemCompositionPatch | null {
  const locked = findOverlayItem(s, id)?.locked
  let p = patch
  if (locked && patch.locked !== false) {
    p = { ...patch }
    for (const k of GEOMETRY_KEYS) delete p[k]
  }
  if (Object.keys(p).length === 0) return null
  const common = <T extends ShapeLayer | LottieClip | VideoLayer>(x: T): T => {
    let n = { ...x } as T
    if (p.x !== undefined) n.x = r4(clamp(p.x, -0.5, 1.5))
    if (p.y !== undefined) n.y = r4(clamp(p.y, -0.5, 1.5))
    if (p.rotation !== undefined) n.rotation = Math.round(clamp(p.rotation, -180, 180) * 10) / 10
    if (p.opacity !== undefined) n.opacity = clamp(p.opacity, 0, 1)
    if (p.visible !== undefined) n.visible = p.visible
    if (p.startFrame !== undefined) {
      n.startFrame = Math.max(0, Math.round(p.startFrame))
      if (n.endFrame !== undefined && n.endFrame < n.startFrame) n.endFrame = n.startFrame
    }
    if ('endFrame' in p) {
      if (p.endFrame === undefined) n = drop(n, 'endFrame')
      else n.endFrame = Math.max(n.startFrame, Math.round(p.endFrame))
    }
    if ('keyframes' in p) {
      if (!p.keyframes || p.keyframes.length === 0) n = drop(n, 'keyframes')
      else n.keyframes = p.keyframes
    }
    if ('motionBlur' in p && !('src' in n)) {
      if (!p.motionBlur || p.motionBlur.intensity <= 0) n = drop(n, 'motionBlur')
      else n.motionBlur = { intensity: clamp(p.motionBlur.intensity, 0, 1), mode: p.motionBlur.mode === 'trail' ? 'trail' : 'blur' }
    }
    if (p.front !== undefined) { if (p.front) n.front = true; else n = drop(n, 'front') }
    if (p.locked !== undefined) { if (p.locked) n.locked = true; else n = drop(n, 'locked') }
    return n
  }
  if (isShapeItemId(id) || (s.shapes ?? []).some((x) => x.id === id)) {
    return mapShape(s, id, (x) => {
      const n = common(x)
      if (p.width !== undefined) n.width = r4(clamp(p.width, 0.005, 2))
      if (p.height !== undefined) n.height = r4(clamp(p.height, x.kind === 'line' || x.kind === 'divider' ? 0 : 0.005, 2))
      if (p.fontSize !== undefined && x.kind === 'counter') n.fontSize = r4(clamp(p.fontSize, 0.01, 0.5))
      return n
    })
  }
  if ((s.videoLayers ?? []).some((x) => x.id === id)) {
    return mapVideo(s, id, (x) => {
      const n = common(x)
      if (p.width !== undefined) n.width = r4(clamp(p.width, 0.02, 2))
      return n
    })
  }
  return mapLottie(s, id, (x) => {
    const n = common(x)
    if (p.width !== undefined) n.width = r4(clamp(p.width, 0.02, 2))
    return n
  })
}

export function removeOverlayItem(s: ItemSettings, id: string): ItemCompositionPatch | null {
  if ((s.shapes ?? []).some((x) => x.id === id)) { const l = (s.shapes ?? []).filter((x) => x.id !== id); return { shapes: l.length ? l : undefined } }
  if ((s.lotties ?? []).some((x) => x.id === id)) { const l = (s.lotties ?? []).filter((x) => x.id !== id); return { lotties: l.length ? l : undefined } }
  if ((s.videoLayers ?? []).some((x) => x.id === id)) { const l = (s.videoLayers ?? []).filter((x) => x.id !== id); return { videoLayers: l.length ? l : undefined } }
  return null
}

export type ItemMove = 'forward' | 'backward' | 'front' | 'back'

/** Where an item sits in the stack: its own store's order, plus "above the text layers" (`front`). */
function stackInfo(s: ItemSettings, id: string): { list: (ShapeLayer | LottieClip | VideoLayer)[]; index: number; source: OverlayItemSource } | null {
  const sh = (s.shapes ?? []).findIndex((x) => x.id === id)
  if (sh >= 0) return { list: s.shapes ?? [], index: sh, source: 'shape' }
  const lo = (s.lotties ?? []).findIndex((x) => x.id === id)
  if (lo >= 0) return { list: s.lotties ?? [], index: lo, source: 'lottie' }
  const vi = (s.videoLayers ?? []).findIndex((x) => x.id === id)
  if (vi >= 0) return { list: s.videoLayers ?? [], index: vi, source: 'video' }
  return null
}

/**
 * Whether `move` changes anything. Items stack inside their own store (a later one is drawn above an earlier one); going past either end
 * of it flips between "behind the text layers" and "above the text layers".
 */
export function canMoveOverlayItem(s: ItemSettings, id: string, move: ItemMove): boolean {
  const info = stackInfo(s, id)
  if (!info) return false
  const it = info.list[info.index]
  const front = !!it.front
  if (move === 'forward') return info.index < info.list.length - 1 || !front
  if (move === 'backward') return info.index > 0 || front
  if (move === 'front') return info.index < info.list.length - 1 || !front
  return info.index > 0 || front
}

export function moveOverlayItem(s: ItemSettings, id: string, move: ItemMove): ItemCompositionPatch | null {
  if (!canMoveOverlayItem(s, id, move)) return null
  const info = stackInfo(s, id)!
  const list = [...info.list]
  const [it] = list.splice(info.index, 1)
  let target = info.index
  let front = !!it.front
  const last = info.list.length - 1
  if (move === 'front') { target = last; front = true }
  else if (move === 'back') { target = 0; front = false }
  else if (move === 'forward') { if (info.index < last) target = info.index + 1; else front = true }
  else if (info.index > 0) target = info.index - 1
  else front = false
  const next = { ...it, front: front || undefined } as ShapeLayer & LottieClip & VideoLayer
  if (!front) delete next.front
  list.splice(target, 0, next)
  return info.source === 'shape' ? { shapes: list as ShapeLayer[] } : info.source === 'video' ? { videoLayers: list as VideoLayer[] } : { lotties: list as LottieClip[] }
}

/** Moving by a fraction of the frame; the centre stays inside the frame. */
export function moveOverlayItemBy(item: OverlayItem, dx: number, dy: number): ItemPatch {
  return { x: clamp(item.x + dx, 0, 1), y: clamp(item.y + dy, 0, 1) }
}

/** The box as the handles see it (composition px). */
export function itemTransformBox(item: OverlayItem, compW: number, compH: number): TransformBox {
  return { cx: item.x * compW, cy: item.y * compH, w: item.w, h: item.h, rotation: item.rotation }
}

/**
 * The item edit for dragging `handle` of its box to `pointer` (composition px). Free items (rectangles, bars, arrows...) resize each side
 * on its own, or keep their proportions with `keepAspect`; circles, polygons, stars, counters and Lotties always scale together; lines only
 * change length. The opposite corner or edge stays put.
 */
export function resizeOverlayItem(item: OverlayItem, handle: HandleId, pointer: Pt, compW: number, compH: number, keepAspect = false): ItemPatch {
  const box = itemTransformBox(item, compW, compH)
  const uniform = item.resize === 'uniform' || keepAspect
  if (uniform) {
    const r = resizeFromHandle(box, handle, pointer, { minFactor: 8 / Math.max(8, Math.min(item.w, item.h || item.w)), maxFactor: 20 })
    const patch: ItemPatch = { x: r4(r.cx / compW), y: r4(r.cy / compH), width: r4((item.w * r.factor) / compW) }
    if (item.source === 'shape' && item.kind === 'counter') patch.fontSize = r4(((item.h / 1.25) * r.factor) / compW)
    else if (item.source === 'shape' && item.kind !== 'line' && item.kind !== 'divider') patch.height = r4((item.h * r.factor) / compW)
    return patch
  }
  const r = resizeBoxFree(box, handle, pointer, 8)
  const patch: ItemPatch = { x: r4(r.cx / compW), y: r4(r.cy / compH), width: r4(r.w / compW) }
  if (item.resize === 'free') patch.height = r4(r.h / compW)
  return patch
}

export function itemHandles(item: OverlayItem): HandleId[] {
  return item.resize === 'horizontal' ? ['w', 'e'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
}
