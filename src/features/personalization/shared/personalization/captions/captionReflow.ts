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
import type { CaptionCue, CaptionSettings } from '../preview/captions'
import type { PreviewInputProps, PreviewLayer } from '../preview/types'
import type { BrandFonts } from '../templates/brandFont'
import { displayScale } from './scripts'
import { captionFontStack } from './capiteFonts'
import { resolveCasing, resolveWeight } from './captionCustom'
import { fontStackById } from '../preview/presets'
import { layerBlockers } from './captionBlockers'
import { clearStudioPosition, rectsOverlap, type Rect } from './studioClearance'
import { studioMeasurer } from './studioMeasure'
import { withPositionY } from './studioCaptions'
import { layoutText } from '../preview/textLayout'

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
  const fontPx = Math.max(10, Math.round(height * st.size * displayScale(c.language, cue.text)))
  const padX = st.box ? 1.2 * fontPx : 0
  const padY = st.box ? 0.5 * fontPx : 0
  // The font, weight and casing the caption line is drawn with (see CaptionsLayer), so the band is the band on screen.
  const casing = resolveCasing(st.casing, st.uppercase)
  const drawn = casing === 'upper' ? cue.text.toUpperCase() : casing === 'title' ? cue.text.replace(/\b\p{L}/gu, (m) => m.toUpperCase()) : cue.text
  const lay = layoutText({
    text: drawn,
    maxWidthPx: Math.max(fontPx, width * 0.9 - padX),
    fontSizePx: fontPx,
    font: { family: captionFontStack(st.fontFamily, fontStackById()), weight: resolveWeight(st.weight, st.bold), style: st.italic ? 'italic' : 'normal', letterSpacingEm: st.letterSpacing ?? (st.uppercase ? 0.02 : -0.005) },
    lineHeight: 1.2,
    // never shrinks (the caption draws at its size): a very long cue just wraps taller
    autoFit: false,
  })
  const w = Math.min(width * 0.9, lay.widthPx + padX)
  const h = lay.heightPx + padY
  const edge = Math.round(height * 0.07)
  let top: number
  if (centreY !== undefined) top = centreY * height - h / 2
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
    return out.overlapped && out.cleared ? { ...c, studio: withPositionY(c.studio, out.positionY) } : c
  }
  const now = plainCaptionBand(c, width, height)
  if (!now || !blockers.some((b) => rectsOverlap(now, b))) return c
  const y = nearestClearHeight(now, (yy) => plainCaptionBand(c, width, height, yy), blockers)
  return y === null ? c : { ...c, style: { ...c.style, positionY: y } }
}
