/**
 * The text measurer the Studio captions are drawn with: a canvas set to the caption's own font stack, weight and size. The drawn captions
 * (StudioCaptionLine) and the clearance check (studioClearance) both measure with this, so the band the check protects is the band on screen.
 * Null where there is no document (server render) or no canvas.
 */
import { fontStack, resolveWeight } from './studioFonts'
import { HEAVY_WEIGHT, WEIGHT_MOTION, layoutCaptionFrame } from './studioLayout'
import type { StudioCaptionStyle, StudioCaptions } from './studioCaptions'

let scratch: CanvasRenderingContext2D | null | undefined

/** A measurer for one canvas font string, e.g. `800 54px "Inter", sans-serif`. */
export function canvasMeasurer(font: string): ((text: string) => number) | null {
  if (typeof document === 'undefined') return null
  if (scratch === undefined) {
    try { scratch = document.createElement('canvas').getContext('2d') } catch { scratch = null }
  }
  if (!scratch) return null
  scratch.font = font
  const ctx = scratch
  const w = ctx.measureText('mm').width
  if (!(w > 0)) return null // a canvas that measures nothing (jsdom stub): decline, so the estimate is used
  return (text) => ctx.measureText(text).width
}

/** The measurer for a Studio caption style at a frame height. */
export function studioMeasurer(style: StudioCaptionStyle, height: number, fallbackStack = 'sans-serif'): ((text: string) => number) | null {
  const weight = resolveWeight(style)
  const motion = WEIGHT_MOTION[style.weightTransition as keyof typeof WEIGHT_MOTION]
  const fontPx = (Math.max(1, style.fontSize) / 100) * height
  return canvasMeasurer(`${style.italic ? 'italic ' : ''}${motion ? HEAVY_WEIGHT : weight} ${fontPx}px ${fontStack(style.fontFamily, fallbackStack)}`)
}

/**
 * How many caption pages the line limit (`style.maxLines`) had to show piece by piece because even the smallest readable text did not fit
 * the whole page in that many lines. 0 without a limit, without a canvas, or when every page fits.
 */
export function pagesShownInPieces(studio: StudioCaptions, width: number, height: number, measure: ((text: string) => number) | null = studioMeasurer(studio.style, height)): number {
  if (!measure || !studio.style.maxLines) return 0
  return studio.pages.filter((page) => layoutCaptionFrame({ page, style: studio.style, ms: page.tokens[0]?.fromMs ?? page.startMs, width, height, measure })?.regrouped).length
}
