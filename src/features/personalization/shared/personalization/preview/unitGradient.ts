/**
 * Gradient text that animates per unit (character / word / line stagger).
 *
 * The block's `background-clip: text` gradient does not paint into `display: inline-block` units in the browser (they are painted atomically, outside
 * the clip), so the live preview showed nothing while the exporter (which paints the gradient itself) was right. Each unit therefore carries its own
 * slice: the same gradient, sized like the block's gradient box and shifted by where the unit sits in the measured row, clipped to its own glyphs.
 */
import type React from 'react'
import { gradientOverflowCss } from './textTypography'
import { unitWidth } from './OutlineStrokeUnderlay'

export interface UnitGradientInput {
  /** `linear-gradient(...)` exactly as the block uses it. */
  image: string
  host: React.CSSProperties
  fontSizePx: number
  lineHeightPx: number
  /** Width of the text block in px (the measured layout's own). */
  blockWidthPx: number
  rowCount: number
  align: 'left' | 'center' | 'right'
  rtl: boolean
  /** Gradient box when the block is wider than its glyphs (same numbers `typographyCss` gives the block). */
  ink?: { offsetLeftPx: number; widthPx: number; heightPx: number; scale?: number }
}

export function makeUnitGradient(o: UnitGradientInput): (rowIndex: number, unit: string, before: string, row: string) => React.CSSProperties {
  const k = o.ink?.scale ?? 1
  const gw = o.ink ? o.ink.widthPx * k : o.blockWidthPx
  const gh = o.ink ? o.ink.heightPx * k : o.rowCount * o.lineHeightPx
  const gx = o.ink ? o.ink.offsetLeftPx * k : 0
  const width = (t: string) => unitWidth(t, o.host, o.fontSizePx)
  return (rowIndex, unit, before, row) => {
    const rowW = width(row)
    const rowLeft = o.align === 'center' ? (o.blockWidthPx - rowW) / 2 : o.align === 'right' ? o.blockWidthPx - rowW : 0
    const ux = o.rtl ? rowLeft + rowW - width(before) - width(unit) : rowLeft + width(before)
    const uy = rowIndex * o.lineHeightPx
    return {
      backgroundImage: o.image,
      backgroundRepeat: 'no-repeat',
      backgroundSize: `${gw.toFixed(2)}px ${gh.toFixed(2)}px`,
      backgroundPosition: `${(gx - ux).toFixed(2)}px ${(-uy).toFixed(2)}px`,
      WebkitBackgroundClip: 'text',
      backgroundClip: 'text',
      WebkitTextFillColor: 'transparent',
      color: 'transparent',
      ...(gradientOverflowCss(o.fontSizePx) as React.CSSProperties),
    }
  }
}
