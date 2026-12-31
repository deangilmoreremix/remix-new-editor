/**
 * Keeping captions off the other text, automatically.
 *
 * The captions' default height (bottom / middle / top) knows nothing about the business's copy, so a wrapped name, a tall CTA pill or a
 * lower third can sit right where the captions go. `clearCaptions` works out, from the MEASURED boxes of the layers (the same boxes the
 * composition draws and the editor selects) and the captions' own measured band, whether the captions would cover a layer that is on
 * screen at the same time, and if so returns the captions at the nearest height that is clear.
 *
 * It is a pure function of the settings, applied when the video is drawn, so the Player, the editor and the export all show the same
 * result and it follows the copy when it changes. It stores nothing: a project is never rewritten.
 *
 * Leaves the captions exactly as they are when: they are off, `keepClear` is false, the customer dragged them (a height is saved) or set an
 * offset, nothing is covered, or no clear height exists (the quality check then keeps reporting it). Studio captions (Caption Studio pages)
 * and the plain caption lines are both handled. No browser code beyond the canvas measurer, which declines where there is none.
 */
import { MIN_CAPTION_SIZE, type CaptionCue, type CaptionSettings } from '../preview/captions'
import type { PreviewInputProps, PreviewLayer } from '../preview/types'
import type { BrandFonts } from '../templates/brandFont'
import { clampBlockTop, fitCaptionLine } from './captionFit'
import { layerBlockers } from './captionBlockers'
import { clearStudioPosition, rectsOverlap, studioBandRect, type Rect } from './studioClearance'
import { studioMeasurer } from './studioMeasure'
import { withPositionY } from './studioCaptions'

const GAP = 0.012
const SAFE_TOP = 0.02
const SAFE_BOTTOM = 0.98
const round3 = (v: number) => Math.round(v * 1000) / 1000

export interface CaptionGeo {
  width: number
  height: number
  fps: number
  layers: readonly PreviewLayer[]
  brandFonts?: BrandFonts
}

/** Whether the customer has placed the captions themselves (a dragged height or a manual offset), or turned avoidance off. */
export function captionsArePinned(c: CaptionSettings): boolean {
  if (c.style.keepClear === false) return true
  if (c.studio) return c.studio.style.positionY !== undefined
  return c.style.positionY !== undefined || Boolean(c.style.offsetY)
}

/** The area one caption line covers at a given centre height, as fractions of the frame. Plain caption lines (not the Studio). */
export function plainCaptionBand(c: CaptionSettings, width: number, height: number, centreY?: number): Rect | null {
  const cue = c.cues.reduce<CaptionCue | null>((a, x) => (!a || x.text.length > a.text.length ? x : a), null)
  if (!cue || !cue.text.trim()) return null
  const st = c.style
  // The size, font, weight, casing and wrap the caption line is drawn with (see CaptionsLayer): one shared fit, so the band is the band on screen.
  const fit = fitCaptionLine(cue.text, st, c.language, width, height)
  const fontPx = fit.fontPx
  const lay = fit.layout
  const w = Math.min(width * 0.9, lay.widthPx + fit.padX)
  const h = lay.heightPx + fit.padY
  const edge = Math.round(height * 0.07)
  let top: number
  if (centreY !== undefined) top = clampBlockTop(centreY * height - h / 2, h, height)
  else if (st.position === 'top') top = edge
  else if (st.position === 'middle') top = height / 2 - fontPx
  else top = height - edge - h
  return { left: (width - w) / 2 / width, right: (width + w) / 2 / width, top: top / height, bottom: (top + h) / height }
}

/** The nearest centre height at which `bandAt` clears every blocker and stays on the frame; null when there is none. */
function nearestClearHeight(now: Rect, bandAt: (y: number) => Rect | null, blockers: readonly Rect[]): number | null {
  const h = now.bottom - now.top
  const centreNow = (now.top + now.bottom) / 2
  const candidates = new Set<number>()
  for (const b of blockers) { candidates.add(b.top - GAP - h / 2); candidates.add(b.bottom + GAP + h / 2) }
  const ok = [...candidates].map(round3).filter((y) => {
    const r = bandAt(y)
    return r !== null && r.top >= SAFE_TOP - 1e-6 && r.bottom <= SAFE_BOTTOM + 1e-6 && !blockers.some((b) => rectsOverlap(r, b))
  }).sort((a, b) => Math.abs(a - centreNow) - Math.abs(b - centreNow))
  return ok.length ? ok[0] : null
}

/** The frames in which a caption is on screen, so only layers visible at the same time count as blockers. */
function captionWindows(c: CaptionSettings, fps: number): { startFrame: number; endFrame: number }[] {
  if (c.studio) return c.studio.pages.map((p) => ({ startFrame: Math.floor((p.startMs / 1000) * fps), endFrame: Math.ceil(((p.startMs + p.durationMs) / 1000) * fps) }))
  return c.cues.map((q) => ({ startFrame: Math.floor(q.start * fps), endFrame: Math.ceil(q.end * fps) }))
}

/** The captions at a height clear of the layers, or the very same object when they need no change. */
export function clearCaptions(c: CaptionSettings | undefined, brand: PreviewInputProps['brand'] | undefined, geo: CaptionGeo): CaptionSettings | undefined {
  if (!c || !c.enabled || !brand || captionsArePinned(c)) return c
  const { width, height, fps } = geo
  if (!(width > 0) || !(height > 0)) return c
  if (c.studio ? c.studio.pages.length === 0 : c.cues.length === 0) return c
  const blockers = layerBlockers(geo.layers, brand, width, height, captionWindows(c, fps > 0 ? fps : 30), geo.brandFonts)
  if (!blockers.length) return c
  if (c.studio) {
    const out = clearStudioPosition(c.studio, blockers, width, height, studioMeasurer(c.studio.style, height) ?? undefined)
    if (out.overlapped && out.cleared) return { ...c, studio: withPositionY(c.studio, out.positionY) }
    return out.overlapped ? shrinkStudioToClear(c, c.studio, blockers, width, height) : c
  }
  const now = plainCaptionBand(c, width, height)
  if (!now || !blockers.some((b) => rectsOverlap(now, b))) return c
  const y = nearestClearHeight(now, (yy) => plainCaptionBand(c, width, height, yy), blockers)
  if (y !== null) return { ...c, style: { ...c.style, positionY: y } }
  return shrinkToClear(c, blockers, width, height)
}

/** Sizes tried, as a share of the size asked for, when no height is clear at that size. */
const SHRINK_STEPS = [0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.45]

/**
 * No clear height exists at the size asked for (for example five wrapped lines in a tall frame next to a headline, an offer and a button):
 * make the captions smaller, in steps, and look again, never below MIN_CAPTION_SIZE. The first size with a clear place wins, so the captions
 * stay as large as the frame allows. When even the smallest does not fit, the captions are left exactly as they were.
 */
function shrinkToClear(c: CaptionSettings, blockers: readonly Rect[], width: number, height: number): CaptionSettings {
  for (const step of SHRINK_STEPS) {
    const size = Math.max(MIN_CAPTION_SIZE, Math.round(c.style.size * step * 10000) / 10000)
    if (size >= c.style.size - 1e-6) continue
    const smaller: CaptionSettings = { ...c, style: { ...c.style, size } }
    const band = plainCaptionBand(smaller, width, height)
    if (!band) continue
    if (!blockers.some((b) => rectsOverlap(band, b))) return smaller
    const y = nearestClearHeight(band, (yy) => plainCaptionBand(smaller, width, height, yy), blockers)
    if (y !== null) return { ...smaller, style: { ...smaller.style, positionY: y } }
    if (size <= MIN_CAPTION_SIZE + 1e-6) break
  }
  return c
}

/** Studio captions wrap into more lines than one plain line, so they may shrink further (never under the floor). */
const STUDIO_SHRINK_STEPS = [...SHRINK_STEPS, 0.38, 0.32, 0.26]

/** The same shrink steps for Studio captions: the font size (percent of the frame height) goes down, never below the plain captions' floor. */
function shrinkStudioToClear(c: CaptionSettings, studio: NonNullable<CaptionSettings['studio']>, blockers: readonly Rect[], width: number, height: number): CaptionSettings {
  const floor = MIN_CAPTION_SIZE * 100
  for (const step of STUDIO_SHRINK_STEPS) {
    const fontSize = Math.max(floor, Math.round(studio.style.fontSize * step * 100) / 100)
    if (fontSize >= studio.style.fontSize - 1e-6) continue
    const smaller = { ...studio, style: { ...studio.style, fontSize } }
    const measure = studioMeasurer(smaller.style, height) ?? undefined
    const band = studioBandRect(smaller, width, height, undefined, measure)
    if (!blockers.some((b) => rectsOverlap(band, b))) return { ...c, studio: smaller }
    const out = clearStudioPosition(smaller, blockers, width, height, measure)
    if (out.cleared) return { ...c, studio: withPositionY(smaller, out.positionY) }
    if (fontSize <= floor + 1e-6) break
  }
  return c
}
