/**
 * Export-only: draws the shatter-reveal fragments on ONE canvas instead of as rotated, clipped, faded DOM boxes.
 *
 * The web renderer composites a faded element as a group by rasterising it axis-aligned and drawing that bitmap through the rotation (a resample),
 * and it draws every glyph with a text-shadow twice. Rotated glyph edges therefore came out heavier than the browser's (worst frame 1.09 % /
 * 1.27 %, 82 % of it glyph edges). Here each fragment is drawn rotated natively (clip window, gradient, then each word once with its shadow) into a
 * layer that is composited 1:1 with the fragment's opacity, which is what a browser does for `opacity < 1`.
 *
 * The text is not laid out here: a hidden, unrotated DOM copy of the tile (so the design's own CSS still applies) is measured word by word and the
 * words are drawn at the same places, with the same baseline rule the renderer uses.
 */
import React from 'react'
import { fragmentBounds, gradientLine, parseFirstTextShadow, parseLinearGradient, type ParsedLinearGradient } from './shatterCanvas'

export interface ShatterCanvasFragment {
  col: number
  row: number
  offsetX: number
  offsetY: number
  rotation: number
}

export interface ShatterCanvasProps {
  width: number
  height: number
  /** Container (the framed tile area) origin and size inside the frame, css px. */
  originX: number
  originY: number
  boxWidth: number
  boxHeight: number
  cols: number
  rows: number
  fragments: ShatterCanvasFragment[]
  /** Fragment opacity 0..1. */
  opacity: number
  tileBackground: string
  /** The hidden unrotated tile (fragment 0's tile content) whose `[data-shatter-title]` is measured. */
  measureRef: React.RefObject<HTMLElement | null>
}

/** Null when the tile background is not a plain linear gradient or colour, so the caller keeps the DOM path. */
export function parseTileFill(background: string): ParsedLinearGradient | string | null {
  if (/gradient\(/i.test(background)) return parseLinearGradient(background)
  if (/url\(|var\(|calc\(/i.test(background)) return null
  return background.trim() || null
}

interface Word {
  text: string
  x: number
  y: number
}

function measureTitle(root: HTMLElement): { words: Word[]; font: string; letterSpacing: string; kerning: string; color: string; shadow: ReturnType<typeof parseFirstTextShadow>; textRendering: string } | null {
  const title = root.querySelector<HTMLElement>('[data-shatter-title]')
  if (!title || typeof document.createRange !== 'function' || typeof document.createRange().getBoundingClientRect !== 'function') return null // no layout engine (jsdom)
  const rootRect = root.getBoundingClientRect()
  const ratio = root.offsetWidth > 0 ? rootRect.width / root.offsetWidth : 1
  const cs = getComputedStyle(title)
  const font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize)}px ${cs.fontFamily}`
  const probe = document.createElement('canvas').getContext('2d')
  if (!probe) return null
  probe.font = font
  const m = probe.measureText('Hg')
  const fontHeight = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent
  const words: Word[] = []
  const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? ''
    const re = /\S+/g
    for (let match = re.exec(text); match; match = re.exec(text)) {
      const range = document.createRange()
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      const r = range.getBoundingClientRect()
      const halfLeading = (r.height / ratio - fontHeight) / 2
      // Same baseline rule as the renderer, then snapped to a whole pixel in the tile's own space like a browser does (measured: 1.00 % -> 0.88 %).
      const baseline = Math.round((r.top - rootRect.top) / ratio + m.fontBoundingBoxAscent + halfLeading)
      words.push({ text: match[0], x: (r.left - rootRect.left) / ratio, y: baseline })
    }
  }
  return {
    words,
    font,
    letterSpacing: cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing,
    kerning: cs.fontKerning,
    textRendering: cs.textRendering,
    color: cs.webkitTextFillColor || cs.color,
    shadow: parseFirstTextShadow(cs.textShadow),
  }
}

function fillStyleFor(ctx: CanvasRenderingContext2D, fill: ParsedLinearGradient | string, w: number, h: number): string | CanvasGradient {
  if (typeof fill === 'string') return fill
  const line = gradientLine(fill.angleDeg, w, h)
  const g = ctx.createLinearGradient(line.x0, line.y0, line.x1, line.y1)
  for (const stop of fill.stops) g.addColorStop(stop.position, stop.color)
  return g
}

export const ShatterCanvasExport: React.FC<ShatterCanvasProps> = ({ width, height, originX, originY, boxWidth, boxHeight, cols, rows, fragments, opacity, tileBackground, measureRef }) => {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  React.useLayoutEffect(() => {
    const canvas = canvasRef.current
    const root = measureRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !root) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const fill = parseTileFill(tileBackground)
    const text = measureTitle(root)
    if (!fill || !text || opacity <= 0) return
    const layer = opacity < 1 ? document.createElement('canvas') : null
    if (layer) {
      layer.width = canvas.width
      layer.height = canvas.height
    }
    const lctx = layer ? layer.getContext('2d') : ctx
    if (!lctx) return
    const fw = boxWidth / cols
    const fh = boxHeight / rows
    for (const frag of fragments) {
      const x0 = originX + frag.col * fw
      const y0 = originY + frag.row * fh
      const bounds = fragmentBounds({ x0, y0, w: fw, h: fh, offsetX: frag.offsetX, offsetY: frag.offsetY, rotationDeg: frag.rotation })
      const bx = Math.max(0, Math.floor(bounds.left) - 2)
      const by = Math.max(0, Math.floor(bounds.top) - 2)
      const bw = Math.min(canvas.width, Math.ceil(bounds.right) + 2) - bx
      const bh = Math.min(canvas.height, Math.ceil(bounds.bottom) + 2) - by
      if (bw <= 0 || bh <= 0) continue
      if (layer) lctx.clearRect(bx, by, bw, bh)
      lctx.save()
      lctx.beginPath()
      lctx.rect(bx, by, bw, bh)
      lctx.clip()
      const cx = x0 + fw / 2
      const cy = y0 + fh / 2
      lctx.translate(frag.offsetX, frag.offsetY)
      lctx.translate(cx, cy)
      lctx.rotate((frag.rotation * Math.PI) / 180)
      lctx.translate(-cx, -cy)
      // A browser snaps the overflow clip (and the tile box) to whole pixels in the element's own space and then rotates the snapped rect.
      const cl = Math.round(x0)
      const ct = Math.round(y0)
      lctx.beginPath()
      lctx.rect(cl, ct, Math.round(x0 + fw) - cl, Math.round(y0 + fh) - ct)
      lctx.clip()
      const tl = Math.round(originX)
      const tt = Math.round(originY)
      const tw = Math.round(originX + boxWidth) - tl
      const th = Math.round(originY + boxHeight) - tt
      lctx.translate(tl, tt)
      lctx.fillStyle = fillStyleFor(lctx, fill, tw, th)
      lctx.fillRect(0, 0, tw, th)
      lctx.translate(originX - tl, originY - tt)
      lctx.font = text.font
      lctx.letterSpacing = text.letterSpacing
      if (text.kerning) lctx.fontKerning = text.kerning as CanvasFontKerning
      if (text.textRendering) lctx.textRendering = text.textRendering as CanvasTextRendering
      lctx.textAlign = 'left'
      lctx.textBaseline = 'alphabetic'
      lctx.fillStyle = text.color
      if (text.shadow) {
        // The shadow offset belongs to the element, so it turns with it (canvas shadow offsets are in device space).
        const m = lctx.getTransform()
        lctx.shadowColor = text.shadow.color
        lctx.shadowBlur = text.shadow.blur
        lctx.shadowOffsetX = text.shadow.offsetX * m.a + text.shadow.offsetY * m.c
        lctx.shadowOffsetY = text.shadow.offsetX * m.b + text.shadow.offsetY * m.d
      }
      for (const word of text.words) lctx.fillText(word.text, word.x, word.y)
      lctx.restore()
      if (layer) {
        ctx.globalAlpha = opacity
        ctx.drawImage(layer, bx, by, bw, bh, bx, by, bw, bh)
        ctx.globalAlpha = 1
      }
    }
  })
  return <canvas ref={canvasRef} data-export-shatter-canvas width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none' }} />
}
