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
 * Anything else (transform, clip-path, inset shadow, a dashed or two-coloured border, ...) reports `onUnsupported`, and the caller keeps the DOM path.
 */
import React from 'react'
import { continueRender, delayRender } from 'remotion'
import { gradientLine, parseFirstTextShadow, parseLinearGradient, splitLineRuns } from './shatterCanvas'
import { snapDeltaY } from './localSnap'
import { backgroundTile, canvasFilter, canvasShadowBlur, parseBackgroundUrl, parseBorder, parseBoxShadows, shadowShape, tileStarts, unpaintableRich, type BoxShadowSpec } from './richCardCanvas'
import { cardPlacement, clampRadius, snapBox, layerBounds, objectFitRect, paintableStyle, parseObjectPosition, parseRadius, unpaintableProp, type LayoutBox } from './roundedCardCanvas'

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
}

function fillFor(ctx: Ctx, css: string, w: number, h: number): string | CanvasGradient | null {
  const g = parseLinearGradient(css)
  if (!g) return null
  const line = gradientLine(g.angleDeg, w, h)
  const grad = ctx.createLinearGradient(line.x0, line.y0, line.x1, line.y1)
  for (const stop of g.stops) grad.addColorStop(stop.position, stop.color)
  return grad
}

function roundedPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  if (r > 0) ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

/** The box a browser paints for the element: its layout box snapped to whole pixels in the transformed ancestor's local space. */
function relBox(env: PaintEnv, el: Element): LayoutBox {
  const r = el.getBoundingClientRect()
  return snapBox({ left: (r.left - env.origin.left) / env.k, top: (r.top - env.origin.top) / env.k, width: r.width / env.k, height: r.height / env.k })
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
    const x = (first.left - env.origin.left) / env.k
    const baseline = (first.top - env.origin.top) / env.k + snapY + m.fontBoundingBoxAscent + halfLeading
    ctx.fillText(text.slice(run.start, run.end), x, baseline)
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
function paintOuterShadow(ctx: Ctx, box: LayoutBox, radius: number, sh: BoxShadowSpec, deviceScale: number): void {
  const shape = shadowShape(box, radius, sh.spread)
  if (!(shape.width > 0) || !(shape.height > 0)) return
  const FAR = 40000
  ctx.save()
  ctx.beginPath()
  ctx.rect(-1e5, -1e5, 2e5, 2e5)
  if (radius > 0) ctx.roundRect(box.left, box.top, box.width, box.height, radius)
  else ctx.rect(box.left, box.top, box.width, box.height)
  ctx.clip('evenodd')
  ctx.shadowColor = sh.color
  ctx.shadowBlur = canvasShadowBlur(sh.blur, deviceScale)
  ctx.shadowOffsetX = (sh.x + FAR) * deviceScale
  ctx.shadowOffsetY = sh.y * deviceScale
  ctx.fillStyle = '#000'
  roundedPath(ctx, shape.left - FAR, shape.top, shape.width, shape.height, shape.radius)
  ctx.fill()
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
  const reason = richEnabled
    ? unpaintableRich({ ...cssSubset(cs), transform: isCard ? 'none' : cs.transform }, isCard, env.scale)
    : (paintableStyle({ filter: cs.filter, transform: isCard ? 'none' : cs.transform, boxShadow: cs.boxShadow, clipPath: cs.clipPath, backgroundImage: cs.backgroundImage, borderTopWidth: cs.borderTopWidth, mixBlendMode: cs.mixBlendMode, textDecorationLine: cs.textDecorationLine })
        ? null
        : `style ${unpaintableProp({ filter: cs.filter, transform: isCard ? 'none' : cs.transform, boxShadow: cs.boxShadow, clipPath: cs.clipPath, backgroundImage: cs.backgroundImage, borderTopWidth: cs.borderTopWidth, mixBlendMode: cs.mixBlendMode, textDecorationLine: cs.textDecorationLine })}`)
  if (reason) { env.unsupported = reason; return }
  const opacity = isCard ? 1 : parseFloat(cs.opacity)
  const filter = richEnabled ? canvasFilter(cs.filter, env.scale) : 'none'
  if (filter && filter !== 'none') {
    // A CSS filter works on the element as a group (itself and its children): paint it on its own bitmap under the same transform, then draw that through the canvas filter.
    const { ctx } = env
    const tmp = document.createElement('canvas')
    tmp.width = ctx.canvas.width
    tmp.height = ctx.canvas.height
    const tctx = tmp.getContext('2d')
    if (!tctx) { env.unsupported = 'filter: no canvas'; return }
    tctx.setTransform(ctx.getTransform())
    const sub: PaintEnv = { ...env, ctx: tctx }
    paintBody(sub, el, cs, isCard, 1)
    if (sub.unsupported) { env.unsupported = sub.unsupported; return }
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha *= opacity
    ctx.filter = filter
    ctx.drawImage(tmp, 0, 0)
    ctx.restore()
    return
  }
  paintBody(env, el, cs, isCard, opacity)
}

function cssSubset(cs: CSSStyleDeclaration) {
  return {
    filter: cs.filter, transform: cs.transform, boxShadow: cs.boxShadow, clipPath: cs.clipPath, backgroundImage: cs.backgroundImage, mixBlendMode: cs.mixBlendMode, textDecorationLine: cs.textDecorationLine,
    backgroundClip: cs.backgroundClip, backgroundOrigin: cs.backgroundOrigin, backgroundRepeat: cs.backgroundRepeat,
    borderTopWidth: cs.borderTopWidth, borderRightWidth: cs.borderRightWidth, borderBottomWidth: cs.borderBottomWidth, borderLeftWidth: cs.borderLeftWidth,
    borderTopStyle: cs.borderTopStyle, borderRightStyle: cs.borderRightStyle, borderBottomStyle: cs.borderBottomStyle, borderLeftStyle: cs.borderLeftStyle,
    borderTopColor: cs.borderTopColor, borderRightColor: cs.borderRightColor, borderBottomColor: cs.borderBottomColor, borderLeftColor: cs.borderLeftColor,
    borderImageSource: cs.borderImageSource,
  }
}

/** Paints the element and its children (no filter: the caller handled it); `opacity` is applied as the alpha of each draw like before. */
function paintBody(env: PaintEnv, el: HTMLElement, cs: CSSStyleDeclaration, isCard: boolean, opacity: number): void {
  const { ctx } = env
  const box = relBox(env, el)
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
    for (let i = shadows.length - 1; i >= 0; i--) paintOuterShadow(ctx, box, shapeRadius, shadows[i], env.scale)
  }
  const bgColor = cs.backgroundColor
  if (bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent') {
    ctx.fillStyle = bgColor
    roundedPath(ctx, x, y, w, h, radius)
    ctx.fill()
  }
  if (cs.backgroundImage && cs.backgroundImage !== 'none') {
    const url = richEnabled ? parseBackgroundUrl(cs.backgroundImage) : null
    if (url) paintUrlBackground(env, cs, url, box, bw, bleed, radius)
    else {
      ctx.save()
      // a gradient is laid out on the padding box (the border box when there is no border)
      ctx.translate(box.left + bw.left, box.top + bw.top)
      const f = fillFor(ctx, cs.backgroundImage, box.width - bw.left - bw.right, box.height - bw.top - bw.bottom)
      if (!f) env.unsupported = `background-image ${cs.backgroundImage.slice(0, 40)}`
      else {
        ctx.fillStyle = f
        // the fill extends over the bleed and under the border
        roundedPath(ctx, -bleed - bw.left, -bleed - bw.top, w, h, radius)
        ctx.fill()
      }
      ctx.restore()
    }
  }
  if (border && border !== 'unsupported') paintBorder(ctx, box, shapeRadius, border.widths, border.color)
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
        ctx.drawImage(el, fit.sx, fit.sy, fit.sw, fit.sh, box.left + fit.dx, box.top + fit.dy, fit.dw, fit.dh)
        ctx.restore()
      }
    }
  }
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) paintText(env, node as Text, cs)
    else if (node instanceof HTMLElement) paintElement(env, node, false)
  }
  ctx.restore()
}

/** A `url()` background: size / position / repeat on the positioning area (the padding box), clipped to the (rounded) border box. */
function paintUrlBackground(env: PaintEnv, cs: CSSStyleDeclaration, url: string, box: LayoutBox, bw: { top: number; right: number; bottom: number; left: number }, bleed: number, radius: number): void {
  const { ctx } = env
  const img = backgroundImage(env, url)
  if (!img) return
  const originBorder = cs.backgroundOrigin === 'border-box'
  const inset = originBorder ? { top: 0, right: 0, bottom: 0, left: 0 } : bw
  const aw = box.width - inset.left - inset.right
  const ah = box.height - inset.top - inset.bottom
  const tile = backgroundTile(cs.backgroundSize, cs.backgroundPosition, cs.backgroundRepeat, aw, ah, img.naturalWidth, img.naturalHeight)
  const xs = tile ? tileStarts(tile.x, tile.w, aw, tile.repeatX) : null
  const ys = tile ? tileStarts(tile.y, tile.h, ah, tile.repeatY) : null
  if (!tile || !xs || !ys) { env.unsupported = `background ${cs.backgroundSize} / ${cs.backgroundPosition} / ${cs.backgroundRepeat}`; return }
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  // painting area: the border box (plus the card's bleed), or the padding box
  const clipInset = cs.backgroundClip === 'padding-box' ? bw : { top: 0, right: 0, bottom: 0, left: 0 }
  ctx.beginPath()
  roundedRectPath(ctx, box.left + clipInset.left - bleed, box.top + clipInset.top - bleed, box.width - clipInset.left - clipInset.right + bleed * 2, box.height - clipInset.top - clipInset.bottom + bleed * 2, radius)
  ctx.clip()
  ctx.translate(box.left + inset.left, box.top + inset.top)
  for (const ty of ys) for (const tx of xs) ctx.drawImage(img, tx, ty, tile.w, tile.h)
  ctx.restore()
}

/** The card's own outer box-shadows, cast on the main bitmap (outside the card's mask) under the stage and card transform. */
function paintCardShadows(ctx: Ctx, el: HTMLElement, placement: ReturnType<typeof cardPlacement>, k: number, scale: number): void {
  const cs = getComputedStyle(el)
  const shadows = parseBoxShadows(cs.boxShadow) ?? []
  if (!shadows.length) return
  ctx.save()
  ctx.scale(k, k)
  ctx.translate(placement.cx, placement.cy)
  ctx.scale(scale, scale)
  ctx.translate(-placement.cx, -placement.cy)
  const radius = clampRadius(parseRadius(cs.borderRadius), placement.box.width, placement.box.height)
  for (let i = shadows.length - 1; i >= 0; i--) paintOuterShadow(ctx, placement.box, radius, shadows[i], scale * k)
  ctx.restore()
}

export const MasonryCardsCanvasExport: React.FC<MasonryCardsCanvasProps> = ({ rootRef, cardsRef, onUnsupported }) => {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const reported = React.useRef(false)
  React.useLayoutEffect(() => {
    const canvas = canvasRef.current
    // a child's layout effect runs before its parent's ref is attached: the root is the canvas's parent
    const root = rootRef.current ?? canvas?.parentElement
    if (!canvas || !root) return
    let handle: number | null = null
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
      const W = Math.round(root.offsetWidth * k)
      const H = Math.round(root.offsetHeight * k)
      canvas.style.width = `${W / k}px`
      canvas.style.height = `${H / k}px`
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
        const bounds = layerBounds({ box: { left: placement.box.left * k, top: placement.box.top * k, width: placement.box.width * k, height: placement.box.height * k }, cx: placement.cx * k, cy: placement.cy * k, scale: card.scale }, LAYER_MARGIN, { width: W, height: H })
        if (!bounds) continue
        const layer = document.createElement('canvas')
        layer.width = bounds.w
        layer.height = bounds.h
        const lctx = layer.getContext('2d')
        if (!lctx) continue
        lctx.translate(-bounds.x, -bounds.y)
        lctx.scale(k, k)
        lctx.translate(placement.cx, placement.cy)
        lctx.scale(card.scale, card.scale)
        lctx.translate(-placement.cx, -placement.cy)
        const env: PaintEnv = {
          ctx: lctx,
          origin: { left: rr.left, top: rr.top },
          scale: card.scale * k,
          k,
          unsupported: null,
          pending,
          cardTop: r.top,
          cardScale: card.scale,
        }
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
        ctx.save()
        ctx.globalAlpha = Math.min(1, card.opacity)
        if (richEnabled) paintCardShadows(ctx, card.el, placement, k, card.scale)
        ctx.drawImage(layer, bounds.x, bounds.y)
        ctx.restore()
      }
      return pending
    }
    const pending = draw()
    if (pending.length) {
      handle = delayRender('masonry card pictures')
      const h = handle
      Promise.all(pending.map((img) => new Promise<void>((res) => { img.addEventListener('load', () => res(), { once: true }); img.addEventListener('error', () => res(), { once: true }) }))).then(() => {
        draw()
        continueRender(h)
      })
    }
  })
  return <canvas ref={canvasRef} data-export-masonry-canvas style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }} />
}
