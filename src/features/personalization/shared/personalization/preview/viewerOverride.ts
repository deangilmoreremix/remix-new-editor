/**
 * Viewing-only adjustments for the personalization preview (Improve Picture, caption controls).
 *
 * Rule: these exist ONLY on the Player a viewer is looking at. They are never part of the saved settings and never reach
 * the export: `stripViewerOverride` is applied at the single entry of the browser export, and the override is only ever put
 * into the inputProps that PersonalizationPlayer hands to its own <Player>.
 */
import type { CaptionStyle } from './captions'
import type { StudioCaptionStyle } from '../captions/studioCaptions'

export interface ViewerCaptionOverride {
  /** Hide the captions the composition draws (captions burned into the source video's own pixels are not ours to hide). */
  hidden?: boolean
  /** 0..1, multiplied with the caption's own entrance fade. */
  opacity?: number
  /** Multiplier on the caption size, kept to 0.5..3. */
  sizeScale?: number
  color?: string
  highlightColor?: string
  /** A rounded box behind the text. false = none (a legible shadow is added so the text still reads). */
  box?: boolean
  boxColor?: string
  boxOpacity?: number
  position?: 'top' | 'middle' | 'bottom'
}

/** A strip laid over the VIDEO picture to hide captions that are part of the footage. Fractions of the frame height. */
export interface ViewerCover {
  on?: boolean
  mode?: 'blur' | 'solid'
  /** Top edge, 0..1 of the frame height. */
  top?: number
  /** Strip height, 0.04..0.6 of the frame height. */
  height?: number
}

export const DEFAULT_COVER = Object.freeze({ mode: 'blur' as const, top: 0.78, height: 0.18 })

/** A cover that always fits inside the frame. Returns null when it is off. */
export function coverRect(cover: ViewerCover | undefined): { top: number; height: number; mode: 'blur' | 'solid' } | null {
  if (!cover?.on) return null
  const height = clamp(typeof cover.height === 'number' && Number.isFinite(cover.height) ? cover.height : DEFAULT_COVER.height, 0.04, 0.6)
  const top = clamp(typeof cover.top === 'number' && Number.isFinite(cover.top) ? cover.top : DEFAULT_COVER.top, 0, 1 - height)
  return { top, height, mode: cover.mode === 'solid' ? 'solid' : 'blur' }
}

export interface ViewerOverride {
  /** A CSS `filter` for the VIDEO layer only (never overlays, logo or captions). Added on top of the project's own look. */
  pictureCss?: string
  captions?: ViewerCaptionOverride
  /** Hides captions burned into the source video: covers them, cannot erase them. */
  cover?: ViewerCover
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Removes any viewer-only override from props about to be rendered into a file. */
export function stripViewerOverride<T extends { viewerOverride?: ViewerOverride }>(props: T): T {
  if (!props || props.viewerOverride === undefined) return props
  const { viewerOverride: _viewerOnly, ...rest } = props
  return rest as T
}

/** The project's own look filter with the viewer's adjustment added after it. With no adjustment: exactly the look filter. */
export function composePictureFilter(lookCss: string | undefined, pictureCss: string | undefined): string | undefined {
  const extra = pictureCss && pictureCss !== 'none' ? pictureCss : undefined
  return [lookCss, extra].filter(Boolean).join(' ') || undefined
}

/** A copy of the caption style with the viewer's choices applied. The original object is never changed. */
export function patchCaptionStyle(style: CaptionStyle, ov: ViewerCaptionOverride | undefined): CaptionStyle {
  if (!ov) return style
  const next: CaptionStyle = { ...style }
  if (typeof ov.sizeScale === 'number' && Number.isFinite(ov.sizeScale)) next.size = style.size * clamp(ov.sizeScale, 0.5, 3)
  if (ov.color) next.color = ov.color
  if (ov.highlightColor) next.highlightColor = ov.highlightColor
  if (ov.box !== undefined) {
    next.box = ov.box
    if (ov.box) {
      next.boxColor = ov.boxColor ?? style.boxColor
      next.boxOpacity = typeof ov.boxOpacity === 'number' ? clamp(ov.boxOpacity, 0, 1) : style.boxOpacity
    } else if (!style.shadow) {
      next.shadow = { depth: 0.06, alpha: 0.9, color: '#000000' } // no box: keep the text readable on any footage
    }
  }
  if (ov.position) {
    next.position = ov.position
    // A dragged height and a nudge belong to the project's own placement; choosing a position replaces them for this view.
    next.positionY = undefined
    next.offsetY = undefined
  }
  return next
}

const hexToRgba = (hex: string | undefined, alpha: number): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') ?? /^#?([0-9a-f]{3})$/i.exec(hex || '')
  let h = m ? m[1] : '000000'
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(clamp(alpha, 0, 1) * 100) / 100})`
}

/**
 * The same viewer choices applied to a COPY of a Caption Studio style. The Studio lays captions out in pixels from this
 * style, so size, colours, box and position all re-flow correctly; the original object is never changed.
 */
export function patchStudioStyle(style: StudioCaptionStyle, ov: ViewerCaptionOverride | undefined): StudioCaptionStyle {
  if (!ov) return style
  const next: StudioCaptionStyle = { ...style }
  if (typeof ov.sizeScale === 'number' && Number.isFinite(ov.sizeScale)) next.fontSize = clamp(style.fontSize * clamp(ov.sizeScale, 0.5, 3), 1, 20)
  if (ov.color) next.color = ov.color
  if (ov.highlightColor) next.highlightColor = ov.highlightColor
  if (ov.box !== undefined) {
    if (ov.box) {
      next.background = true
      next.backgroundColor = hexToRgba(ov.boxColor ?? '#000000', typeof ov.boxOpacity === 'number' ? ov.boxOpacity : 0.7)
    } else {
      next.background = false
      // The Studio draws no outline/shadow while a "box" animation is active, so the copy falls back to a plain highlight.
      if (style.animation === 'box') next.animation = 'highlight'
      if (!style.stroke) next.stroke = true
    }
  }
  if (ov.position) {
    next.position = ov.position
    next.positionY = undefined
  }
  return next
}

const SAFE_FILTER = /^(?:\s*(?:brightness|contrast|saturate|sepia|grayscale)\(\d{1,3}(?:\.\d+)?%?\)|\s*hue-rotate\(-?\d{1,3}(?:\.\d+)?deg\)|\s*blur\(\d{1,2}(?:\.\d+)?px\))+\s*$/
const HEX6 = /^#[0-9a-f]{6}$/i

/**
 * What may go into a downloaded file when the person ticks "Include my changes in the download": only the known fields,
 * clamped, a picture filter made of the known filter functions and nothing else, and a cover strip as a solid bar
 * (the in-browser renderer is not relied on for backdrop blur). Anything else is dropped.
 */
export function sanitizeViewerOverrideForExport(ov: ViewerOverride | undefined): ViewerOverride | undefined {
  if (!ov || typeof ov !== 'object') return undefined
  const out: ViewerOverride = {}
  if (typeof ov.pictureCss === 'string' && SAFE_FILTER.test(ov.pictureCss)) out.pictureCss = ov.pictureCss
  const c = ov.captions
  if (c && typeof c === 'object') {
    const caps: ViewerCaptionOverride = {}
    if (c.hidden === true) caps.hidden = true
    if (typeof c.opacity === 'number' && Number.isFinite(c.opacity)) caps.opacity = clamp(c.opacity, 0, 1)
    if (typeof c.sizeScale === 'number' && Number.isFinite(c.sizeScale)) caps.sizeScale = clamp(c.sizeScale, 0.5, 3)
    if (typeof c.boxOpacity === 'number' && Number.isFinite(c.boxOpacity)) caps.boxOpacity = clamp(c.boxOpacity, 0, 1)
    for (const k of ['color', 'highlightColor', 'boxColor'] as const) if (typeof c[k] === 'string' && HEX6.test(c[k]!)) caps[k] = c[k]
    if (typeof c.box === 'boolean') caps.box = c.box
    if (c.position === 'top' || c.position === 'middle' || c.position === 'bottom') caps.position = c.position
    if (Object.keys(caps).length) out.captions = caps
  }
  const rect = coverRect(ov.cover)
  if (rect) out.cover = { on: true, mode: 'solid', top: rect.top, height: rect.height }
  return Object.keys(out).length ? out : undefined
}

/** For an export the person opted into: the props with ONLY the sanitised viewing changes kept. */
export function keepViewerAdjustments<T extends { viewerOverride?: ViewerOverride }>(props: T): T {
  if (!props) return props
  const safe = sanitizeViewerOverrideForExport(props.viewerOverride)
  const { viewerOverride: _any, ...rest } = props
  return (safe ? { ...rest, viewerOverride: safe } : rest) as T
}
