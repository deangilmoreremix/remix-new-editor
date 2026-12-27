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
import { cardPlacement, clampRadius, snapBox, layerBounds, objectFitRect, paintableStyle, parseRadius, type LayoutBox } from './roundedCardCanvas'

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
  unsupported: boolean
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
  return snapBox({ left: r.left - env.origin.left, top: r.top - env.origin.top, width: r.width, height: r.height })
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
    const halfLeading = (first.height - fontHeight) / 2
    const x = first.left - env.origin.left
    const baseline = first.top - env.origin.top + m.fontBoundingBoxAscent + halfLeading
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
  if (!paintableStyle(style)) { env.unsupported = true; return }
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
    if (!f) env.unsupported = true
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
      const fit = objectFitRect(cs.objectFit === 'none' || cs.objectFit === 'scale-down' ? 'unsupported' : cs.objectFit || 'fill', el.naturalWidth, el.naturalHeight, box.width, box.height)
      if (!fit || (cs.objectPosition && cs.objectPosition !== '50% 50%')) env.unsupported = true
      else {
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(el, fit.sx, fit.sy, fit.sw, fit.sh, box.left + fit.dx, box.top + fit.dy, fit.dw, fit.dh)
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
      const W = root.offsetWidth
      const H = root.offsetHeight
      const ctx = canvas.getContext('2d')
      if (!ctx || !(W > 0) || !(H > 0)) return [] // no canvas (jsdom)
      if (Math.abs(k - 1) > 0.001) {
        // a scaled stage would resample this bitmap: keep the DOM path
        if (!reported.current) { reported.current = true; onUnsupported() }
        return []
      }
      canvas.style.width = `${W}px`
      canvas.style.height = `${H}px`
      if (canvas.width !== W) canvas.width = W
      if (canvas.height !== H) canvas.height = H
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const pending: HTMLImageElement[] = []
      for (const card of cardsRef.current) {
        if (!card.el || card.opacity <= 0 || card.scale <= 0) continue
        const r = card.el.getBoundingClientRect()
        const layout: LayoutBox = { left: r.left - rr.left, top: r.top - rr.top, width: r.width, height: r.height }
        const placement = cardPlacement(layout, card.scale)
        const bounds = layerBounds(placement, LAYER_MARGIN, { width: W, height: H })
        if (!bounds) continue
        const layer = document.createElement('canvas')
        layer.width = bounds.w
        layer.height = bounds.h
        const lctx = layer.getContext('2d')
        if (!lctx) continue
        lctx.translate(-bounds.x, -bounds.y)
        lctx.translate(placement.cx, placement.cy)
        lctx.scale(card.scale, card.scale)
        lctx.translate(-placement.cx, -placement.cy)
        const env: PaintEnv = {
          ctx: lctx,
          origin: { left: rr.left, top: rr.top },
          scale: card.scale,
          unsupported: false,
          pending,
        }
        paintElement(env, card.el, true)
        if (env.unsupported) {
          if (!reported.current) { reported.current = true; onUnsupported() }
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
