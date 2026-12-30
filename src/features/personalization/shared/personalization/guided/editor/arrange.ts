/**
 * Editor actions that act on the selected layers: align to the frame or to each other, distribute, match text sizes, reset alignment and
 * fit text. Pure functions over the layers and the SAME measured boxes the stage and the renderer use (`layerBoxMetrics`), returning the
 * layer patches to apply. Nothing here touches layers that are locked, and a position change is always stored as the customer's own.
 */
import { layerBoxMetrics, MIN_LAYER_SCALE, type LayerBoxMetrics } from '../overlayGeometry'
import { isImageLayerKind, layerTextLayout } from '../../preview/presets'
import { rotatedExtent } from '../../preview/rotation'
import { anchorV, patchTypography, type TextAnchor } from '../../preview/textTypography'
import type { BrandFonts } from '../../templates/brandFont'
import type { PreviewLayer } from '../../preview/types'

export type AlignEdge = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom'
export interface LayerPatch { id: string; patch: Partial<PreviewLayer> }
export interface ArrangeContext {
  width: number
  height: number
  brandFonts?: BrandFonts
  /** The text each layer draws (brand fallbacks resolved). */
  textOf: (layer: PreviewLayer) => string | undefined
}

/** Frame inset the layout keeps text and pictures inside (same value `toBox` clamps to). */
export const ARRANGE_SAFE_MARGIN = 0.02

export interface VisualBox { left: number; top: number; right: number; bottom: number }

/**
 * A shape or Lottie clip taking part in an Arrange action next to the layers. `box` is where its pixels are (rotated bounds, composition
 * px); `x` / `y` are its centre as fractions of the frame, which is what the patch writes. A locked item is never moved.
 */
export interface ArrangeItem { id: string; box: VisualBox; x: number; y: number; locked?: boolean }

/** Where a layer's pixels are: the glyph extent for measured text (plus its background box), the box for pictures, grown to the rotated bounds. */
export function visualBox(layer: PreviewLayer, ctx: ArrangeContext): VisualBox {
  const m: LayerBoxMetrics = layerBoxMetrics(layer, ctx.width, ctx.height, isImageLayerKind(layer.kind) || layer.kind === 'design' ? undefined : ctx.textOf(layer), ctx.brandFonts)
  const bx = m.bleedXPx ?? 0
  const by = m.bleedYPx ?? 0
  const left = (m.inkLeftPx ?? m.leftPx) - bx
  const width = (m.inkWidthPx ?? m.widthPx) + 2 * bx
  const height = m.heightPx + 2 * by
  const cx = left + width / 2
  const cy = m.topPx + m.heightPx / 2
  const e = rotatedExtent(width, height, layer.rotation ?? 0)
  return { left: cx - e.w / 2, top: cy - e.h / 2, right: cx + e.w / 2, bottom: cy + e.h / 2 }
}

const isTextLayer = (l: PreviewLayer) => ['headline', 'businessName', 'offer', 'tagline', 'cta'].includes(l.kind)

/** The anchor with its horizontal part set to `edge`, keeping the vertical part the layer already has. */
function pinAnchor(layer: PreviewLayer, edge: 'left' | 'right'): TextAnchor {
  const v = anchorV(layer.typography?.anchor) ?? layer.verticalAlign ?? 'top'
  return (v === 'middle' ? `middle-${edge}` : `${v}-${edge}`) as TextAnchor
}

const movable = (l: PreviewLayer) => !l.locked && l.kind !== 'endCard' && l.kind !== 'design'
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const r4 = (n: number) => Math.round(n * 10000) / 10000

function shift(layer: PreviewLayer, dxPx: number, dyPx: number, ctx: ArrangeContext): Partial<PreviewLayer> {
  return { x: r4(clamp01(layer.x + dxPx / ctx.width)), y: r4(clamp01(layer.y + dyPx / ctx.height)) }
}

function edgeValue(b: VisualBox, edge: AlignEdge): number {
  return edge === 'left' ? b.left : edge === 'right' ? b.right : edge === 'top' ? b.top : edge === 'bottom' ? b.bottom : edge === 'hcenter' ? (b.left + b.right) / 2 : (b.top + b.bottom) / 2
}
const horizontal = (e: AlignEdge) => e === 'left' || e === 'right' || e === 'hcenter'

/** Moves every movable layer so its `edge` meets `target` (px on the axis the edge belongs to). Two passes: the safe-area clamp in `toBox` can stop a layer short. */
function alignTo(layers: PreviewLayer[], edge: AlignEdge, target: (layer: PreviewLayer, box: VisualBox) => number, ctx: ArrangeContext): LayerPatch[] {
  const out: LayerPatch[] = []
  for (const layer of layers.filter(movable)) {
    let current = layer
    // A text box is wider than its text and centres it, so the box edge cannot be the text edge. Aligning a text layer to the left or
    // right therefore pins that edge of its box (the nine-point anchor), which makes the box hug the text.
    if ((edge === 'left' || edge === 'right') && isTextLayer(layer) && layer.kind !== 'cta') {
      current = { ...layer, typography: patchTypography(layer.typography, { anchor: pinAnchor(layer, edge) }) }
    }
    for (let pass = 0; pass < 2; pass += 1) {
      const delta = target(current, visualBox(current, ctx)) - edgeValue(visualBox(current, ctx), edge)
      if (Math.abs(delta) < 0.5) break
      current = { ...current, ...shift(current, horizontal(edge) ? delta : 0, horizontal(edge) ? 0 : delta, ctx) }
    }
    if (current.x !== layer.x || current.y !== layer.y || current.typography !== layer.typography) {
      out.push({ id: layer.id, patch: { x: current.x, y: current.y, ...(current.typography !== layer.typography ? { typography: current.typography } : {}) } })
    }
  }
  return out
}

const itemMovable = (i: ArrangeItem) => !i.locked
const shiftItem = (i: ArrangeItem, dxPx: number, dyPx: number, ctx: ArrangeContext): LayerPatch['patch'] => ({ x: r4(clamp01(i.x + dxPx / ctx.width)), y: r4(clamp01(i.y + dyPx / ctx.height)) })
function alignItems(items: ArrangeItem[], edge: AlignEdge, target: number, ctx: ArrangeContext): LayerPatch[] {
  const out: LayerPatch[] = []
  for (const i of items.filter(itemMovable)) {
    const delta = target - edgeValue(i.box, edge)
    if (Math.abs(delta) < 0.5) continue
    out.push({ id: i.id, patch: shiftItem(i, horizontal(edge) ? delta : 0, horizontal(edge) ? 0 : delta, ctx) })
  }
  return out
}

/** Align each layer to the frame (edges at the safe margin, centers at the middle of the frame). Shapes and Lottie clips follow when given as `items`. */
export function alignToComposition(layers: PreviewLayer[], edge: AlignEdge, ctx: ArrangeContext, items: ArrangeItem[] = []): LayerPatch[] {
  const mx = ctx.width * ARRANGE_SAFE_MARGIN
  const my = ctx.height * ARRANGE_SAFE_MARGIN
  const value =
    edge === 'left' ? mx : edge === 'right' ? ctx.width - mx : edge === 'hcenter' ? ctx.width / 2 : edge === 'top' ? my : edge === 'bottom' ? ctx.height - my : ctx.height / 2
  return [...alignTo(layers, edge, () => value, ctx), ...alignItems(items, edge, value, ctx)]
}

/** Align the layers to each other: to the left-most left edge, the right-most right edge, the group's centre, and so on. */
export function alignToEachOther(layers: PreviewLayer[], edge: AlignEdge, ctx: ArrangeContext, items: ArrangeItem[] = []): LayerPatch[] {
  const group = layers.filter(movable)
  const itemGroup = items.filter(itemMovable)
  if (group.length + itemGroup.length < 2) return []
  const boxes = [...group.map((l) => visualBox(l, ctx)), ...itemGroup.map((i) => i.box)]
  const bounds: VisualBox = { left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) }
  const target = edgeValue(bounds, edge)
  return [...alignTo(group, edge, () => target, ctx), ...alignItems(itemGroup, edge, target, ctx)]
}

/** Equal gaps between three or more layers along an axis; the two outermost stay where they are. */
export function distribute(layers: PreviewLayer[], axis: 'horizontal' | 'vertical', ctx: ArrangeContext, extra: ArrangeItem[] = []): LayerPatch[] {
  const group = layers.filter((l) => l.kind !== 'endCard' && l.kind !== 'design')
  if (group.length + extra.length < 3) return []
  type Entry = { l?: PreviewLayer; it?: ArrangeItem; b: VisualBox }
  const items: Entry[] = [...group.map((l): Entry => ({ l, b: visualBox(l, ctx) })), ...extra.map((it): Entry => ({ it, b: it.box }))].sort((a, b) => (axis === 'horizontal' ? a.b.left - b.b.left : a.b.top - b.b.top))
  const size = (b: VisualBox) => (axis === 'horizontal' ? b.right - b.left : b.bottom - b.top)
  const first = items[0]!.b
  const last = items[items.length - 1]!.b
  const span = axis === 'horizontal' ? last.right - first.left : last.bottom - first.top
  const gap = (span - items.reduce((n, i) => n + size(i.b), 0)) / (items.length - 1)
  const out: LayerPatch[] = []
  let cursor = axis === 'horizontal' ? first.left : first.top
  for (const item of items) {
    const start = axis === 'horizontal' ? item.b.left : item.b.top
    const delta = cursor - start
    cursor += size(item.b) + gap
    if (Math.abs(delta) < 0.5) continue
    const dx = axis === 'horizontal' ? delta : 0
    const dy = axis === 'vertical' ? delta : 0
    if (item.l) { if (movable(item.l)) out.push({ id: item.l.id, patch: shift(item.l, dx, dy, ctx) }) }
    else if (item.it && itemMovable(item.it)) out.push({ id: item.it.id, patch: shiftItem(item.it, dx, dy, ctx) })
  }
  return out
}


/** Gives every selected text layer the reference layer's size (its scale; a manual font size is carried over too). */
export function matchTextSizes(layers: PreviewLayer[], reference: PreviewLayer): LayerPatch[] {
  if (!isTextLayer(reference)) return []
  return layers
    .filter((l) => l.id !== reference.id && isTextLayer(l) && !l.locked)
    .map((l) => ({
      id: l.id,
      patch: { scale: reference.scale, typography: patchTypography(l.typography, { fontSizePx: reference.typography?.fontSizePx ?? null }) },
    }))
}

/** Width of a layer's drawn pixels before rotation (text: the widest line plus its background; pictures: the box). */
function drawnWidth(layer: PreviewLayer, ctx: ArrangeContext): number {
  const m = layerBoxMetrics(layer, ctx.width, ctx.height, isImageLayerKind(layer.kind) || layer.kind === 'design' ? undefined : ctx.textOf(layer), ctx.brandFonts)
  return (m.inkWidthPx ?? m.widthPx) + 2 * (m.bleedXPx ?? 0)
}

/**
 * Makes the selected layers as wide as the reference layer. A picture gets the scale that gives the same width; a text layer is sized (its
 * scale, found by bisection on the measured layout: wrapping changes width in steps) until its widest line is the reference's width.
 * Layers that cannot reach it inside the allowed scale range (the editor's smallest text size, or 20% of the frame height) get the nearest scale. Locked layers and the reference are left alone.
 */
export function matchLayerWidths(layers: PreviewLayer[], reference: PreviewLayer, ctx: ArrangeContext): LayerPatch[] {
  if (reference.kind === 'endCard' || reference.kind === 'design') return []
  const target = drawnWidth(reference, ctx)
  if (!(target > 1)) return []
  const out: LayerPatch[] = []
  for (const l of layers) {
    if (l.id === reference.id || !movable(l)) continue
    if (isImageLayerKind(l.kind)) {
      const scale = r4(Math.min(1, Math.max(0.05, target / ctx.width)))
      if (scale !== l.scale) out.push({ id: l.id, patch: { scale } })
      continue
    }
    if (!isTextLayer(l) || l.kind === 'cta') continue
    const base: PreviewLayer = { ...l, typography: patchTypography(l.typography, { fontSizePx: null }) }
    // The editor never sizes text below MIN_LAYER_SCALE: a layer that is already wider than the reference at that size gets the smallest size.
    let lo = MIN_LAYER_SCALE
    let hi = 0.2
    for (let i = 0; i < 16; i += 1) {
      const mid = (lo + hi) / 2
      if (drawnWidth({ ...base, scale: mid }, ctx) > target) hi = mid
      else lo = mid
    }
    const scale = r4(lo)
    if (scale !== l.scale || l.typography?.fontSizePx !== undefined) out.push({ id: l.id, patch: { scale, typography: base.typography } })
  }
  return out
}

/** Removes the customer's alignment choices (text alignment, vertical anchor, nine-point anchor); the layout's own alignment applies again. Positions stay. */
export function resetAlignment(layers: PreviewLayer[]): LayerPatch[] {
  return layers
    .filter((l) => isTextLayer(l) && !l.locked && (l.textAlign || l.verticalAlign || l.typography?.anchor))
    .map((l) => ({ id: l.id, patch: { textAlign: undefined, verticalAlign: undefined, typography: patchTypography(l.typography, { anchor: null }) } }))
}

/** Largest font size (as a layer scale) at which the layer's text keeps its line count (or its line limit) inside the frame. Null when it cannot be measured. */
export function fitScaleFor(layer: PreviewLayer, ctx: ArrangeContext): number | null {
  if (!isTextLayer(layer)) return null
  const text = ctx.textOf(layer) ?? ''
  if (!text.trim()) return null
  const cap = 0.2
  const current = layerTextLayout(layer, ctx.width, ctx.height, text, ctx.brandFonts)
  if (current.source !== 'measured') return null
  const lines = layer.maxLines ?? current.lineCount
  const probe: PreviewLayer = { ...layer, scale: cap, maxLines: lines, typography: patchTypography(layer.typography, { fontSizePx: null, fitText: null }) }
  const fitted = layerTextLayout(probe, ctx.width, ctx.height, text, ctx.brandFonts, { minFontSizePx: ctx.height * 0.02 })
  return Math.min(cap, Math.max(0.02, r4(fitted.fontSizePx / ctx.height)))
}

export function fitSelectedText(layers: PreviewLayer[], ctx: ArrangeContext): LayerPatch[] {
  const out: LayerPatch[] = []
  for (const l of layers) {
    if (l.locked) continue
    const scale = fitScaleFor(l, ctx)
    if (scale === null) continue
    out.push({ id: l.id, patch: { scale, typography: patchTypography(l.typography, { fontSizePx: null, fitText: null }) } })
  }
  return out
}
