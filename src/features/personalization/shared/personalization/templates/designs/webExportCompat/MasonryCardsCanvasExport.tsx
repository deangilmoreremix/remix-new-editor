/**
 * Export-only (slice final25): draws the masonry cards (scaling, faded, rounded, clipped) on ONE canvas instead of as transformed DOM boxes.
 *
 * Why: the web renderer paints `border-radius` / `overflow: hidden` with `ctx.clip()` (not anti-aliased in an OffscreenCanvas) and does not
 * pixel-snap a transformed box in its local space the way Chromium does (see `roundedCardCanvas.ts`). Here the card's DOM is kept as a hidden
 * (opacity 0), untransformed measuring copy, so the design's own CSS and layout still apply; this component paints its background, pictures and
 * text into a per-card layer under the snapped scale, masks the layer with an anti-aliased `fill()` of the rounded rectangle and composites it 1:1
 * at whole pixels with the card's opacity.
 *
 * Supported content (what `BrandMediaFill` draws): background colours and `linear-gradient`s with a radius, `<img>` with `object-fit`
 * cover / contain / fill, text with a first text-shadow. Anything else (filter, transform, box-shadow, a border, ...) reports `onUnsupported`,
 * and the caller keeps the DOM path.
 */
import React from 'react'
import { continueRender, delayRender } from 'remotion'
import { gradientLine, parseFirstTextShadow, parseLinearGradient, splitLineRuns } from './shatterCanvas'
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
  for (const run of splitLineRuns(text, rects.map((r) => r.top))) {
    const first = rects[run.start]
    const halfLeading = (first.height / env.k - fontHeight) / 2
    const x = (first.left - env.origin.left) / env.k
    const baseline = (first.top - env.origin.top) / env.k + m.fontBoundingBoxAscent + halfLeading
    ctx.fillText(text.slice(run.start, run.end), x, baseline)
  }
  ctx.restore()
}

function paintElement(env: PaintEnv, el: HTMLElement, isCard: boolean): void {
  if (env.unsupported) return
  const cs = getComputedStyle(el)
  // the export's own 1 px blend markers (ExportGroupMarker / ExportOpacityGroups) draw nothing visible
  if (el.hasAttribute('data-export-group-marker') || el.hasAttribute('data-export-opacity-marker')) return
  // `visibility` is not checked: the web renderer hides the whole container while it measures, and the copy is inherited as hidden
  if (cs.display === 'none') return
  // the card itself is drawn hidden and untransformed on purpose
  const style = { filter: cs.filter, transform: isCard ? 'none' : cs.transform, boxShadow: cs.boxShadow, clipPath: cs.clipPath, backgroundImage: cs.backgroundImage, borderTopWidth: cs.borderTopWidth, mixBlendMode: cs.mixBlendMode, textDecorationLine: cs.textDecorationLine }
  if (!paintableStyle(style)) { env.unsupported = `style ${unpaintableProp(style)}`; return }
  const { ctx } = env
  const box = relBox(env, el)
  const opacity = isCard ? 1 : parseFloat(cs.opacity)
  ctx.save()
  if (opacity < 1) ctx.globalAlpha *= opacity
  const bleed = isCard ? BLEED : 0
  const x = box.left - bleed
  const y = box.top - bleed
  const w = box.width + bleed * 2
  const h = box.height + bleed * 2
  const radius = isCard ? 0 : clampRadius(parseRadius(cs.borderRadius), box.width, box.height)
  const bgColor = cs.backgroundColor
  if (bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent') {
    ctx.fillStyle = bgColor
    roundedPath(ctx, x, y, w, h, radius)
    ctx.fill()
  }
  if (cs.backgroundImage && cs.backgroundImage !== 'none') {
    ctx.save()
    ctx.translate(box.left, box.top)
    const f = fillFor(ctx, cs.backgroundImage, box.width, box.height)
    if (!f) env.unsupported = `background-image ${cs.backgroundImage.slice(0, 40)}`
    else {
      ctx.fillStyle = f
      // the gradient is laid out on the box, the fill extends over the bleed
      roundedPath(ctx, -bleed, -bleed, w, h, radius)
      ctx.fill()
    }
    ctx.restore()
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
