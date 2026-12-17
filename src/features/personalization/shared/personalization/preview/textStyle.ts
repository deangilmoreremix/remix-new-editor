import type React from 'react'
import { fontStackById } from './presets'
import { rotateCss } from './rotation'
import { CTA_PAD_X_EM, CTA_PAD_Y_EM, ROLE_TEXT_METRICS, isRtlText, resolvePhysicalAlign } from './textLayout'
import { anchorH, effectiveLetterSpacingEm, effectiveLineHeight, typographyCss, type LayerTypography } from './textTypography'
import type { PreviewLayer } from './types'

/**
 * One source of truth for how overlay text LOOKS, used by the Remotion
 * composition (what the customer sees and exports) and by the editor stage
 * (what they drag around), so the two can never drift apart.
 *
 * Geometry (box position and size) stays in `toBox`; this file is styling only.
 */

export type TextStyleKind = Extract<PreviewLayer['kind'], 'businessName' | 'headline' | 'tagline' | 'offer' | 'cta'>

/**
 * Soft two-layer shadow: a wide glow for separation from busy footage and a
 * tight edge so letters stay crisp. Kept as plain CSS `text-shadow` (the
 * subset the browser-based web renderer supports); remove it here and both
 * the preview and the export lose it together.
 */
export const TEXT_SHADOW = '0 2px 14px rgba(0,0,0,.55), 0 1px 2px rgba(0,0,0,.6)'
export const PILL_SHADOW = '0 6px 18px rgba(0,0,0,.35)'

interface RoleStyle {
  fontWeight: number
  lineHeight: number
  letterSpacing: string
}

/** Weight, line height and tracking come from `textLayout.ts`, the same numbers layout measures with, so drawing and measuring cannot drift. */
const ROLE_STYLE: Record<TextStyleKind, RoleStyle> = Object.fromEntries(
  (Object.keys(ROLE_TEXT_METRICS) as TextStyleKind[]).map((kind) => {
    const m = ROLE_TEXT_METRICS[kind]
    return [kind, { fontWeight: m.fontWeight, lineHeight: m.lineHeight, letterSpacing: `${m.letterSpacingEm}em` }]
  }),
) as Record<TextStyleKind, RoleStyle>

/** The weight a text role is drawn at when the brand sets none. */
export const roleFontWeight = (kind: TextStyleKind): number => ROLE_STYLE[kind].fontWeight

export function isTextStyleKind(kind: PreviewLayer['kind']): kind is TextStyleKind {
  return kind in ROLE_STYLE
}

export type TextAlign = 'left' | 'center' | 'right' | 'justify'

/** Anchors at or left of this are an intentional left-margin column, not a centered column. */
export const LEFT_COLUMN_MAX_X = 0.15

/**
 * Text is centered in its box, but a box the safe-area clamp pushed against the
 * left margin (a left-column layout, anchor x <= LEFT_COLUMN_MAX_X) would then leave
 * every line starting at a different x. Such text is left-aligned so the column shares
 * one edge. A centered column (e.g. anchored at x = .3) stays centered even when its
 * wide box is nudged by the margin, so its lines stay centered on one another.
 */
export function textAlignFor(
  layer: { x: number; textAlign?: import('./textLayout').HorizontalAlign; typography?: { anchor?: import('./textTypography').TextAnchor } },
  box: { leftPx: number; widthPx: number },
  compW: number,
  drawnText = '',
): TextAlign {
  // An explicit choice always wins; start/end follow the text's own direction (Arabic and Hebrew start on the right).
  if (layer.textAlign) return resolvePhysicalAlign(layer.textAlign, isRtlText(drawnText))
  // A left/right anchor pins that edge of the text to x, so the text reads from that edge unless the customer chose otherwise.
  const pinned = anchorH(layer.typography?.anchor)
  if (pinned !== 'center') return pinned
  if (layer.x > LEFT_COLUMN_MAX_X) return 'center'
  const unclampedLeft = Math.round(layer.x * compW - box.widthPx / 2)
  return box.leftPx > unclampedLeft ? 'left' : 'center'
}

/**
 * `toBox` sizes a text box from a per-character estimate (0.55 em) capped at 90% of the frame.
 * When the box is NOT capped, the text was expected to fit on one line, and real text can be a
 * few percent wider than the estimate (capital-heavy strings measure ~0.56 em/char), which
 * would wrap the last word. Such text is kept on one line instead.
 */
export function isSingleLineBox(widthPx: number, compW: number): boolean {
  return widthPx < compW * 0.9 - 1
}

/** Style for a plain text layer (headline, tagline, business name, offer). */
export function layerTextStyle(
  kind: TextStyleKind,
  opts: { fontSizePx: number; color: string; fontFamily?: string; fontWeight?: number; fontStyle?: 'normal' | 'italic'; align?: TextAlign; singleLine?: boolean; rotation?: number; rtl?: boolean; typography?: LayerTypography; /** The outline and shadow are drawn by `OutlineStrokeUnderlay` under the text (true stroke), so the text itself carries neither. */ strokeUnderlay?: boolean; /** Glyph extent for a gradient fill (px, in the units the text is drawn in) when the element is wider than its text. */ ink?: { offsetLeftPx: number; widthPx: number; heightPx: number; scale?: number } },
): React.CSSProperties {
  const role = ROLE_STYLE[kind]
  const align = opts.align ?? 'center'
  // Single-line text takes its real width and stays centered on the box center (or pinned left),
  // so an estimate that is a few px short can never wrap it or push it off-center.
  const single: React.CSSProperties = opts.singleLine
    ? {
        whiteSpace: 'nowrap',
        width: 'max-content',
        ...(align === 'center' ? { position: 'relative', left: '50%' } : align === 'right' ? { position: 'relative', left: '100%' } : {}),
      }
    : { width: '100%' }
  // One transform: placement first (single-line text centered or pinned right on the box), then the layer's rotation about the text's own center.
  const placeX = opts.singleLine ? (align === 'center' ? 'translateX(-50%)' : align === 'right' ? 'translateX(-100%)' : '') : ''
  const transform = [placeX, rotateCss(opts.rotation)].filter(Boolean).join(' ')
  return {
    fontFamily: fontStackById(opts.fontFamily),
    color: opts.color,
    fontSize: opts.fontSizePx,
    fontWeight: opts.fontWeight ?? role.fontWeight,
    ...(opts.fontStyle === 'italic' ? { fontStyle: 'italic' as const } : {}),
    lineHeight: effectiveLineHeight(role.lineHeight, opts.typography),
    letterSpacing: `${effectiveLetterSpacingEm(ROLE_TEXT_METRICS[kind].letterSpacingEm, opts.typography)}em`,
    textAlign: align === 'justify' && opts.singleLine ? 'left' : align,
    // Right-to-left text (Arabic, Hebrew): without this the per-word entrance spans, each an inline-block, are laid out left to right.
    ...(opts.rtl ? { direction: 'rtl' as const } : {}),
    ...single,
    // Only break a word that cannot fit on a line by itself.
    overflowWrap: 'break-word',
    // Even line lengths for wrapped headlines. Ignored where unsupported.
    textWrap: 'balance',
    textShadow: TEXT_SHADOW,
    ...(transform ? { transform, transformOrigin: 'center center' } : {}),
    // Opacity, outline, shadow and gradient. Comes last so a customer's shadow replaces the default one.
    ...(opts.typography ? (typographyCss(opts.typography, opts.fontSizePx, TEXT_SHADOW, opts.singleLine ? undefined : opts.ink, opts.strokeUnderlay) as React.CSSProperties) : {}),
  }
}

/** Pixel box of a text layer in the space the caller draws in. */
export interface RuleBox {
  leftPx: number
  topPx: number
  widthPx: number
  heightPx: number
}

/**
 * Decorative accent under (or beside) a headline. Purely visual: it is not
 * part of any layer's geometry, so placement and collision checks are
 * unaffected. Centered layouts get a short rule underneath; the `lower-third`
 * animation gets a vertical bar on the left edge of the text.
 * Returns null for every other kind.
 */
export function accentRuleStyle(
  kind: PreviewLayer['kind'],
  animation: PreviewLayer['animation'],
  box: RuleBox,
  compW: number,
  compH: number,
  color: string,
  align: TextAlign = 'center',
  rotation?: number,
): React.CSSProperties | null {
  if (kind !== 'headline' || box.widthPx <= 0 || box.heightPx <= 0) return null
  const thickness = Math.max(3, Math.round(compH * 0.006))
  const base: React.CSSProperties = {
    position: 'absolute',
    background: color,
    borderRadius: thickness / 2,
    boxShadow: '0 1px 6px rgba(0,0,0,.35)',
    pointerEvents: 'none',
  }
  let placed: React.CSSProperties
  if (animation === 'lower-third') {
    const gap = Math.round(compH * 0.015)
    placed = { ...base, left: Math.max(0, box.leftPx - gap - thickness), top: box.topPx, width: thickness, height: box.heightPx }
  } else {
    const width = Math.round(Math.min(box.widthPx * 0.35, compW * 0.12))
    placed = {
      ...base,
      left: align === 'left' || align === 'justify' ? Math.round(box.leftPx) : align === 'right' ? Math.round(box.leftPx + box.widthPx - width) : Math.round(box.leftPx + box.widthPx / 2 - width / 2),
      top: Math.round(box.topPx + box.heightPx + compH * 0.012),
      width,
      height: thickness,
    }
  }
  // A rotated headline carries its rule with it: rotate the rule about the TEXT's center, not its own.
  const turn = rotateCss(rotation)
  if (!turn) return placed
  const originX = box.leftPx + box.widthPx / 2 - (placed.left as number)
  const originY = box.topPx + box.heightPx / 2 - (placed.top as number)
  return { ...placed, transform: turn, transformOrigin: `${originX}px ${originY}px` }
}

/** Mixes a hex color toward black by `amount` (0..1). Null for non-hex input. */
export function darkenHex(color: string, amount: number): string | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec((color ?? '').trim())
  if (!m) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  const t = Math.min(1, Math.max(0, amount))
  const out = [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, '0'))
  return `#${out.join('')}`
}

/**
 * Mixes a hex color toward white by `amount` (0..1). Returns null for anything
 * that is not a plain hex color, so callers can fall back to the solid color.
 */
export function lightenHex(color: string, amount: number): string | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec((color ?? '').trim())
  if (!m) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  const t = Math.min(1, Math.max(0, amount))
  const out = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16)
    return Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')
  })
  return `#${out.join('')}`
}

/** Style for the call-to-action pill. `background` is the layer color; the label color is chosen by the caller. */
export function ctaPillStyle(opts: {
  fontSizePx: number
  background: string
  color: string
  fontFamily?: string
  fontWeight?: number
  fontStyle?: 'normal' | 'italic'
  rotation?: number
  typography?: LayerTypography
  /** The label's outline and shadow are drawn by a true-stroke SVG copy under the label (`StrokedCtaLabel`): the pill itself carries no text-shadow. */
  strokeLabel?: boolean
}): React.CSSProperties {
  const role = ROLE_STYLE.cta
  const lineHeight = effectiveLineHeight(role.lineHeight, opts.typography)
  // A top-lit gradient from a lighter shade to the exact layer color. It is opaque on
  // purpose: the browser exporter draws a gradient INSTEAD of the background color, so a
  // translucent highlight over a solid color would lose the color in exported videos.
  const lit = lightenHex(opts.background, 0.22)
  // Outline ring and custom shadow of the label (the pill is the background, so there is no box or gradient). Same ring/shadow CSS as text.
  const labelShadow = !(opts.strokeLabel && opts.typography?.outline) && opts.typography && (opts.typography.outline || opts.typography.shadow)
    ? String(typographyCss({ outline: opts.typography.outline, shadow: opts.typography.shadow }, opts.fontSizePx, 'none').textShadow ?? 'none')
    : 'none'
  return {
    background: lit ? `linear-gradient(to bottom, ${lit}, ${opts.background})` : opts.background,
    color: opts.color,
    padding: `${CTA_PAD_Y_EM}em ${CTA_PAD_X_EM}em`,
    textAlign: 'center',
    // Exactly half the pill's height (line-height 1.15em + 2 x 0.4em padding = 1.95em). A huge
    // radius like 999px is clamped by browsers but NOT by the browser exporter, which draws an ellipse.
    borderRadius: `${(lineHeight + 2 * CTA_PAD_Y_EM) / 2}em`,
    display: 'inline-block',
    // The box width is an estimate; never let the label wrap inside the pill.
    whiteSpace: 'nowrap',
    fontFamily: fontStackById(opts.fontFamily),
    fontSize: opts.fontSizePx,
    fontWeight: opts.fontWeight ?? role.fontWeight,
    ...(opts.fontStyle === 'italic' ? { fontStyle: 'italic' as const } : {}),
    lineHeight,
    letterSpacing: `${effectiveLetterSpacingEm(ROLE_TEXT_METRICS.cta.letterSpacingEm, opts.typography)}em`,
    boxShadow: PILL_SHADOW,
    ...(labelShadow !== 'none' ? { textShadow: labelShadow } : {}),
    ...(rotateCss(opts.rotation) ? { transform: rotateCss(opts.rotation), transformOrigin: 'center center' } : {}),
  }
}

/**
 * Background of the branded end card: the brand color with a gentle diagonal
 * lift (darker corner to lighter corner). Opaque linear-gradient only, so the
 * browser exporter draws it. Non-hex colors fall back to the plain color.
 */
export function endCardBackground(primary: string): string {
  const dark = darkenHex(primary, 0.28)
  const light = lightenHex(primary, 0.12)
  return dark && light ? `linear-gradient(155deg, ${dark} 0%, ${primary} 55%, ${light} 100%)` : primary
}
