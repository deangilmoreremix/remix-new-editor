/**
 * Viewing-only adjustments for the personalization preview (Improve Picture, caption controls).
 *
 * Rule: these exist ONLY on the Player a viewer is looking at. They are never part of the saved settings and never reach
 * the export: `stripViewerOverride` is applied at the single entry of the browser export, and the override is only ever put
 * into the inputProps that PersonalizationPlayer hands to its own <Player>.
 */
import type { CaptionStyle } from './captions'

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

export interface ViewerOverride {
  /** A CSS `filter` for the VIDEO layer only (never overlays, logo or captions). Added on top of the project's own look. */
  pictureCss?: string
  captions?: ViewerCaptionOverride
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
