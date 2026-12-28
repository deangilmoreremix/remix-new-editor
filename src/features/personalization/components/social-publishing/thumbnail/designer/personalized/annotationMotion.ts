/**
 * Motion for a website screenshot and its annotations in an animated thumbnail.
 *
 * - Scrolling: a screenshot taller than its frame is a page seen through a window. Scrolling slides the page up inside that window by
 *   changing which part of the picture is in view (`focus`); the picture itself and the window never change.
 * - Pulsing: arrows lean toward what they point at, outlines and numbered dots swell a little, a highlighter fades in and out.
 *
 * Both take `phase` from 0 to 1: 0 is the plain design, so the first frame of a GIF is exactly the still thumbnail.
 */
import { MAX_ZOOM } from '../render'
import type { ImageLayer, Layer, ShapeLayer } from '../model'
import { isLineShape } from '../model'
import { isMovingAnnotation } from './annotations'

/** How much of the picture is hidden below the frame, as a height in layer units (0 when it fits, or when it is not a cropped picture). */
export function hiddenHeight(l: ImageLayer): number {
  if (l.fit !== 'cover' || !(l.naturalW > 0) || !(l.naturalH > 0)) return 0
  const zoom = Number.isFinite(l.zoom) ? Math.max(1, Math.min(MAX_ZOOM, l.zoom as number)) : 1
  return Math.max(0, l.naturalH * Math.max(l.w / l.naturalW, l.h / l.naturalH) * zoom - l.h)
}

/** True when sliding the picture up and down inside its frame would show something different (the page is taller than the window). */
export const canScroll = (l: ImageLayer): boolean => hiddenHeight(l) > 4

/** The screenshot scrolled `phase` (0 to 1) of the way from where it sits now to the bottom of the page. */
export function scrolled(l: ImageLayer, phase: number): ImageLayer {
  if (!canScroll(l)) return l
  const from = Math.max(0, Math.min(1, l.focus?.y ?? 0))
  const y = from + (1 - from) * Math.max(0, Math.min(1, phase))
  return { ...l, focus: { x: l.focus?.x ?? 0.5, y } }
}

/** One annotation layer `phase` (0 to 1) of the way through its pulse. Layers that are not moving annotations come back unchanged. */
export function pulsed(l: Layer, phase: number, canvasWidth: number): Layer {
  if (!isMovingAnnotation(l) || l.kind !== 'shape') return l
  const s = l as ShapeLayer
  const grow = (k: number) => ({ x: s.x - (s.w * (k - 1)) / 2, y: s.y - (s.h * (k - 1)) / 2, w: s.w * k, h: s.h * k })
  if (isLineShape(s.shape)) {
    // lean toward the tip: the arrow points along its own right-hand direction
    const d = canvasWidth * 0.02 * phase
    const a = (s.rotation * Math.PI) / 180
    return { ...s, x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d, strokeWidth: s.strokeWidth * (1 + 0.3 * phase) }
  }
  if (s.name.startsWith('Highlighter')) return { ...s, opacity: s.opacity * (1 - 0.45 * phase) }
  if (s.name.startsWith('Marker')) return { ...s, ...grow(1 + 0.14 * phase) }
  if (s.name.startsWith('Underline')) return { ...s, ...grow(1) , h: s.h * (1 + 0.5 * phase), y: s.y - (s.h * 0.5 * phase) / 2 }
  return { ...s, ...grow(1 + 0.04 * phase), strokeWidth: s.strokeWidth * (1 + 0.5 * phase) }
}
