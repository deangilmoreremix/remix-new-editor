/**
 * How a plain caption line is laid out: the one place that turns a cue and a caption style into a font size and wrapped lines, using the
 * shared text layout engine (`layoutText`, the same one the headline, offer and CTA use). The drawn line (CaptionsLayer), the band the
 * clearance check protects (captionReflow) and the tests all read this, so none of them can drift apart.
 *
 * `style.maxLines` makes the line fit: the font shrinks, never below MIN_CAPTION_SIZE, until the text wraps into at most that many lines.
 * Pure for a given text measurer. Nothing is stored: a project is never rewritten.
 */
import { MIN_CAPTION_SIZE, type CaptionStyle } from '../preview/captions'
import { layoutText, type TextLayoutResult } from '../preview/textLayout'
import { fontStackById } from '../preview/presets'
import { captionFontStack } from './capiteFonts'
import { resolveCasing, resolveWeight } from './captionCustom'
import { displayScale } from './scripts'

/** The text as drawn (casing applied), so the measured line is the line on screen. */
export function drawnCaptionText(text: string, style: Pick<CaptionStyle, 'casing' | 'uppercase'>): string {
  const casing = resolveCasing(style.casing, style.uppercase)
  return casing === 'upper' ? text.toUpperCase() : casing === 'title' ? text.replace(/\b\p{L}/gu, (m) => m.toUpperCase()) : text
}

const FIT_WIDTH_SAFETY = 0.96

export interface CaptionFit {
  /** The font size to draw, px. */
  fontPx: number
  /** The size asked for (style.size x frame height x script scale), px. */
  requestedPx: number
  layout: TextLayoutResult
  /** Horizontal padding the box adds, px (0 without a box). */
  padX: number
  padY: number
}

export function fitCaptionLine(text: string, style: CaptionStyle, language: string | undefined, width: number, height: number, fontFamily?: string): CaptionFit {
  const requestedPx = Math.max(10, Math.round(height * style.size * displayScale(language, text)))
  const padX = style.box ? 1.2 * requestedPx : 0
  const padY = style.box ? 0.5 * requestedPx : 0
  const limited = typeof style.maxLines === 'number' && style.maxLines >= 1
  const minPx = Math.max(10, Math.round(height * MIN_CAPTION_SIZE * displayScale(language, text)))
  const layout = layoutText({
    text: drawnCaptionText(text, style),
    // The box padding scales with the font; the width left for the letters is what it is at the requested size.
    // A fit that sits exactly on the edge would wrap one more line in the browser on a 1% difference between canvas and DOM text width, so a
    // line-limited caption is fitted into 96% of the width it may use.
    maxWidthPx: Math.max(requestedPx, (width * 0.9 - padX) * (limited ? FIT_WIDTH_SAFETY : 1)),
    fontSizePx: requestedPx,
    font: { family: captionFontStack(style.fontFamily, fontStackById(fontFamily)), weight: resolveWeight(style.weight, style.bold), style: style.italic ? 'italic' : 'normal', letterSpacingEm: style.letterSpacing ?? (style.uppercase ? 0.02 : -0.005) },
    lineHeight: 1.2,
    // Without a line limit the caption draws at its size (a long cue just wraps taller); with one it shrinks to fit, to a readable floor.
    autoFit: limited,
    ...(limited ? { maxLines: Math.round(style.maxLines!), minFontSizePx: Math.min(requestedPx, minPx) } : {}),
  })
  return { fontPx: limited ? Math.round(layout.fontSizePx) : requestedPx, requestedPx, layout, padX, padY }
}

/**
 * A dragged height is the CENTRE of the caption block, limited to 4-96% of the frame, so a block of two or three lines dragged to either end used to
 * leave the frame (Chromium, 51-character caption at 0.96: the lower lines cut off at the bottom edge in every shape). The block is kept inside the
 * 2% safe margin; a block taller than the frame allows starts at the margin.
 */
export function clampBlockTop(top: number, blockHeight: number, height: number): number {
  const minTop = height * 0.02
  const maxTop = height * 0.98 - blockHeight
  if (maxTop < minTop) return minTop
  return Math.min(maxTop, Math.max(minTop, top))
}

/**
 * Where the caption line's top edge sits before any manual offset, px from the top of the frame: the dragged height (centred on it), else
 * the top, middle or bottom place. Mirrors the placement CaptionsLayer draws.
 */
export function nominalCaptionTop(style: Pick<CaptionStyle, 'position' | 'positionY'>, fit: Pick<CaptionFit, 'fontPx' | 'layout' | 'padY'>, height: number): number {
  const h = fit.layout.heightPx + fit.padY
  const edge = Math.round(height * 0.07)
  if (typeof style.positionY === 'number') return clampBlockTop(style.positionY * height - h / 2, h, height)
  if (style.position === 'top') return edge
  if (style.position === 'middle') return height / 2 - fit.fontPx
  return height - edge - h
}

/** A manual offset (px, positive = down) limited so the caption line stays inside the frame's safe area (2% margin). */
export function clampOffsetToFrame(offsetPx: number, nominalTop: number, boxHeight: number, height: number): number {
  const minTop = height * 0.02
  const maxTop = height * 0.98 - boxHeight
  if (maxTop < minTop) return offsetPx
  return Math.min(maxTop, Math.max(minTop, nominalTop + offsetPx)) - nominalTop
}

/**
 * Where the shared layout starts each wrapped line of a caption, as character offsets into the words joined by single spaces (the offset of a line's first letter), or null when the
 * lines do not map onto that text. A text in a script without spaces (Japanese, Chinese, Thai, Korean) is drawn with these breaks instead of the browser's: the browser breaks
 * between any two syllables or ideographs, and the exporter draws a word the browser split over two lines as one block on top of itself (final43: Korean and Japanese
 * captions overlapped in 9:16 and 1:1).
 */
export function captionLineStarts(words: readonly string[], lines: readonly string[]): number[] | null {
  const joined = words.join(' ')
  const starts: number[] = []
  let at = 0
  for (const line of lines) {
    if (!line) return null
    const i = joined.indexOf(line, at)
    if (i < 0 || joined.slice(at, i).trim() !== '') return null
    starts.push(i)
    at = i + line.length
  }
  return at >= joined.trimEnd().length ? starts.slice(1) : null
}
