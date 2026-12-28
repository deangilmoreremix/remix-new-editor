/**
 * Draws a DesignProject onto a 2D context. The context is passed in (and only a small subset of it is
 * used) so the same code serves the live stage, the exporter and unit tests with a recording context.
 */
import { makeCanvas } from '../../../../../../lib/thumbnailCore/canvas.js'
import { fontString, isHighlighted, textLayout, toRad, type DesignProject, type ImageLayer, type Layer, type ShapeLayer, type TextLayer } from './model'

export type DrawableImage = CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
/** Loaded pictures keyed by their `src` (layer image or background image). */
export type RenderAssets = Record<string, DrawableImage | undefined>

/** An offscreen drawing surface; used to compose an outlined picture before its opacity is applied once. */
export interface Surface { canvas: CanvasImageSource; ctx: CanvasRenderingContext2D }
export type SurfaceFactory = (width: number, height: number) => Surface | null

function defaultSurface(width: number, height: number): Surface | null {
  try {
    const canvas = makeCanvas(width, height)
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null
    return ctx ? { canvas, ctx } : null
  } catch { return null }
}

export interface RenderOptions {
  /** Offscreen surface factory (defaults to a DOM canvas); tests pass a recording one. */
  createSurface?: SurfaceFactory
  /** Safe-area guide and selection outline; never part of an export. */
  guides?: boolean
  selectedId?: string | null
}

// An image has naturalWidth, a playing video has videoWidth (its width attribute is 0), a canvas has width.
const dim = (i: DrawableImage, a: 'Width' | 'Height'): number => { const o = i as unknown as Record<string, number | undefined>; return o[`natural${a}`] ?? o[`video${a}`] ?? o[a.toLowerCase()] ?? 0 }
const sizeOf = (img: DrawableImage) => ({ w: dim(img, 'Width'), h: dim(img, 'Height') })

function backgroundFilter(p: DesignProject): string {
  const b = p.background
  const parts: string[] = []
  if (b.blur > 0) parts.push(`blur(${b.blur}px)`)
  if (b.brightness !== 100) parts.push(`brightness(${b.brightness}%)`)
  if (b.contrast !== 100) parts.push(`contrast(${b.contrast}%)`)
  if (b.saturation !== 100) parts.push(`saturate(${b.saturation}%)`)
  return parts.join(' ')
}

/**
 * Safari (and older browsers) have no ctx.filter, so a blur would silently not happen. A picture drawn small and stretched
 * back up is a soft blur, which keeps the blur control working there. Only used when the native filter is missing.
 */
function softBlur(ctx: CanvasRenderingContext2D, radius: number, createSurface: SurfaceFactory) {
  const cv = ctx.canvas as HTMLCanvasElement | OffscreenCanvas | undefined
  if (!cv || !cv.width || !cv.height || radius <= 0) return
  const k = Math.max(2, Math.min(32, radius * 0.9))
  const tw = Math.max(1, Math.round(cv.width / k))
  const th = Math.max(1, Math.round(cv.height / k))
  // halve step by step: each halving really averages its neighbours, where one big jump would skip pixels and alias
  let src: CanvasImageSource = cv as CanvasImageSource
  let sw = cv.width
  let sh = cv.height
  while (sw > tw || sh > th) {
    const nw = Math.max(tw, Math.ceil(sw / 2))
    const nh = Math.max(th, Math.ceil(sh / 2))
    const step = createSurface(nw, nh)
    if (!step) return
    step.ctx.imageSmoothingEnabled = true
    step.ctx.drawImage(src, 0, 0, sw, sh, 0, 0, nw, nh)
    src = step.canvas as CanvasImageSource
    sw = nw
    sh = nh
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.clearRect(0, 0, cv.width, cv.height)
  ctx.drawImage(src, 0, 0, sw, sh, 0, 0, cv.width, cv.height)
  ctx.restore()
}

/** Cover-fit an image into the canvas; the blur edge is bled outwards so the filter does not leave a halo. */
function drawBackground(ctx: CanvasRenderingContext2D, p: DesignProject, assets: RenderAssets, createSurface: SurfaceFactory) {
  const b = p.background
  ctx.save()
  const filter = backgroundFilter(p)
  if (filter && 'filter' in ctx) (ctx as unknown as { filter: string }).filter = filter
  if (b.mode === 'image' && b.imageSrc && assets[b.imageSrc]) {
    const img = assets[b.imageSrc] as DrawableImage
    const { w, h } = sizeOf(img)
    if (w > 0 && h > 0) {
      // Base placement is exactly the cover fit (EditRegionPanel maps masks through the same maths).
      const scale = Math.max(p.width / w, p.height / h)
      const dw = w * scale
      const dh = h * scale
      const dx = (p.width - dw) / 2
      const dy = (p.height - dh) / 2
      ctx.drawImage(img, dx, dy, dw, dh)
      // Blur would fade the picture's own edges into transparency; stretch its edge pixels outwards instead.
      const bleed = b.blur > 0 ? Math.ceil(b.blur * 2) : 0
      if (bleed > 0) {
        const xs = [{ d0: -bleed, d1: dx, s0: 0, s1: 1 }, { d0: dx + dw, d1: p.width + bleed, s0: w - 1, s1: w }]
        const ys = [{ d0: -bleed, d1: dy, s0: 0, s1: 1 }, { d0: dy + dh, d1: p.height + bleed, s0: h - 1, s1: h }]
        const mid = { d0: dx, d1: dx + dw, s0: 0, s1: w }
        const midY = { d0: dy, d1: dy + dh, s0: 0, s1: h }
        for (const X of [...xs, mid]) {
          for (const Y of [...ys, midY]) {
            if (X === mid && Y === midY) continue
            if (X.d1 - X.d0 <= 0 || Y.d1 - Y.d0 <= 0) continue
            ctx.drawImage(img, X.s0, Y.s0, X.s1 - X.s0, Y.s1 - Y.s0, X.d0, Y.d0, X.d1 - X.d0, Y.d1 - Y.d0)
          }
        }
      }
      if (b.blur > 0 && !('filter' in ctx)) softBlur(ctx, b.blur, createSurface)
    }
  } else if (b.mode === 'gradient') {
    const a = toRad(b.angle)
    const cx = p.width / 2
    const cy = p.height / 2
    const half = (Math.abs(Math.cos(a)) * p.width + Math.abs(Math.sin(a)) * p.height) / 2
    const g = ctx.createLinearGradient(cx - Math.cos(a) * half, cy - Math.sin(a) * half, cx + Math.cos(a) * half, cy + Math.sin(a) * half)
    g.addColorStop(0, b.from)
    g.addColorStop(1, b.to)
    ctx.fillStyle = g
    ctx.fillRect(-2, -2, p.width + 4, p.height + 4)
  } else {
    ctx.fillStyle = b.color
    ctx.fillRect(-2, -2, p.width + 4, p.height + 4)
  }
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, begin = true) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  if (begin) ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + rr, rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr)
  ctx.lineTo(x + rr, y + h)
  ctx.arcTo(x, y + h, x, y + h - rr, rr)
  ctx.lineTo(x, y + rr)
  ctx.arcTo(x, y, x + rr, y, rr)
  ctx.closePath()
}

function drawImageLayer(ctx: CanvasRenderingContext2D, l: ImageLayer, assets: RenderAssets) {
  if (!l.flipX && !l.flipY) { drawImageLayerUnflipped(ctx, l, assets); return }
  ctx.save()
  ctx.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1)
  drawImageLayerUnflipped(ctx, l, assets)
  ctx.restore()
}

function drawImageLayerUnflipped(ctx: CanvasRenderingContext2D, l: ImageLayer, assets: RenderAssets) {
  const img = assets[l.src]
  if (!img) return
  const { w, h } = sizeOf(img)
  if (w <= 0 || h <= 0) return
  // A cropped (cover) picture can also be magnified, to zoom into one part of a screenshot (`focus` then chooses which part).
  const zoom = l.fit === 'cover' && Number.isFinite(l.zoom) ? Math.max(1, Math.min(MAX_ZOOM, l.zoom as number)) : 1
  const scale = (l.fit === 'cover' ? Math.max : Math.min)(l.w / w, l.h / h) * zoom
  const dw = w * scale
  const dh = h * scale
  // A cropped (cover) picture can keep a chosen part in view (the top of a page, a face) instead of always the centre.
  const fx = l.fit === 'cover' && l.focus ? Math.max(0, Math.min(1, l.focus.x)) : 0.5
  const fy = l.fit === 'cover' && l.focus ? Math.max(0, Math.min(1, l.focus.y)) : 0.5
  const dx = -l.w / 2 - Math.max(0, dw - l.w) * fx + (dw < l.w ? (l.w - dw) / 2 : 0)
  const dy = -l.h / 2 - Math.max(0, dh - l.h) * fy + (dh < l.h ? (l.h - dh) / 2 : 0)
  const shapePath = (begin = true) => {
    if (begin) ctx.beginPath()
    if (l.mask === 'circle') { ctx.moveTo(l.w / 2, 0); ctx.ellipse(0, 0, l.w / 2, l.h / 2, 0, 0, Math.PI * 2) }
    else if (l.mask === 'rounded') roundRect(ctx, -l.w / 2, -l.h / 2, l.w, l.h, Math.min(l.w, l.h) * 0.06, begin)
    else ctx.rect(-l.w / 2, -l.h / 2, l.w, l.h)
  }
  const framed = l.mask === 'circle' || l.mask === 'rounded' || l.fit === 'cover'
  // A drop shadow of a framed picture follows the frame; of a cut-out it follows the cut-out's own outline.
  if (l.shadow && framed) {
    // Only the shadow is drawn, never the black shape itself: the shape sits far outside the canvas and its shadow is offset back,
    // so transparent parts of a picture show the design behind them instead of black.
    ctx.save()
    const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null
    const far = m ? Math.ceil(ctx.canvas.width + l.w + l.h + 200) : 0
    // The shadow falls outside the frame only; inside it, transparent parts of the picture show the design behind them.
    const big = (ctx.canvas.width + ctx.canvas.height + far) * 2
    ctx.beginPath(); ctx.rect(-big, -big, big * 2, big * 2); shapePath(false); ctx.clip('evenodd')
    if (m) ctx.translate(-far, 0)
    shapePath()
    ctx.shadowColor = l.shadow.color; ctx.shadowBlur = l.shadow.blur
    ctx.shadowOffsetX = l.shadow.offsetX + (m ? m.a * far : 0); ctx.shadowOffsetY = l.shadow.offsetY + (m ? m.b * far : 0)
    ctx.fillStyle = '#000000'
    ctx.fill()
    ctx.restore()
  }
  ctx.save()
  if (framed) { shapePath(); ctx.clip() }
  if (l.adjust && 'filter' in ctx) {
    const a = l.adjust
    ;(ctx as CanvasRenderingContext2D & { filter: string }).filter = `brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturation}%) blur(${a.blur}px)`
  }
  if (l.outline === 'white') {
    // the shadow of a cut-out is its silhouette: offset copies make a crisp outline
    const t = Math.max(3, Math.round(Math.min(l.w, l.h) * 0.012))
    ctx.shadowColor = '#ffffff'
    ctx.shadowBlur = 0
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      ctx.shadowOffsetX = Math.cos(a) * t
      ctx.shadowOffsetY = Math.sin(a) * t
      ctx.drawImage(img, dx, dy, dw, dh)
    }
  } else if (l.outline === 'glow') {
    ctx.shadowColor = 'rgba(255,255,255,0.95)'
    ctx.shadowBlur = Math.max(10, Math.round(Math.min(l.w, l.h) * 0.05))
    ctx.drawImage(img, dx, dy, dw, dh)
  }
  if (l.shadow && !framed) {
    ctx.shadowColor = l.shadow.color; ctx.shadowBlur = l.shadow.blur; ctx.shadowOffsetX = l.shadow.offsetX; ctx.shadowOffsetY = l.shadow.offsetY
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0
  }
  ctx.drawImage(img, dx, dy, dw, dh)
  ctx.restore()
  if (l.border && l.border.width > 0) {
    ctx.save()
    shapePath()
    ctx.strokeStyle = l.border.color; ctx.lineWidth = l.border.width
    ctx.stroke()
    ctx.restore()
  }
}

/** The fill of a shape: its gradient when it has one, otherwise the plain colour. */
function shapeFill(ctx: CanvasRenderingContext2D, l: ShapeLayer): string | CanvasGradient {
  const g = l.gradient
  if (!g) return l.fill
  const hw = l.w / 2
  const hh = l.h / 2
  if (g.radial) {
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(hw, hh))
    grad.addColorStop(0, g.from); grad.addColorStop(1, g.to)
    return grad
  }
  const a = (g.angle * Math.PI) / 180
  const dx = Math.cos(a) * hw
  const dy = Math.sin(a) * hh
  const grad = ctx.createLinearGradient(-dx, -dy, dx, dy)
  grad.addColorStop(0, g.from); grad.addColorStop(1, g.to)
  return grad
}

/** The most a cropped picture can be magnified. */
export const MAX_ZOOM = 4
const DEFAULT_BEND = 0.45

/** Two short strokes that make an arrow head at (x, y) pointing along `angle` (radians). `skew` tilts the head a little, for a hand-drawn look. */
function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, skew = 0) {
  const spread = 0.62
  ctx.beginPath()
  ctx.moveTo(x - Math.cos(angle - spread + skew) * size, y - Math.sin(angle - spread + skew) * size)
  ctx.lineTo(x, y)
  ctx.lineTo(x - Math.cos(angle + spread + skew) * size, y - Math.sin(angle + spread + skew) * size)
  ctx.stroke()
}

/** A repeatable stream of numbers in [0, 1) from a text seed (so a hand-drawn line looks the same every time it is drawn). */
function seeded(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) }
  return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

function drawShapeLayer(ctx: CanvasRenderingContext2D, l: ShapeLayer) {
  const hw = l.w / 2
  const hh = l.h / 2
  ctx.fillStyle = shapeFill(ctx, l)
  ctx.strokeStyle = l.stroke
  ctx.lineWidth = l.strokeWidth
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const sh = l.shadow
  const withShadow = (draw: () => void) => {
    if (!sh) { draw(); return }
    ctx.save()
    ctx.shadowColor = sh.color; ctx.shadowBlur = sh.blur; ctx.shadowOffsetX = sh.offsetX; ctx.shadowOffsetY = sh.offsetY
    draw()
    ctx.restore()
  }
  switch (l.shape) {
    case 'circle':
      withShadow(() => { ctx.beginPath(); ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2); ctx.fill() })
      if (l.strokeWidth > 0) { ctx.beginPath(); ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2); ctx.stroke() }
      break
    case 'burst': {
      // A starburst for offers and prices: 14 points.
      const points = 14
      withShadow(() => {
        ctx.beginPath()
        for (let i = 0; i < points * 2; i++) {
          const r = i % 2 === 0 ? 1 : 0.8
          const a = (Math.PI * i) / points - Math.PI / 2
          const x = Math.cos(a) * hw * r
          const y = Math.sin(a) * hh * r
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
        }
        ctx.closePath(); ctx.fill()
      })
      if (l.strokeWidth > 0 && l.stroke !== 'rgba(0,0,0,0)') ctx.stroke()
      break
    }
    case 'arrow': {
      const head = Math.min(l.h * 0.5, l.w * 0.4)
      ctx.beginPath()
      ctx.moveTo(-hw, 0)
      ctx.lineTo(hw, 0)
      ctx.moveTo(hw - head, -head)
      ctx.lineTo(hw, 0)
      ctx.lineTo(hw - head, head)
      ctx.stroke()
      break
    }
    case 'curve': {
      // A curved arrow: a quadratic curve from the left end to the right end, bowed by `bend`, with the head along the curve's last direction.
      const bend = Number.isFinite(l.bend) ? Math.max(-1, Math.min(1, l.bend as number)) : DEFAULT_BEND
      const cx = 0
      const cy = -bend * l.h
      ctx.beginPath()
      ctx.moveTo(-hw, hh * 0.5)
      ctx.quadraticCurveTo(cx, cy, hw, hh * 0.5)
      ctx.stroke()
      arrowHead(ctx, hw, hh * 0.5, Math.atan2(hh * 0.5 - cy, hw - cx), Math.max(l.strokeWidth * 2.4, Math.min(l.h * 0.4, l.w * 0.3)))
      break
    }
    case 'scribble': {
      // A hand-drawn arrow: a wobbly line (the wobble is fixed by the layer's id, so the preview and every export match) and a two-stroke head.
      const rnd = seeded(l.id)
      const pts: Array<[number, number]> = []
      const steps = 9
      for (let i = 0; i <= steps; i++) pts.push([-hw + (l.w * i) / steps, (Math.sin((i / steps) * Math.PI * 1.6) * hh * 0.25) + (rnd() - 0.5) * hh * 0.28])
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1])
      ctx.stroke()
      const tip = pts[pts.length - 1]
      const prev = pts[pts.length - 3]
      const head = Math.max(l.strokeWidth * 2.6, Math.min(l.h * 0.5, l.w * 0.3))
      const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0])
      arrowHead(ctx, tip[0], tip[1], ang, head, rnd() * 0.18 - 0.09)
      arrowHead(ctx, tip[0] - Math.cos(ang) * head * 0.1, tip[1] - Math.sin(ang) * head * 0.1, ang, head * 0.92, rnd() * 0.18 - 0.09)
      break
    }
    case 'divider':
      ctx.fillRect(-hw, -hh, l.w, l.h)
      break
    case 'spotlight': {
      // Everything outside the box is dimmed (the box is cut out of a canvas-sized cover), with an optional ring round the opening.
      const rad = Math.min(l.w, l.h) * Math.max(0, Math.min(0.5, l.radius ?? 0.12))
      ctx.beginPath()
      ctx.rect(-50000, -50000, 100000, 100000)
      roundRect(ctx, -hw, -hh, l.w, l.h, rad, false)
      ctx.fill('evenodd')
      if (l.strokeWidth > 0 && l.stroke !== 'rgba(0,0,0,0)') { roundRect(ctx, -hw, -hh, l.w, l.h, rad); ctx.stroke() }
      break
    }
    case 'badge':
    case 'rect':
    default: {
      const radius = l.shape === 'badge' ? l.h / 2 : Math.min(l.w, l.h) * Math.max(0, Math.min(0.5, l.radius ?? 0.12 * (l.h / Math.min(l.w, l.h))))
      withShadow(() => { roundRect(ctx, -hw, -hh, l.w, l.h, radius); ctx.fill() })
      if (l.strokeWidth > 0 && l.stroke !== 'rgba(0,0,0,0)') { roundRect(ctx, -hw, -hh, l.w, l.h, radius); ctx.stroke() }
      if (l.shape === 'badge' && l.label) {
        ctx.fillStyle = l.labelColor ?? '#ffffff'
        let fs = Math.round(l.h * 0.5)
        ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`
        // a label wider than its pill shrinks to fit instead of being cut off at the edges
        const room = l.w - l.h * 0.5
        const tw = ctx.measureText(l.label).width
        if (tw > room && room > 0) { fs = Math.max(6, Math.floor(fs * (room / tw))); ctx.font = `800 ${fs}px Inter, system-ui, sans-serif` }
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(l.label, 0, 0)
      }
    }
  }
}

function drawTextLayer(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const font = fontString(l)
  ctx.font = font
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${l.letterSpacing}px`
  const measure = (t: string) => ctx.measureText(t).width
  const layout = textLayout(l, (t) => measure(t))
  const pad = l.box ? l.box.padding : 0
  if (l.box) {
    ctx.fillStyle = l.box.color
    roundRect(ctx, -l.w / 2, -l.h / 2, l.w, l.h, l.box.radius)
    ctx.fill()
  }
  const innerW = l.w - pad * 2
  const top = -l.h / 2 + pad + (l.box ? 0 : 0)
  const space = measure(' ')
  layout.lines.forEach((line, i) => {
    const y = top + i * layout.lineHeightPx + (layout.lineHeightPx - l.fontSize) / 2
    const lineW = measure(line)
    const startX = -l.w / 2 + pad + (l.align === 'center' ? (innerW - lineW) / 2 : l.align === 'right' ? innerW - lineW : 0)
    const words = line.split(' ')
    let x = startX
    for (const word of words) {
      const color = isHighlighted(l, word) ? l.highlight.color : l.color
      if (l.strokeWidth > 0) {
        ctx.save()
        if (l.shadow) {
          ctx.shadowColor = l.shadow.color
          ctx.shadowBlur = l.shadow.blur
          ctx.shadowOffsetX = l.shadow.offsetX
          ctx.shadowOffsetY = l.shadow.offsetY
        }
        ctx.lineWidth = l.strokeWidth * 2
        ctx.lineJoin = 'round'
        ctx.strokeStyle = l.strokeColor
        ctx.strokeText(word, x, y)
        ctx.restore()
        ctx.fillStyle = color
        ctx.fillText(word, x, y)
      } else {
        ctx.save()
        if (l.shadow) {
          ctx.shadowColor = l.shadow.color
          ctx.shadowBlur = l.shadow.blur
          ctx.shadowOffsetX = l.shadow.offsetX
          ctx.shadowOffsetY = l.shadow.offsetY
        }
        ctx.fillStyle = color
        ctx.fillText(word, x, y)
        ctx.restore()
      }
      x += measure(word) + space
    }
  })
}

function drawLayer(ctx: CanvasRenderingContext2D, l: Layer, assets: RenderAssets, createSurface: SurfaceFactory) {
  ctx.save()
  ctx.translate(l.x + l.w / 2, l.y + l.h / 2)
  ctx.rotate(toRad(l.rotation))
  ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity))
  if (l.kind === 'image') {
    const alpha = Math.max(0, Math.min(1, l.opacity))
    const margin = Math.ceil(Math.min(l.w, l.h) * 0.1) + 24
    const sw = Math.ceil(l.w + margin * 2)
    const sh = Math.ceil(l.h + margin * 2)
    // An outline is several copies of the picture; apply the opacity once to the finished result instead.
    const surface = l.outline && l.outline !== 'none' && alpha < 1 ? createSurface(sw, sh) : null
    if (surface) {
      surface.ctx.save()
      surface.ctx.translate(sw / 2, sh / 2)
      drawImageLayer(surface.ctx, l, assets)
      surface.ctx.restore()
      ctx.drawImage(surface.canvas, -sw / 2, -sh / 2)
    } else drawImageLayer(ctx, l, assets)
  } else if (l.kind === 'shape') {
    const alpha = Math.max(0, Math.min(1, l.opacity))
    const hasStroke = l.strokeWidth > 0 && l.stroke !== 'rgba(0,0,0,0)'
    const hasFill = l.fill !== 'rgba(0,0,0,0)'
    // A badge label, or a fill plus a stroke, overlap each other; compose at full opacity, then apply the opacity once.
    const overlaps = (l.shape === 'badge' && (!!l.label || hasStroke)) || ((l.shape === 'rect' || l.shape === 'circle') && hasFill && hasStroke)
    // Room for the stroke and for the drop shadow (its blur plus how far it is pushed), so lowering the opacity does not clip either.
    const shadowReach = l.shadow ? Math.ceil(l.shadow.blur + Math.max(Math.abs(l.shadow.offsetX), Math.abs(l.shadow.offsetY))) : 0
    const reach = Math.ceil(l.strokeWidth) + 24 + shadowReach
    const sw = Math.ceil(l.w + reach * 2)
    const shh = Math.ceil(l.h + reach * 2)
    const surface = alpha < 1 && overlaps ? createSurface(sw, shh) : null
    if (surface) {
      surface.ctx.save()
      surface.ctx.translate(sw / 2, shh / 2)
      drawShapeLayer(surface.ctx, l)
      surface.ctx.restore()
      ctx.drawImage(surface.canvas, -sw / 2, -shh / 2)
    } else drawShapeLayer(ctx, l)
  } else {
    const alpha = Math.max(0, Math.min(1, l.opacity))
    // A box or outline overlaps the text; compose at full opacity, then apply the layer opacity once.
    const sh = l.shadow
    const reach = Math.ceil(l.strokeWidth * 2 + (sh ? sh.blur * 2 + Math.max(Math.abs(sh.offsetX), Math.abs(sh.offsetY)) : 0)) + 24
    const sw = Math.ceil(l.w + reach * 2)
    const shh = Math.ceil(l.h + reach * 2)
    const surface = alpha < 1 && (l.box || l.strokeWidth > 0) ? createSurface(sw, shh) : null
    if (surface) {
      surface.ctx.save()
      surface.ctx.translate(sw / 2, shh / 2)
      drawTextLayer(surface.ctx, l)
      surface.ctx.restore()
      ctx.drawImage(surface.canvas, -sw / 2, -shh / 2)
    } else drawTextLayer(ctx, l)
  }
  ctx.restore()
}

export function renderProject(ctx: CanvasRenderingContext2D, p: DesignProject, assets: RenderAssets, opts: RenderOptions = {}) {
  ctx.clearRect(0, 0, p.width, p.height)
  const createSurface = opts.createSurface ?? defaultSurface
  drawBackground(ctx, p, assets, createSurface)
  for (const l of p.layers) if (!l.hidden) drawLayer(ctx, l, assets, createSurface)
  if (opts.guides) {
    ctx.save()
    ctx.setLineDash([8, 6])
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(217,255,0,0.8)'
    const m = Math.round(Math.min(p.width, p.height) * 0.04)
    ctx.strokeRect(m, m, p.width - m * 2, p.height - m * 2)
    const sel = opts.selectedId ? p.layers.find((l) => l.id === opts.selectedId) : null
    if (sel && !sel.hidden) {
      ctx.translate(sel.x + sel.w / 2, sel.y + sel.h / 2)
      ctx.rotate(toRad(sel.rotation))
      ctx.setLineDash([])
      ctx.strokeStyle = '#d9ff00'
      ctx.strokeRect(-sel.w / 2, -sel.h / 2, sel.w, sel.h)
    }
    ctx.restore()
  }
}
