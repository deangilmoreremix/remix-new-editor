/**
 * Export-only (slice final25): draws the masonry cards (scaling, faded, rounded, clipped) on ONE canvas instead of as transformed DOM boxes.
 *
 * Why: the web renderer paints `border-radius` / `overflow: hidden` with `ctx.clip()` (not anti-aliased in an OffscreenCanvas) and does not
 * pixel-snap a transformed box in its local space the way Chromium does (see `roundedCardCanvas.ts`). Here the card's DOM is kept as a hidden
 * (opacity 0), untransformed measuring copy, so the design's own CSS and layout still apply; this component paints its background, pictures and
 * text into a per-card layer under the snapped scale, masks the layer with an anti-aliased `fill()` of the rounded rectangle and composites it 1:1
 * at whole pixels with the card's opacity.
 *
 * Supported content: background colours, `linear-gradient`s and `url()` pictures (size / position / repeat) with a radius, `<img>` with
 * `object-fit` cover / contain / fill / none / scale-down, text with a first text-shadow, and (slice final33) uniform solid borders, outer
 * box-shadows (canvas `shadowBlur`, the same Gaussian sigma = blur / 2 as CSS) and CSS filters (canvas `ctx.filter`, the element painted as a group).
 * Anything else (transform, clip-path, inset shadow, an unequal-sided dashed or a two-coloured border, ...) reports `onUnsupported`, and the caller keeps the DOM path.
 */
import React from 'react'
import { useDelayRender } from 'remotion'
import { gradientLine, parseFirstTextShadow, parseLinearGradient, splitLineRuns, splitTopLevel } from './shatterCanvas'
import { snapDeltaY } from './localSnap'
import { getExportRenderScale } from './exportRenderScale'
import { cardProbe, pictureDataUrl, type ProbeCard, type ProbeChild, type ProbeResult } from './cardEdgeProbe'
import { withRawCanvasText } from './textShadowAlpha'
import { blinkGradientLine, backgroundLayers, final35Feature, backgroundTile, blinkSingleTile, plainGradientLayer, positionFractions, canvasBlendOperation, canvasFilter, canvasShadowBlur, insetShadowHole, parseBackgroundUrl, parseBorder, parseBoxShadows, shadowShape, tileStarts, unpaintableRich, isPlainTile, type BgLayerSpec, type BoxShadowSpec } from './richCardCanvas'
import { strokeDashedBorder } from './dashedBorderCanvas'
import { parseClipPath, shapePath2D, type ClipShape } from './clipPathCanvas'
import { q64, cardPlacement, clampRadius, snapBox, snapChildInCard, layerBounds, objectFitRect, paintableStyle, parseObjectPosition, parseRadius, unpaintableProp, type LayoutBox } from './roundedCardCanvas'

export interface MasonryCardState {
  el: HTMLElement | null
  /** CSS `scale()` of the card */
  scale: number
  /** CSS `opacity` of the card */
  opacity: number
  /** card `border-radius`, css px */
  radius: number
}

export interface MasonryCardsCanvasProps {
  /** The gallery's root element (the canvas is positioned in it at 0, 0). */
  rootRef: React.RefObject<HTMLElement | null>
  cardsRef: React.MutableRefObject<MasonryCardState[]>
  onUnsupported: () => void
}

let enabled = true

/** Harness/test hook: switch the canvas cards off to compare with the DOM path in the same build. */
export function setMasonryCardsCanvasEnabled(value: boolean): void {
  enabled = value
}

export function masonryCardsCanvasEnabled(): boolean {
  return enabled
}

let richEnabled = true

/** Harness/test hook (slice final33): false = the earlier rule (a border, box-shadow, filter or url() background sends the card to the DOM path). */
export function setMasonryRichCardsEnabled(value: boolean): void {
  richEnabled = value
}

let textCardMode = 2
export function setMasonryTextCardMode(value: number): void {
  textCardMode = value
}

let cardRelativeSnap = true

/** Harness/test hook (slice final37): false = every box is snapped in the stage's space (the rule before), for before / after in one build. */
export function setMasonryCardRelativeSnap(value: boolean): void {
  cardRelativeSnap = value
}

let bgTileMode: 'old' | 'blink' = 'blink'

/** Harness/test hook (slice final39): the url() single-tile rule ('old' = the earlier snapped-area rule). */
export function setMasonryBgTileMode(value: 'old' | 'blink'): void {
  bgTileMode = value
}

let final35 = true

/** Harness/test hook (slice final35): false = the final33 rule (inset shadow, clip-path, several backgrounds, blend modes, card blur / drop-shadow fall back). */
export function setMasonryFinal35Enabled(value: boolean): void {
  final35 = value
}

/**
 * Local text-top rounding (slice final33). A browser rounds the top of a text block to a whole pixel of the local space of the nearest transformed
 * ancestor (docs/remotion-upgrade/slice-final28.md). `stage`: in a scaled stage (k != 1) the stage's space; `card`: the scaled card's own space while
 * its scale is not 1, else the stage's; `off`: no rounding.
 */
export type MasonryTextSnapMode = 'off' | 'stage' | 'card'
let textSnapMode: MasonryTextSnapMode = 'stage'

export function setMasonryTextSnapMode(value: MasonryTextSnapMode): void {
  textSnapMode = value
}

/**
 * Where the boxes of a card's children are snapped (slice final38 harness switch, kept for the old harness scripts): `card` = in the card's own space (slice
 * final37's `snapChildInCard`, the default), `stage` = in the stage's space (the rule before).
 */
export type LocalBoxMode = 'card' | 'stage'

export function setMasonryLocalBoxMode(value: LocalBoxMode): void {
  cardRelativeSnap = value === 'card'
}

/** The card's own background is drawn this much beyond its box so that the anti-aliased mask, not the hard fill edge, decides the edge pixels. */
const BLEED = 3
const LAYER_MARGIN = 3

type Ctx = CanvasRenderingContext2D

interface PaintEnv {
  ctx: Ctx
  /** the gallery root's client origin: boxes are measured in its (whole-pixel) space */
  origin: { left: number; top: number }
  scale: number
  /** device px per css px of the gallery's (scaled) stage; 1 in a plain layout */
  k: number
  /** why the card cannot be drawn on the canvas (null = it can) */
  unsupported: string | null
  pending: HTMLImageElement[]
  /** the card's measuring copy: top in client px, and its CSS scale (for the local text-top rounding) */
  cardTop: number
  cardScale: number
  /** the card's layout origin in the stage's local space (slice final37): inside a card with a non-identity transform a child box is snapped relative to it */
  cardLocal: { left: number; top: number }
  /** slice urlbg: the card picture's own edge coverage factor (device px of the layer), null = none */
  edgeFactor?: HTMLCanvasElement | null
  /** slice urlbg: the card's picture layer exactly as Chromium paints it (drawn under the card's content after the mask), null = none */
  cardPicture?: HTMLCanvasElement | null
  /**
   * Slice masonry2: decorated child boxes (background, `url()` tile, border, radius) that Chromium itself painted in a probe of the card, grouped in paint
   * order. The first box of a group carries the group's layer (device px of the card layer, drawn where the box would be); the others carry null. The box's
   * own background / border are then not painted by the canvas path.
   */
  childProbes?: Map<Element, HTMLCanvasElement | null>
}

function fillFor(ctx: Ctx, css: string, w: number, h: number, blinkLine = false): string | CanvasGradient | null {
  // the gradient line's length is needed for stop positions in px
  const probe = /^\s*linear-gradient\(\s*(-?\d*\.?\d+)deg/i.exec(css)
  const angle = probe ? Number(probe[1]) : 180
  const lineLen = Math.hypot(gradientLine(angle, w, h).x1 - gradientLine(angle, w, h).x0, gradientLine(angle, w, h).y1 - gradientLine(angle, w, h).y0)
  const g = parseLinearGradient(css, lineLen)
  if (!g) return null
  const line = blinkLine ? blinkGradientLine(g.angleDeg, w, h) : gradientLine(g.angleDeg, w, h)
  const grad = ctx.createLinearGradient(line.x0, line.y0, line.x1, line.y1)
  // a colour the canvas cannot parse throws: report it as 'not painted' (the card keeps the DOM path) instead of failing the render
  try { for (const stop of g.stops) grad.addColorStop(stop.position, stop.color) } catch { return null }
  return grad
}

function roundedPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  if (r > 0) ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

/**
 * Whether the card's CSS `scale()` makes a snapping space (a non-identity transform). A scale of 1 + 1e-9 (a settled spring) is written as `scale(1.000000001)`
 * and read by the browser as a single precision number, i.e. exactly 1: measured on the default masonry layout, treating it as a transform made frames 96 / 108
 * 0.06 worse.
 */
export function cardIsTransformed(scale: number): boolean {
  return Math.fround(scale) !== 1
}

/** The box a browser paints for the element: its layout box snapped to whole pixels in the transformed ancestor's local space. */
function floatBox(env: PaintEnv, el: Element): LayoutBox {
  const r = el.getBoundingClientRect()
  return { left: (r.left - env.origin.left) / env.k, top: (r.top - env.origin.top) / env.k, width: r.width / env.k, height: r.height / env.k }
}

/** Rounds a coordinate (axis 0 = x, 1 = y) in the space the browser snaps a child box in (the card's, inside a card with a transform; else the stage's). */
function snapCoord(env: PaintEnv, isCard: boolean, axis: 0 | 1, v: number): number {
  if (!isCard && cardRelativeSnap && cardIsTransformed(env.cardScale)) {
    const o = axis === 0 ? env.cardLocal.left : env.cardLocal.top
    return Math.round(o) + Math.round(v - o)
  }
  return Math.round(v)
}

let imgCoverMode: 'crop' | 'blink' = 'blink'
/** Harness hook (slice final50): how an `object-fit: cover` picture is drawn (`crop` = the source window into the float box, `blink` = the snapped whole picture clipped by the box). */
export function setMasonryImgCoverMode(mode: 'crop' | 'blink'): void { imgCoverMode = mode }
let imgStageSnap = false
export type MasonryImgSnapMode = 'stage' | 'card' | 'cardx' | 'cardy'
let imgSnapMode: MasonryImgSnapMode = 'card'

/** Harness/test hook (slice final38): false = an <img> is snapped in the card's space like any box. */
export function setMasonryImgStageSnap(value: boolean): void {
  imgStageSnap = value
  imgSnapMode = value ? 'stage' : 'card'
}

/** Harness hook (slice final50): which axes of an <img> are snapped in the card's space (`cardx` = x only, `cardy` = y only). */
export function setMasonryImgSnapMode(mode: MasonryImgSnapMode): void {
  imgSnapMode = mode
  imgStageSnap = mode === 'stage'
}

function imgCardSnap(el: Element): boolean {
  return !(imgStageSnap && el instanceof HTMLImageElement)
}

function relBox(env: PaintEnv, el: Element, isCard = false): LayoutBox {
  const abs = floatBox(env, el)
  // Slice final37 (measured with a nested DOM test, 0 mismatching pixels vs 800 to 1100): inside a card with a non-identity transform a browser snaps a
  // child box in the CARD's space: the card's origin is rounded in the stage, then the child's offset from it (and its size) are rounded again. A card with
  // an identity transform is not a snapping space, so the child is snapped in the stage like everything else.
  // a picture (<img>) keeps the stage-space rule (slice final38: with the card rule its picture got 1 px resampling lines on some cards, boxes improved)
  if (!isCard && cardRelativeSnap && el instanceof HTMLImageElement && (imgSnapMode === 'cardx' || imgSnapMode === 'cardy') && cardIsTransformed(env.cardScale)) {
    const c = snapChildInCard(abs, env.cardLocal)
    const st = snapBox(abs)
    return imgSnapMode === 'cardx' ? { left: c.left, width: c.width, top: st.top, height: st.height } : { left: st.left, width: st.width, top: c.top, height: c.height }
  }
  if (!isCard && cardRelativeSnap && imgCardSnap(el) && cardIsTransformed(env.cardScale)) return snapChildInCard(abs, env.cardLocal)
  return snapBox(abs)
}

/** How far the text block's top moves to sit where the browser paints it: `round(top) - top` in the snapping space (see `MasonryTextSnapMode`). */
function textTopDelta(env: PaintEnv, rectTop: number | undefined): number {
  if (textSnapMode === 'off' || rectTop === undefined) return 0
  if (textSnapMode === 'card' && env.cardScale !== 1) return snapDeltaY((rectTop - env.cardTop) / env.k)
  if (env.k !== 1) return snapDeltaY((rectTop - env.origin.top) / env.k)
  return 0
}

function paintText(env: PaintEnv, node: Text, cs: CSSStyleDeclaration): void {
  const text = node.textContent ?? ''
  if (!text.trim()) return
  const { ctx } = env
  const font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize)}px ${cs.fontFamily}`
  const probe = document.createElement('canvas').getContext('2d')
  if (!probe) return
  probe.font = font
  const m = probe.measureText('Hg')
  const fontHeight = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent
  const range = document.createRange()
  const rects: DOMRect[] = []
  for (let i = 0; i < text.length; i++) {
    range.setStart(node, i)
    range.setEnd(node, i + 1)
    rects.push(range.getBoundingClientRect())
  }
  const shadow = parseFirstTextShadow(cs.textShadow)
  ctx.save()
  ctx.font = font
  ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing
  if (cs.fontKerning) ctx.fontKerning = cs.fontKerning as CanvasFontKerning
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color
  if (shadow) {
    // canvas shadow offsets and blur are device pixels (not transformed): scale them with the card
    ctx.shadowColor = shadow.color
    ctx.shadowBlur = shadow.blur * env.scale
    ctx.shadowOffsetX = shadow.offsetX * env.scale
    ctx.shadowOffsetY = shadow.offsetY * env.scale
  }
  const snapY = textTopDelta(env, rects[0]?.top)
  for (const run of splitLineRuns(text, rects.map((r) => r.top))) {
    const first = rects[run.start]
    const halfLeading = (first.height / env.k - fontHeight) / 2
    let x = (first.left - env.origin.left) / env.k
    let top = (first.top - env.origin.top) / env.k + snapY
    if (textCardMode > 0 && cardIsTransformed(env.cardScale)) {
      // inside a transformed card the text sits at (card origin rounded in the stage) + (its offset from the card's layout origin, rounded or not)
      const rx = x - env.cardLocal.left
      const ry = (first.top - env.origin.top) / env.k - env.cardLocal.top
      const sx = Math.round(env.cardLocal.left)
      const sy = Math.round(env.cardLocal.top)
      x = sx + (textCardMode >= 3 ? Math.round(rx) : rx)
      top = sy + (textCardMode >= 2 ? Math.round(ry) : ry)
    }
    const baseline = top + m.fontBoundingBoxAscent + halfLeading
    withRawCanvasText(() => ctx.fillText(text.slice(run.start, run.end), x, baseline))
  }
  ctx.restore()
}

const bgImages = new Map<string, HTMLImageElement>()

/** The picture of a `url()` background (cached by url; a not yet decoded one is reported through `pending`). */
function backgroundImage(env: PaintEnv, url: string): HTMLImageElement | null {
  let img = bgImages.get(url)
  if (!img) {
    img = new Image()
    if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous'
    img.src = url
    bgImages.set(url, img)
  }
  if (!img.complete || img.naturalWidth === 0) { env.pending.push(img); return null }
  return img
}

/**
 * An outer `box-shadow`: the shape is cast with the canvas shadow (offset, blur = the CSS blur in device px: both are a Gaussian of sigma blur / 2) from a copy of
 * the shape drawn far outside the bitmap, and the box's own interior is cut out of the result (CSS does not paint a shadow under its box).
 */
function paintOuterShadow(ctx: Ctx, box: LayoutBox, radius: number, sh: BoxShadowSpec, deviceScale: number, hardCut = true): void {
  const shape = shadowShape(box, radius, sh.spread)
  if (!(shape.width > 0) || !(shape.height > 0)) return
  const FAR = 40000
  ctx.save()
  if (hardCut) {
    ctx.beginPath()
    ctx.rect(-1e5, -1e5, 2e5, 2e5)
    if (radius > 0) ctx.roundRect(box.left, box.top, box.width, box.height, radius)
    else ctx.rect(box.left, box.top, box.width, box.height)
    ctx.clip('evenodd')
  }
  ctx.shadowColor = sh.color
  ctx.shadowBlur = canvasShadowBlur(sh.blur, deviceScale)
  ctx.shadowOffsetX = (sh.x + FAR) * deviceScale
  ctx.shadowOffsetY = sh.y * deviceScale
  ctx.fillStyle = '#000'
  roundedPath(ctx, shape.left - FAR, shape.top, shape.width, shape.height, shape.radius)
  ctx.fill()
  ctx.restore()
}

/**
 * An inset `box-shadow`: inside the padding box (clip), the shadow of everything OUTSIDE the "hole" (the padding box shrunk by the spread, moved by the
 * offset) is cast inward; the shape is drawn far outside the bitmap and brought back with the canvas shadow offset, as for the outer shadow.
 */
function paintInsetShadow(ctx: Ctx, box: LayoutBox, radius: number, bw: { top: number; right: number; bottom: number; left: number }, sh: BoxShadowSpec, deviceScale: number): void {
  const pad = { left: box.left + bw.left, top: box.top + bw.top, width: box.width - bw.left - bw.right, height: box.height - bw.top - bw.bottom }
  if (!(pad.width > 0) || !(pad.height > 0)) return
  const corners = (shrink: number) => {
    const c = (rx: number, ry: number) => ({ x: Math.max(0, radius - rx - shrink), y: Math.max(0, radius - ry - shrink) })
    return [c(bw.left, bw.top), c(bw.right, bw.top), c(bw.right, bw.bottom), c(bw.left, bw.bottom)]
  }
  const hole = insetShadowHole(pad, 0, sh.spread)
  const FAR = 40000
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(pad.left, pad.top, pad.width, pad.height, corners(0))
  ctx.clip()
  ctx.shadowColor = sh.color
  ctx.shadowBlur = canvasShadowBlur(sh.blur, deviceScale)
  ctx.shadowOffsetX = (sh.x + FAR) * deviceScale
  ctx.shadowOffsetY = sh.y * deviceScale
  ctx.fillStyle = '#000'
  ctx.beginPath()
  ctx.rect(pad.left - 4000 - FAR, pad.top - 4000, pad.width + 8000, pad.height + 8000)
  if (hole.width > 0 && hole.height > 0) ctx.roundRect(hole.left - FAR, hole.top, hole.width, hole.height, corners(sh.spread))
  ctx.fill('evenodd')
  ctx.restore()
}

/** Border as the ring between the border box and the padding box (even-odd fill); the inner corners follow the CSS rule radius - width. */
function paintBorder(ctx: Ctx, box: LayoutBox, radius: number, w: { top: number; right: number; bottom: number; left: number }, color: string): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  roundedRectPath(ctx, box.left, box.top, box.width, box.height, radius)
  const iw = box.width - w.left - w.right
  const ih = box.height - w.top - w.bottom
  if (iw > 0 && ih > 0) {
    const corner = (rx: number, ry: number) => ({ x: Math.max(0, radius - rx), y: Math.max(0, radius - ry) })
    ctx.roundRect(box.left + w.left, box.top + w.top, iw, ih, [corner(w.left, w.top), corner(w.right, w.top), corner(w.right, w.bottom), corner(w.left, w.bottom)])
  }
  ctx.fill('evenodd')
  ctx.restore()
}

function roundedRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  if (r > 0) ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

function paintElement(env: PaintEnv, el: HTMLElement, isCard: boolean): void {
  if (env.unsupported) return
  const cs = getComputedStyle(el)
  // the export's own 1 px blend markers (ExportGroupMarker / ExportOpacityGroups) draw nothing visible
  if (el.hasAttribute('data-export-group-marker') || el.hasAttribute('data-export-opacity-marker')) return
  // `visibility` is not checked: the web renderer hides the whole container while it measures, and the copy is inherited as hidden
  if (cs.display === 'none') return
  // the card itself is drawn hidden and untransformed on purpose
  const box0 = relBox(env, el, isCard)
  const reason = richEnabled
    ? unpaintableRich({ ...cssSubset(cs), transform: isCard ? 'none' : cs.transform }, isCard, env.scale)
    : (paintableStyle({ filter: cs.filter, transform: isCard ? 'none' : cs.transform, boxShadow: cs.boxShadow, clipPath: cs.clipPath, backgroundImage: cs.backgroundImage, borderTopWidth: cs.borderTopWidth, mixBlendMode: cs.mixBlendMode, textDecorationLine: cs.textDecorationLine })
        ? null
        : `style ${unpaintableProp({ filter: cs.filter, transform: isCard ? 'none' : cs.transform, boxShadow: cs.boxShadow, clipPath: cs.clipPath, backgroundImage: cs.backgroundImage, borderTopWidth: cs.borderTopWidth, mixBlendMode: cs.mixBlendMode, textDecorationLine: cs.textDecorationLine })}`)
  const old = richEnabled && !final35 ? final35Feature(cs, isCard) : null
  if (reason || old) { env.unsupported = reason ?? old; return }
  const opacity = isCard ? 1 : parseFloat(cs.opacity)
  // The card's own filter, clip-path and blend are applied by the caller when it composites the card layer (a blur or drop-shadow reaches beyond the card mask)
  const filter = richEnabled && !isCard ? canvasFilter(cs.filter, env.scale) : 'none'
  // a child's clip-path (slice final38: basic shapes and path(), `clipPathCanvas.ts`)
  const clip = richEnabled && !isCard && cs.clipPath && cs.clipPath !== 'none' ? parseClipPath(cs.clipPath, box0) : null
  if (richEnabled && !isCard && cs.clipPath && cs.clipPath !== 'none' && !clip) { env.unsupported = 'clip-path'; return }
  const blend = richEnabled && !isCard ? canvasBlendOperation(cs.mixBlendMode) : null
  if ((filter && filter !== 'none') || clip || blend) {
    // CSS applies filter, then clip-path, then opacity, then the blend mode, to the element as a group (itself and its children): paint it on its own bitmap
    // under the same transform, then run those steps on that bitmap.
    const { ctx } = env
    const tmp = document.createElement('canvas')
    tmp.width = ctx.canvas.width
    tmp.height = ctx.canvas.height
    const tctx = tmp.getContext('2d')
    if (!tctx) { env.unsupported = 'group: no canvas'; return }
    tctx.setTransform(ctx.getTransform())
    const sub: PaintEnv = { ...env, ctx: tctx }
    paintBody(sub, el, cs, isCard, 1)
    if (sub.unsupported) { env.unsupported = sub.unsupported; return }
    let src = tmp
    if (filter && filter !== 'none') {
      const f = document.createElement('canvas')
      f.width = tmp.width
      f.height = tmp.height
      const fctx = f.getContext('2d')
      if (!fctx) { env.unsupported = 'filter: no canvas'; return }
      fctx.filter = filter
      fctx.drawImage(tmp, 0, 0)
      src = f
    }
    if (clip) {
      const sctx = src.getContext('2d')
      if (sctx) { sctx.save(); sctx.setTransform(ctx.getTransform()); maskWithClip(sctx, clip, box0); sctx.restore() }
    }
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha *= opacity
    if (blend) ctx.globalCompositeOperation = blend as GlobalCompositeOperation
    ctx.drawImage(src, 0, 0)
    ctx.restore()
    return
  }
  paintBody(env, el, cs, isCard, opacity)
}

/** Keeps only what lies inside a `clip-path` shape (anti-aliased: a path fill, not `ctx.clip()`), the shape resolved on the element's border box. */
function maskWithClip(ctx: Ctx, clip: ClipShape, box: LayoutBox): void {
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = '#000'
  ctx.fill(shapePath2D(clip, box), clip.evenodd ? 'evenodd' : 'nonzero')
}

function cssSubset(cs: CSSStyleDeclaration) {
  return {
    filter: cs.filter, transform: cs.transform, boxShadow: cs.boxShadow, clipPath: cs.clipPath, backgroundImage: cs.backgroundImage, mixBlendMode: cs.mixBlendMode, textDecorationLine: cs.textDecorationLine,
    backgroundClip: cs.backgroundClip, backgroundOrigin: cs.backgroundOrigin, backgroundRepeat: cs.backgroundRepeat, backgroundSize: cs.backgroundSize, backgroundPosition: cs.backgroundPosition,
    borderTopWidth: cs.borderTopWidth, borderRightWidth: cs.borderRightWidth, borderBottomWidth: cs.borderBottomWidth, borderLeftWidth: cs.borderLeftWidth,
    borderTopStyle: cs.borderTopStyle, borderRightStyle: cs.borderRightStyle, borderBottomStyle: cs.borderBottomStyle, borderLeftStyle: cs.borderLeftStyle,
    borderTopColor: cs.borderTopColor, borderRightColor: cs.borderRightColor, borderBottomColor: cs.borderBottomColor, borderLeftColor: cs.borderLeftColor,
    borderImageSource: cs.borderImageSource,
  }
}

/** Paints the element and its children (no filter: the caller handled it); `opacity` is applied as the alpha of each draw like before. */
function paintBody(env: PaintEnv, el: HTMLElement, cs: CSSStyleDeclaration, isCard: boolean, opacity: number): void {
  const { ctx } = env
  const box = relBox(env, el, isCard)
  ctx.save()
  if (opacity < 1) ctx.globalAlpha *= opacity
  const bleed = isCard ? BLEED : 0
  const x = box.left - bleed
  const y = box.top - bleed
  const w = box.width + bleed * 2
  const h = box.height + bleed * 2
  const radius = isCard ? 0 : clampRadius(parseRadius(cs.borderRadius), box.width, box.height)
  // the radius the border, shadow and picture follow (the card's own is the design's, which is also its mask)
  const shapeRadius = clampRadius(parseRadius(cs.borderRadius), box.width, box.height)
  const border = richEnabled ? parseBorder(cs) : null
  const bw = border && border !== 'unsupported' ? border.widths : { top: 0, right: 0, bottom: 0, left: 0 }
  // the card's own shadow is cast outside the card, where its mask would cut it: the caller paints it
  if (richEnabled && !isCard) {
    const shadows = parseBoxShadows(cs.boxShadow) ?? []
    for (let i = shadows.length - 1; i >= 0; i--) if (!shadows[i].inset) paintOuterShadow(ctx, box, shapeRadius, shadows[i], env.scale)
  }
  const probed = env.childProbes?.has(el) ?? false
  if (probed) {
    // slice masonry2: Chromium's own paint of this box (and the boxes that follow it in the same group), already clipped and anti-aliased
    const layer = env.childProbes?.get(el)
    if (layer) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = 1
      ctx.drawImage(layer, 0, 0)
      ctx.restore()
    }
  }
  const bgColor = cs.backgroundColor
  if (!probed && bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent') {
    ctx.fillStyle = bgColor
    roundedPath(ctx, x, y, w, h, radius)
    ctx.fill()
  }
  if (!probed && cs.backgroundImage && cs.backgroundImage !== 'none') {
    // layers are listed topmost first: paint the last one first
    const layers: BgLayerSpec[] = richEnabled ? backgroundLayers(cs) : [{ image: cs.backgroundImage, size: cs.backgroundSize, position: cs.backgroundPosition, repeat: cs.backgroundRepeat }]
    for (let li = layers.length - 1; li >= 0; li--) {
      const layer = layers[li]
      const url = richEnabled ? parseBackgroundUrl(layer.image) : null
      if (url && isCard && env.cardPicture) { /* slice urlbg: the card's picture comes from the Chromium probe, laid under the content after the mask */ }
      else if (url) paintUrlBackground(env, cs, layer, url, box, bw, bleed, radius, bgTileMode === 'old' || isCard ? null : { fl: floatBox(env, el), snap: (axis, v) => snapCoord(env, isCard, axis, v) }, isCard ? env.edgeFactor ?? null : null, isCard && env.edgeFactor ? floatBox(env, el) : null)
      else if (richEnabled && !plainGradientLayer(layer)) paintGradientTiles(env, cs, layer, box, bw, bleed, radius)
      else if (richEnabled && tileTextureMode === 'blink' && (bw.top > 0 || bw.right > 0 || bw.bottom > 0 || bw.left > 0) && layer.repeat.trim() === 'repeat' && box.width > bw.left + bw.right && box.height > bw.top + bw.bottom
        && drawTiledTexture(env, layer, { w: box.width - bw.left - bw.right, h: box.height - bw.top - bw.bottom }, 0, 0, box.left + bw.left, box.top + bw.top, box.width, box.height, bleed, { x, y, w, h, radius }, false)) {
        // slice final43: a gradient is laid out on the padding box and REPEATS under the border (the default `background-repeat`): where the border's edge
        // pixel is only partly covered, the opposite end of the gradient shows through, which the preview paints and a single clamped fill did not
      } else {
        ctx.save()
        // a gradient is laid out on the padding box (the border box when there is no border)
        ctx.translate(box.left + bw.left, box.top + bw.top)
        const f = fillFor(ctx, layer.image, box.width - bw.left - bw.right, box.height - bw.top - bw.bottom)
        if (!f) env.unsupported = `background-image ${layer.image.slice(0, 40)}`
        else {
          ctx.fillStyle = f
          // the fill extends over the bleed and under the border
          roundedPath(ctx, -bleed - bw.left, -bleed - bw.top, w, h, radius)
          ctx.fill()
        }
        ctx.restore()
      }
    }
  }
  // inset box-shadows sit above the background and below the border; the first listed is on top
  if (richEnabled) {
    const shadows = parseBoxShadows(cs.boxShadow) ?? []
    for (let i = shadows.length - 1; i >= 0; i--) if (shadows[i].inset) paintInsetShadow(ctx, box, shapeRadius, bw, shadows[i], env.scale)
  }
  if (!probed && border && border !== 'unsupported') {
    // a uniform dashed / dotted border follows Blink's own dash rule (slice final38, `dashedBorderCanvas.ts`)
    if (border.dash) strokeDashedBorder(ctx, box, shapeRadius, border.widths.top, border.dash, border.color)
    else paintBorder(ctx, box, shapeRadius, border.widths, border.color)
  }
  if (el instanceof HTMLImageElement) {
    if (!el.complete || el.naturalWidth === 0) env.pending.push(el)
    else {
      const pos = parseObjectPosition(cs.objectPosition)
      const fit = pos ? objectFitRect(cs.objectFit || 'fill', el.naturalWidth, el.naturalHeight, box.width, box.height, pos) : null
      if (!fit) env.unsupported = `object-fit ${cs.objectFit} / position ${cs.objectPosition}`
      else {
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.save()
        // `none` can draw beyond the image's own box: the picture is clipped to it (a whole-pixel rectangle, so the clip's missing anti-aliasing does not show)
        if (cs.objectFit === 'none' || cs.objectFit === 'scale-down') { ctx.beginPath(); ctx.rect(box.left, box.top, box.width, box.height); ctx.clip() }
        const blinkCover = imgCoverMode === 'blink' && cs.objectFit === 'cover' && pos && pos.x.unit === '%' && pos.y.unit === '%' && !isCard
        if (blinkCover) {
          // Blink (ImagePainter): the replaced content rect of `cover` is the WHOLE scaled picture laid out in LayoutUnits, snapped to whole pixels like a box and
          // drawn with the full source, and the box clips it (slice final50)
          const abs = floatBox(env, el)
          const k = Math.max(abs.width / el.naturalWidth, abs.height / el.naturalHeight)
          const dw = el.naturalWidth * k
          const dh = el.naturalHeight * k
          const want: LayoutBox = { left: abs.left + (abs.width - dw) * (pos.x.value / 100), top: abs.top + (abs.height - dh) * (pos.y.value / 100), width: dw, height: dh }
          const d = cardRelativeSnap && cardIsTransformed(env.cardScale) && !imgStageSnap ? snapChildInCard(want, env.cardLocal) : snapBox(want)
          ctx.beginPath(); ctx.rect(box.left, box.top, box.width, box.height); ctx.clip()
          ctx.drawImage(el, 0, 0, el.naturalWidth, el.naturalHeight, d.left, d.top, d.width, d.height)
        } else ctx.drawImage(el, fit.sx, fit.sy, fit.sw, fit.sh, box.left + fit.dx, box.top + fit.dy, fit.dw, fit.dh)
        ctx.restore()
      }
    }
  }
  // Slice final43: `overflow: hidden` clips the children to the PADDING box (the border box minus the border, rounded corners radius - width) with an
  // anti-aliased edge; the card's outer mask alone let a picture cover the border's inner anti-aliased line, and the preview shows the card background through it.
  const clipsToPadding = richEnabled && isCard && cardPaddingClip && cs.overflowX !== 'visible' && (bw.top > 0 || bw.right > 0 || bw.bottom > 0 || bw.left > 0) && box.width > bw.left + bw.right && box.height > bw.top + bw.bottom && typeof document !== 'undefined'
  let childEnv = env
  let tmp: HTMLCanvasElement | null = null
  if (clipsToPadding) {
    tmp = document.createElement('canvas')
    tmp.width = ctx.canvas.width
    tmp.height = ctx.canvas.height
    const tctx = tmp.getContext('2d')
    if (tctx) { tctx.setTransform(ctx.getTransform()); childEnv = { ...env, ctx: tctx } } else tmp = null
  }
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) paintText(childEnv, node as Text, cs)
    else if (node instanceof HTMLElement) paintElement(childEnv, node, false)
  }
  if (childEnv !== env && env.unsupported == null && childEnv.unsupported != null) env.unsupported = childEnv.unsupported
  if (tmp && childEnv !== env) {
    const tctx = childEnv.ctx
    const r = shapeRadius
    const corner = (rx: number, ry: number) => ({ x: Math.max(0, r - rx), y: Math.max(0, r - ry) })
    tctx.globalCompositeOperation = 'destination-in'
    tctx.fillStyle = '#000'
    tctx.beginPath()
    tctx.roundRect(box.left + bw.left, box.top + bw.top, box.width - bw.left - bw.right, box.height - bw.top - bw.bottom, [corner(bw.left, bw.top), corner(bw.right, bw.top), corner(bw.right, bw.bottom), corner(bw.left, bw.bottom)])
    tctx.fill()
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(tmp, 0, 0)
    ctx.restore()
  }
  ctx.restore()
}

/** Harness/test hook (slice final43): false = the card's children are not clipped to its padding box. */
let cardPaddingClip = true
export function setMasonryCardPaddingClip(on: boolean): void { cardPaddingClip = on }

/** Harness/test hook (slice final43): 'old' = the final38 per-tile fills. */
let tileTextureMode: 'blink' | 'old' = 'blink'
export function setMasonryTileTextureMode(m: 'blink' | 'old'): void { tileTextureMode = m }

/** A repeating gradient tile as one bilinear-sampled texture of its device size rounded up (see paintGradientTiles). false when it cannot be built. */
function drawTiledTexture(env: PaintEnv, layer: BgLayerSpec, tile: { w: number; h: number }, tx0: number, ty0: number, ox: number, oy: number, aw: number, ah: number, bleed: number, area: { x: number; y: number; w: number; h: number; radius: number } | null = null, round = true): boolean {
  const { ctx } = env
  const tw = Math.max(1, round ? Math.round(tile.w) : tile.w)
  const th = Math.max(1, round ? Math.round(tile.h) : tile.h)
  const S = env.scale
  const Dw = Math.max(1, Math.ceil(tw * S - 1e-6))
  const Dh = Math.max(1, Math.ceil(th * S - 1e-6))
  if (Dw > 4096 || Dh > 4096 || typeof document === 'undefined') return false
  const t = document.createElement('canvas')
  t.width = Dw
  t.height = Dh
  const tc = t.getContext('2d')
  if (!tc) return false
  tc.scale(Dw / tw, Dh / th)
  const f = fillFor(tc, layer.image, tw, th, true)
  if (!f) return false
  tc.fillStyle = f
  tc.fillRect(0, 0, tw, th)
  const pat = ctx.createPattern(t, 'repeat')
  if (!pat) return false
  pat.setTransform(new DOMMatrix().translate(ox + (round ? Math.round(tx0) : tx0), oy + (round ? Math.round(ty0) : ty0)).scale(tw / Dw, th / Dh))
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'low'
  ctx.fillStyle = pat
  if (area) { roundedPath(ctx, area.x, area.y, area.w, area.h, area.radius); ctx.fill() } else ctx.fillRect(ox - bleed, oy - bleed, aw + 2 * bleed, ah + 2 * bleed)
  ctx.restore()
  return true
}

/** A tiled `linear-gradient` layer (slice final38): each tile is a gradient fill of its own rectangle, on whole local pixels. */
function paintGradientTiles(env: PaintEnv, cs: CSSStyleDeclaration, layer: BgLayerSpec, box: LayoutBox, bw: { top: number; right: number; bottom: number; left: number }, bleed: number, radius: number): void {
  const { ctx } = env
  const inset = cs.backgroundOrigin.split(',')[0].trim() === 'border-box' ? { top: 0, right: 0, bottom: 0, left: 0 } : bw
  const aw = box.width - inset.left - inset.right
  const ah = box.height - inset.top - inset.bottom
  const clipInset = cs.backgroundClip.split(',')[0].trim() === 'padding-box' ? bw : { top: 0, right: 0, bottom: 0, left: 0 }
  const tile = backgroundTile(layer.size, layer.position, layer.repeat, aw, ah, aw, ah)
  const xs = tile ? tileStarts(tile.x, tile.w, aw, tile.repeatX) : null
  const ys = tile ? tileStarts(tile.y, tile.h, ah, tile.repeatY) : null
  if (!tile || !xs || !ys) { env.unsupported = `background ${layer.size} / ${layer.position} / ${layer.repeat}`; return }
  ctx.save()
  ctx.beginPath()
  roundedRectPath(ctx, box.left + clipInset.left - bleed, box.top + clipInset.top - bleed, box.width - clipInset.left - clipInset.right + bleed * 2, box.height - clipInset.top - clipInset.bottom + bleed * 2, radius)
  ctx.clip()
  const plain = isPlainTile(tile, aw, ah)
  // Slice final43: a repeating tile is ONE texture, as in Blink (Skia's picture shader): the gradient is rendered once into a bitmap of the tile's DEVICE size
  // rounded UP, sampled at pixel centres, and that bitmap is stretched to the exact tile pitch with bilinear filtering and repeated. Per-tile fills with a clip
  // blended at fractional tile edges and decided the exact ties of hard 45 degree stops differently (0 differing pixels against Chromium in 6 scale / size cases).
  if (!plain && tile.repeatX && tile.repeatY && tileTextureMode === 'blink' && drawTiledTexture(env, layer, tile, xs[0], ys[0], box.left + inset.left, box.top + inset.top, aw, ah, bleed)) {
    ctx.restore()
    return
  }
  for (const ty of ys) {
    for (const tx of xs) {
      ctx.save()
      // the browser places a tile on whole local pixels (position) and sizes it in whole local pixels
      const sx = plain ? tx : Math.round(tx)
      const sy = plain ? ty : Math.round(ty)
      const tw = plain ? tile.w : Math.max(1, Math.round(tile.w))
      const th = plain ? tile.h : Math.max(1, Math.round(tile.h))
      ctx.translate(box.left + inset.left + sx, box.top + inset.top + sy)
      const f = fillFor(ctx, layer.image, tw, th)
      if (!f) { env.unsupported = `background-image ${layer.image.slice(0, 40)}`; ctx.restore(); ctx.restore(); return }
      ctx.fillStyle = f
      const e = plain ? bleed : 0
      ctx.fillRect(-e, -e, tw + 2 * e, th + 2 * e)
      ctx.restore()
    }
  }
  ctx.restore()
}

let cardTileMode: 'float' | 'snapped' = 'float'
/** Harness/test hook (slice urlbg): 'snapped' = a card's picture tile is sized from the snapped box (the rule before). */
export function setMasonryCardTileMode(mode: 'float' | 'snapped'): void { cardTileMode = mode }

/** A `url()` background: size / position / repeat on the positioning area (the padding box), clipped to the (rounded) border box. */
function paintUrlBackground(env: PaintEnv, cs: CSSStyleDeclaration, layer: BgLayerSpec, url: string, box: LayoutBox, bw: { top: number; right: number; bottom: number; left: number }, bleed: number, radius: number, blink: { fl: LayoutBox; snap: (axis: 0 | 1, v: number) => number } | null = null, edgeFactor: HTMLCanvasElement | null = null, cardFloat: LayoutBox | null = null): void {
  const { ctx: layerCtx } = env
  const img = backgroundImage(env, url)
  if (!img) return
  const originBorder = cs.backgroundOrigin.split(',')[0].trim() === 'border-box'
  const inset = originBorder ? { top: 0, right: 0, bottom: 0, left: 0 } : bw
  const aw = box.width - inset.left - inset.right
  const ah = box.height - inset.top - inset.bottom
  const tile = backgroundTile(layer.size, layer.position, layer.repeat, aw, ah, img.naturalWidth, img.naturalHeight)
  // Slice final39 (measured in a standalone Chromium page, `harness/q39-*.mjs`): a single (no-repeat) tile is sized from the SNAPPED positioning area and
  // rounded to whole pixels, and placed from the UNSNAPPED area's free space, then rounded (see `blinkSingleTile`).
  if (tile && blink && !tile.repeatX && !tile.repeatY && inset.left === 0 && inset.top === 0 && inset.right === 0 && inset.bottom === 0) {
    const frac = positionFractions(layer.position)
    if (frac) {
      const t = blinkSingleTile(tile, frac, blink.fl, (axis, v) => blink.snap(axis, v))
      tile.w = t.w
      tile.h = t.h
      tile.x = t.x - box.left
      tile.y = t.y - box.top
    }
  }
  // Slice urlbg: a card's own single tile is sized and placed from the UNSNAPPED layout box (card 5 of the default scene: layout height 345.44, snapped 346;
  // the preview's picture follows 345.44, the snapped size stretched every cell edge by up to a pixel)
  if (cardFloat && cardTileMode === 'float' && inset.left === 0 && inset.top === 0 && inset.right === 0 && inset.bottom === 0) {
    const ft = backgroundTile(layer.size, layer.position, layer.repeat, cardFloat.width, cardFloat.height, img.naturalWidth, img.naturalHeight)
    if (ft && !ft.repeatX && !ft.repeatY) { tile.w = ft.w; tile.h = ft.h; tile.x = ft.x; tile.y = ft.y }
  }
  const xs = tile ? tileStarts(tile.x, tile.w, aw, tile.repeatX) : null
  const ys = tile ? tileStarts(tile.y, tile.h, ah, tile.repeatY) : null
  if (!tile || !xs || !ys) { env.unsupported = `background ${layer.size} / ${layer.position} / ${layer.repeat}`; return }
  // Slice urlbg: the picture is drawn on its own bitmap, multiplied with the probe's edge factor (Chromium's picture edge coverage) and laid on the layer
  let ctx = layerCtx
  let tmp: HTMLCanvasElement | null = null
  if (edgeFactor) {
    tmp = document.createElement('canvas')
    tmp.width = layerCtx.canvas.width
    tmp.height = layerCtx.canvas.height
    const t = tmp.getContext('2d')
    if (t) { t.setTransform(layerCtx.getTransform()); ctx = t } else tmp = null
  }
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  // painting area: the border box (plus the card's bleed), or the padding box
  const clipInset = cs.backgroundClip.split(',')[0].trim() === 'padding-box' ? bw : { top: 0, right: 0, bottom: 0, left: 0 }
  ctx.beginPath()
  roundedRectPath(ctx, box.left + clipInset.left - bleed, box.top + clipInset.top - bleed, box.width - clipInset.left - clipInset.right + bleed * 2, box.height - clipInset.top - clipInset.bottom + bleed * 2, radius)
  ctx.clip()
  ctx.translate(box.left + inset.left, box.top + inset.top)
  for (const ty of ys) for (const tx of xs) ctx.drawImage(img, tx, ty, tile.w, tile.h)
  ctx.restore()
  if (tmp && edgeFactor) {
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(edgeFactor, 0, 0)
    ctx.restore()
    layerCtx.save()
    layerCtx.setTransform(1, 0, 0, 1, 0, 0)
    layerCtx.drawImage(tmp, 0, 0)
    layerCtx.restore()
  }
}

/** Harness/test hook (slice final43): false = the card shadow is cut out with a hard canvas clip. */
let cardShadowAaCut = true
export function setMasonryCardShadowAaCut(on: boolean): void { cardShadowAaCut = on }

/** The card's own outer box-shadows, cast on the main bitmap (outside the card's mask) under the stage and card transform. */
function paintCardShadows(ctx: Ctx, el: HTMLElement, placement: ReturnType<typeof cardPlacement>, k: number, scale: number, clip: ClipShape | null = null): void {
  const cs = getComputedStyle(el)
  const shadows = (parseBoxShadows(cs.boxShadow) ?? []).filter((sh) => !sh.inset)
  if (!shadows.length) return
  // Slice final43: the shadow is cast on its own bitmap and the card's box is cut out with an ANTI-ALIASED fill (a canvas clip is not anti-aliased: the pixel
  // on the card's edge got all or none of the shadow, Blink clips it out with coverage); with a clip-path the same bitmap is masked by the shape
  let target = ctx
  let tmp: HTMLCanvasElement | null = null
  if (clip || cardShadowAaCut) {
    tmp = document.createElement('canvas')
    tmp.width = ctx.canvas.width
    tmp.height = ctx.canvas.height
    const t = tmp.getContext('2d')
    if (!t) return
    target = t
  }
  const aaCut = !!tmp && cardShadowAaCut
  target.save()
  target.scale(k, k)
  target.translate(placement.cx, placement.cy)
  target.scale(scale, scale)
  target.translate(-placement.cx, -placement.cy)
  const radius = clampRadius(parseRadius(cs.borderRadius), placement.box.width, placement.box.height)
  for (let i = shadows.length - 1; i >= 0; i--) paintOuterShadow(target, placement.box, radius, shadows[i], scale * k, !aaCut)
  if (aaCut) {
    target.globalCompositeOperation = 'destination-out'
    target.fillStyle = '#000'
    roundedPath(target, placement.box.left, placement.box.top, placement.box.width, placement.box.height, radius)
    target.fill()
  }
  if (clip && tmp) {
    target.globalCompositeOperation = 'destination-in'
    target.fillStyle = '#000'
    target.fill(shapePath2D(clip, placement.box), clip.evenodd ? 'evenodd' : 'nonzero')
  }
  target.restore()
  if (tmp) {
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(tmp, 0, 0)
    ctx.restore()
  }
}

/**
 * Slice urlbg: the edge factor of a scaled card's `url()` background (see `cardEdgeProbe.ts`), or null when the card is not that kind of card (no single
 * url layer, a border, a scaled stage) or the probe is not ready (the picture is pushed to `pending` and the card is painted again once it has loaded).
 */
function cardEdgeFactorFor(env: PaintEnv, el: HTMLElement, layout: LayoutBox, scale: number, k: number, bounds: { x: number; y: number; w: number; h: number }): ProbeResult | null {
  if (!richEnabled || !cardIsTransformed(scale)) return null
  const cs = getComputedStyle(el)
  const layers = backgroundLayers(cs)
  if (layers.length !== 1 || parseBorder(cs) !== null) return null
  const layer = layers[0]
  const url = parseBackgroundUrl(layer.image)
  if (!url) return null
  const img = backgroundImage(env, url)
  if (!img) return null
  const card: ProbeCard = {
    left: q64(layout.left), top: q64(layout.top), width: q64(layout.width), height: q64(layout.height), scale, stageScale: k,
    borderRadius: cs.borderRadius || '0px', overflow: cs.overflowX === cs.overflowY ? cs.overflowX : 'visible',
    size: layer.size, position: layer.position, repeat: layer.repeat,
    imageWidth: img.naturalWidth, imageHeight: img.naturalHeight,
    boundsX: bounds.x, boundsY: bounds.y, boundsW: bounds.w, boundsH: bounds.h,
  }
  // the real picture rides in the probe only when the card paints nothing under it (a background colour would be drawn by the canvas path first)
  const plainCard = cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent'
  return cardProbe(card, plainCard ? pictureDataUrl(url, img) : null, env.pending)
}

/** The card of a children-only probe (no picture fields are used), or null when the card has a border (its children are laid out in the padding box). */
function childProbeBase(el: HTMLElement, layout: LayoutBox, scale: number, k: number, bounds: { x: number; y: number; w: number; h: number }): ProbeCard | null {
  if (!richEnabled || !childProbeEnabled || !cardIsTransformed(scale)) return null
  const cs = getComputedStyle(el)
  if (parseBorder(cs) !== null) return null
  return {
    left: q64(layout.left), top: q64(layout.top), width: q64(layout.width), height: q64(layout.height), scale, stageScale: k,
    borderRadius: cs.borderRadius || '0px', overflow: cs.overflowX === cs.overflowY ? cs.overflowX : 'visible',
    size: 'auto', position: '0% 0%', repeat: 'repeat', imageWidth: 1, imageHeight: 1,
    boundsX: bounds.x, boundsY: bounds.y, boundsW: bounds.w, boundsH: bounds.h,
  }
}

let childProbeEnabled = true
/** Harness/test hook (slice masonry2): false = decorated child boxes are always painted by the canvas path (the state before). */
export function setMasonryChildProbeEnabled(value: boolean): void {
  childProbeEnabled = value
}

const MAX_PROBED_CHILDREN = 16
const isBlank = (t: string | null): boolean => !t || !/\S/.test(t)

/** A child that paints nothing of its own and changes nothing for its content (no clip, transform, opacity, filter, blend): the walk looks inside it. */
function isInertContainer(el: HTMLElement, cs: CSSStyleDeclaration): boolean {
  return (el.tagName === 'DIV' || el.tagName === 'SPAN') && cs.transform === 'none' && cs.filter === 'none' && cs.clipPath === 'none' && cs.mixBlendMode === 'normal'
    && cs.opacity === '1' && cs.overflowX === 'visible' && cs.overflowY === 'visible' && cs.position !== 'fixed' && cs.position !== 'sticky'
}

/** Whether the element paints anything of its own (background, border, shadow, outline). */
function paintsOwn(cs: CSSStyleDeclaration): boolean {
  const widths = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth]
  return (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none' || widths.some((w) => parseFloat(w) > 0)
    || cs.boxShadow !== 'none' || (parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== 'none')
}

/**
 * The ProbeChild of a decorated leaf box that the probe can reproduce exactly, or null (it stays with the canvas path): a plain `div` / `span` with no content,
 * no transform / filter / clip-path / blend / shadow / opacity, whose `url()` pictures can be embedded. A picture that is still loading is pushed to `pending`.
 */
function probeChildFor(env: PaintEnv, el: HTMLElement, cs: CSSStyleDeclaration, card: DOMRect, k: number): ProbeChild | null {
  if (el.tagName !== 'DIV' && el.tagName !== 'SPAN') return null
  if (el.children.length > 0) return null
  for (const n of Array.from(el.childNodes)) if (n.nodeType === Node.TEXT_NODE && !isBlank(n.textContent)) return null
  if (cs.transform !== 'none' || cs.filter !== 'none' || cs.clipPath !== 'none' || cs.mixBlendMode !== 'normal' || cs.boxShadow !== 'none' || cs.opacity !== '1') return null
  if (cs.position === 'fixed' || cs.position === 'sticky' || cs.display === 'none') return null
  if (parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== 'none') return null
  const layers = backgroundLayers(cs)
  const images: string[] = []
  for (const layer of layers) {
    const url = parseBackgroundUrl(layer.image)
    if (!url) { images.push(layer.image); continue }
    const img = backgroundImage(env, url)
    const data = img ? pictureDataUrl(url, img) : null
    if (!data) return null
    images.push(`url(${data})`)
  }
  const r = el.getBoundingClientRect()
  if (!(r.width > 0) || !(r.height > 0)) return null
  const side = (w: string, st: string, c: string): string => `${w} ${st} ${c}`
  return {
    left: q64((r.left - card.left) / k), top: q64((r.top - card.top) / k), width: q64(r.width / k), height: q64(r.height / k),
    boxSizing: 'border-box',
    backgroundColor: cs.backgroundColor,
    backgroundImage: images.length ? images.join(',') : 'none',
    backgroundSize: cs.backgroundSize, backgroundPosition: cs.backgroundPosition, backgroundRepeat: cs.backgroundRepeat,
    backgroundOrigin: cs.backgroundOrigin, backgroundClip: cs.backgroundClip,
    borders: [side(cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor), side(cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor), side(cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor), side(cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor)],
    radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius],
  }
}

/**
 * Slice masonry2: the decorated boxes inside a scaled card (a `url()` contain tile, a dotted border, a tiled gradient ...) as Chromium paints them. The card's
 * subtree is walked in paint order; each maximal run of reproducible leaf boxes with nothing the canvas paints in between becomes one probe (the card laid out
 * with those boxes only, see `cardEdgeProbe.ts`). Returns the boxes that the canvas path must not paint itself (value = the run's layer on its first box, null
 * on the others), or null when there is none or the probes are not ready (their images are in `env.pending`, the card is painted again once they loaded).
 */
function planChildProbes(env: PaintEnv, cardEl: HTMLElement, card: ProbeCard, k: number): Map<Element, HTMLCanvasElement | null> | null {
  if (!richEnabled || !childProbeEnabled || !cardIsTransformed(card.scale)) return null
  const cardRect = cardEl.getBoundingClientRect()
  const runs: { el: HTMLElement; child: ProbeChild }[][] = []
  let run: { el: HTMLElement; child: ProbeChild }[] = []
  const flush = (): void => { if (run.length) { runs.push(run); run = [] } }
  let count = 0
  const walk = (parent: HTMLElement): void => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) { if (!isBlank(node.textContent)) flush(); continue }
      if (!(node instanceof HTMLElement)) { flush(); continue }
      const cs = getComputedStyle(node)
      if (cs.display === 'none' || node.hasAttribute('data-export-group-marker') || node.hasAttribute('data-export-opacity-marker')) continue
      if (!paintsOwn(cs)) {
        if (node.children.length === 0 && isBlank(node.textContent)) continue // paints nothing at all
        if (isInertContainer(node, cs)) { walk(node); continue }
        flush()
        continue
      }
      const child = count < MAX_PROBED_CHILDREN ? probeChildFor(env, node, cs, cardRect, k) : null
      if (child) { run.push({ el: node, child }); count++ } else flush()
    }
  }
  walk(cardEl)
  flush()
  const out = new Map<Element, HTMLCanvasElement | null>()
  for (const r of runs) {
    const result = cardProbe({ ...card, bare: true, children: r.map((x) => x.child) }, null, env.pending)
    if (!result?.picture) continue
    r.forEach((x, i) => out.set(x.el, i === 0 ? result.picture : null))
  }
  return out.size ? out : null
}

export const MasonryCardsCanvasExport: React.FC<MasonryCardsCanvasProps> = ({ rootRef, cardsRef, onUnsupported }) => {
  // the web renderer's own scope: the global `delayRender` is not the one a web render waits for (slice urlbg: the card picture probe loads asynchronously)
  const { delayRender, continueRender } = useDelayRender()
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const reported = React.useRef(false)
  React.useLayoutEffect(() => {
    const canvas = canvasRef.current
    // a child's layout effect runs before its parent's ref is attached: the root is the canvas's parent
    const root = rootRef.current ?? canvas?.parentElement
    if (!canvas || !root) return
    const draw = (): HTMLImageElement[] => {
      const rr = root.getBoundingClientRect()
      const k = root.offsetWidth > 0 ? rr.width / root.offsetWidth : 1
      const ky = root.offsetHeight > 0 ? rr.height / root.offsetHeight : 1
      const ctx = canvas.getContext('2d')
      if (!ctx || !(root.offsetWidth > 0) || !(root.offsetHeight > 0)) return [] // no canvas (jsdom)
      if (!(k > 0) || Math.abs(k - ky) > 0.001) {
        // a stage scaled unevenly (or not at all measurable) would resample this bitmap: keep the DOM path
        if (!reported.current) { reported.current = true; onUnsupported() }
        return []
      }
      // A scaled stage (slice final28): the bitmap holds DEVICE pixels (css size = bitmap / k), so the renderer composites it 1:1; the cards are placed in the
      // stage's local space (snapping happens there) and painted under the stage scale.
      // Slice masonry2: an export at a Scale other than 1 (the renderer composites the page at 1x and draws this canvas scaled by it): the bitmap is made at that
      // scale too (kd = device px per local css px), so it is composited 1:1 instead of being resampled
      const kd = k * getExportRenderScale()
      const W = Math.round(root.offsetWidth * kd)
      const H = Math.round(root.offsetHeight * kd)
      canvas.style.width = `${W / kd}px`
      canvas.style.height = `${H / kd}px`
      if (canvas.width !== W) canvas.width = W
      if (canvas.height !== H) canvas.height = H
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const pending: HTMLImageElement[] = []
      for (const card of cardsRef.current) {
        if (!card.el || card.opacity <= 0 || card.scale <= 0) continue
        const r = card.el.getBoundingClientRect()
        const layout: LayoutBox = { left: (r.left - rr.left) / k, top: (r.top - rr.top) / k, width: r.width / k, height: r.height / k }
        const placement = cardPlacement(layout, card.scale)
        // the layer's whole-pixel bounds are in device pixels: the placement scaled by the stage scale
        const bounds = layerBounds({ box: { left: placement.box.left * kd, top: placement.box.top * kd, width: placement.box.width * kd, height: placement.box.height * kd }, cx: placement.cx * kd, cy: placement.cy * kd, scale: card.scale }, LAYER_MARGIN, { width: W, height: H })
        if (!bounds) continue
        const layer = document.createElement('canvas')
        layer.width = bounds.w
        layer.height = bounds.h
        const lctx = layer.getContext('2d')
        if (!lctx) continue
        lctx.translate(-bounds.x, -bounds.y)
        lctx.scale(kd, kd)
        lctx.translate(placement.cx, placement.cy)
        lctx.scale(card.scale, card.scale)
        lctx.translate(-placement.cx, -placement.cy)
        const env: PaintEnv = {
          ctx: lctx,
          origin: { left: rr.left, top: rr.top },
          scale: card.scale * kd,
          k,
          unsupported: null,
          pending,
          cardTop: r.top,
          cardScale: card.scale,
          cardLocal: { left: layout.left, top: layout.top },
        }
        const probe = cardEdgeFactorFor(env, card.el, layout, card.scale, kd, bounds)
        // slice masonry2: decorated child boxes (a url() tile, dotted borders, tiled gradients) as Chromium paints them
        const probeBase = childProbeBase(card.el, layout, card.scale, kd, bounds)
        env.childProbes = probeBase ? planChildProbes(env, card.el, probeBase, k) ?? undefined : undefined
        env.edgeFactor = probe?.factor ?? null
        env.cardPicture = probe?.picture ?? null
        paintElement(env, card.el, true)
        if (env.unsupported) {
          if (!reported.current) { reported.current = true; (globalThis as { __masonryUnsupported?: (reason: string) => void }).__masonryUnsupported?.(env.unsupported); onUnsupported() }
          ctx.clearRect(0, 0, W, H)
          return []
        }
        // anti-aliased rounded mask (a path fill is anti-aliased where a clip is not)
        lctx.globalCompositeOperation = 'destination-in'
        lctx.fillStyle = '#000'
        roundedPath(lctx, placement.box.left, placement.box.top, placement.box.width, placement.box.height, clampRadius(card.radius, placement.box.width, placement.box.height))
        lctx.fill()
        if (env.cardPicture) {
          // slice urlbg: the picture layer (already clipped and anti-aliased by Chromium) goes UNDER the masked content
          lctx.save()
          lctx.setTransform(1, 0, 0, 1, 0, 0)
          lctx.globalCompositeOperation = 'destination-over'
          lctx.drawImage(env.cardPicture, 0, 0)
          lctx.restore()
        }
        // the card's own clip-path masks its layer AND its box-shadow (CSS clips everything the element paints); its own filter (blur / drop-shadow
        // reach beyond the mask) runs on the composited layer
        const cardCs = richEnabled ? getComputedStyle(card.el) : null
        const cardClip = cardCs && cardCs.clipPath !== 'none' ? parseClipPath(cardCs.clipPath, placement.box) : null
        if (cardCs && cardCs.clipPath !== 'none' && !cardClip) {
          if (!reported.current) { reported.current = true; (globalThis as { __masonryUnsupported?: (reason: string) => void }).__masonryUnsupported?.('clip-path'); onUnsupported() }
          ctx.clearRect(0, 0, W, H)
          return []
        }
        if (cardClip) maskWithClip(lctx, cardClip, placement.box)
        const cardFilter = cardCs ? canvasFilter(cardCs.filter, card.scale * kd) : null
        ctx.save()
        ctx.globalAlpha = Math.min(1, card.opacity)
        if (cardFilter && cardFilter !== 'none') {
          // box-shadow + layer are one group, filtered together
          const grp = document.createElement('canvas')
          grp.width = W
          grp.height = H
          const gctx = grp.getContext('2d')
          if (gctx) {
            paintCardShadows(gctx, card.el, placement, kd, card.scale, cardClip)
            gctx.drawImage(layer, bounds.x, bounds.y)
            ctx.filter = cardFilter
            ctx.drawImage(grp, 0, 0)
          }
        } else {
          if (richEnabled) paintCardShadows(ctx, card.el, placement, kd, card.scale, cardClip)
          ctx.drawImage(layer, bounds.x, bounds.y)
        }
        ctx.restore()
      }
      return pending
    }
    // draw; while pictures (or the edge probes of slice urlbg) are still loading, hold the render and paint again once they have
    const run = (): void => {
      const pending = draw()
      if (!pending.length) return
      const h = delayRender('masonry card pictures')
      Promise.all(pending.map((img) => new Promise<void>((res) => { img.addEventListener('load', () => res(), { once: true }); img.addEventListener('error', () => res(), { once: true }) }))).then(() => {
        if (++rounds < 4) run()
        else draw()
        continueRender(h)
      })
    }
    let rounds = 0
    run()
  })
  return <canvas ref={canvasRef} data-export-masonry-canvas style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }} />
}
