/**
 * A true stroke around text: an SVG copy of the text lines UNDER the real text, stroked with round joins (`stroke-linejoin: round`).
 *
 * Why SVG and not `-webkit-text-stroke`: the live browser draws HTML text-stroke with small miter spikes and the web renderer (export) draws them as long
 * spikes on letters such as "W", "k", "y", "N" (measured in docs/remotion-upgrade/evidence/ui3/stroke). SVG text with `stroke-linejoin: round` is drawn
 * identically by the browser and by the export. Why under the text: the opaque glyph (solid or gradient) covers the inner half of the stroke, so only
 * the outer ring `outline.width` em wide shows, and the gradient/solid fill is never touched by the stroke. The drop shadow also lives on this copy (a
 * `filter` on the SVG), so it is the shadow of the outlined letters.
 *
 * Used only where the lines are drawn as plain nowrap rows (the measured layout's own lines), left-to-right, not justified and without per-word or
 * per-character entrance (see `strokeUnderlayEligible`); everything else keeps the ring of hard text-shadows (`outlineUnderlayCss`).
 */
import React from 'react'
import { textLayoutEpoch } from './textLayout'
import { strokeUnderlayShadowFilter, type LayerTypography } from './textTypography'

export function strokeUnderlayEligible(o: { typography: LayerTypography | undefined; lines: readonly string[] | null | undefined; align: string; rtl: boolean; mixed: boolean; wordMode: boolean; unitMode: boolean }): boolean {
  return Boolean(o.typography?.outline && o.lines && o.lines.length > 0 && o.align !== 'justify' && !o.rtl && !o.mixed && !o.wordMode && !o.unitMode)
}

const metricCache = new Map<string, { asc: number; desc: number }>()
let metricEpoch = -1
let scratch: CanvasRenderingContext2D | null | undefined

/** Font ascent and descent in em (the font's own, which a CSS line box centres), or a typical pair where there is no canvas. */
function fontEm(font: string, sizePx: number): { asc: number; desc: number } {
  if (metricEpoch !== textLayoutEpoch()) { metricCache.clear(); metricEpoch = textLayoutEpoch() }
  const hit = metricCache.get(font)
  if (hit) return hit
  let out = { asc: 0.95, desc: 0.25 }
  if (typeof document !== 'undefined') {
    if (scratch === undefined) { try { scratch = document.createElement('canvas').getContext('2d') } catch { scratch = null } }
    if (scratch) {
      scratch.font = font
      const m = scratch.measureText('Hg')
      if (Number.isFinite(m.fontBoundingBoxAscent) && Number.isFinite(m.fontBoundingBoxDescent) && m.fontBoundingBoxAscent + m.fontBoundingBoxDescent > 0) out = { asc: m.fontBoundingBoxAscent / sizePx, desc: m.fontBoundingBoxDescent / sizePx }
    }
  }
  metricCache.set(font, out)
  return out
}

export const OutlineStrokeUnderlay: React.FC<{
  typography: LayerTypography
  fontSizePx: number
  /** Width of the text block (the measured layout's own), px in the units the text is drawn in. */
  widthPx: number
  /** The style the text block is drawn with (the same object the real text uses), so position, width, alignment, font and rotation are identical. */
  hostStyle: React.CSSProperties
  lines: readonly string[]
  /** Sizes the host exactly like the real text does (an invisible copy of it). */
  children: React.ReactNode
  defaultShadow: string
}> = ({ typography, fontSizePx, widthPx, hostStyle, lines, children, defaultShadow }) => {
  const o = typography.outline
  if (!o) return null
  const lineH = (typeof hostStyle.lineHeight === 'number' ? hostStyle.lineHeight : Number(hostStyle.lineHeight) || 1.2) * fontSizePx
  const weight = hostStyle.fontWeight ?? 400
  const font = `${hostStyle.fontStyle === 'italic' ? 'italic ' : ''}${weight} ${fontSizePx}px ${hostStyle.fontFamily ?? 'sans-serif'}`
  const { asc, desc } = fontEm(font, fontSizePx)
  const align = hostStyle.textAlign === 'center' ? 'center' : hostStyle.textAlign === 'right' || hostStyle.textAlign === 'end' ? 'right' : 'left'
  const x = align === 'center' ? widthPx / 2 : align === 'right' ? widthPx : 0
  const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'
  const baseline = (i: number) => i * lineH + (lineH - (asc + desc) * fontSizePx) / 2 + asc * fontSizePx
  // The web renderer draws an SVG as a standalone image: fonts are NOT inherited from the HTML around it, so every font property is set on the text itself.
  const fontCss: React.CSSProperties = { fontFamily: hostStyle.fontFamily, fontSize: fontSizePx, fontWeight: hostStyle.fontWeight, fontStyle: hostStyle.fontStyle, letterSpacing: hostStyle.letterSpacing }
  const filter = strokeUnderlayShadowFilter(typography, fontSizePx, defaultShadow)
  // The web renderer clips an SVG to its own box (it ignores `overflow: visible`), so the box is padded by everything drawn outside the lines:
  // the stroke, and the shadow's offset and blur.
  const sh = typography.shadow
  const reach = o.width * fontSizePx + (sh ? sh.distance * fontSizePx + sh.softness * fontSizePx : fontSizePx * 0.5) + 4
  const pad = Math.ceil(reach)
  const boxW = widthPx + 2 * pad
  const boxH = lines.length * lineH + 2 * pad
  return (
    <div aria-hidden="true" data-testid="text-outline-underlay" data-outline-kind="svg-stroke" style={{ position: 'absolute', left: 0, top: 0, width: '100%', pointerEvents: 'none' }}>
      <div style={{ position: 'relative', ...hostStyle, width: widthPx, color: 'transparent', WebkitTextFillColor: 'transparent', backgroundImage: 'none', textShadow: 'none', filter: hostStyle.filter && String(hostStyle.filter).startsWith('blur') ? hostStyle.filter : 'none', pointerEvents: 'none' }}>
        {children}
        <svg width={boxW} height={boxH} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible', ...(filter ? { filter } : {}) }}>
          {lines.map((line, i) => (
            <text key={i} x={x + pad} y={baseline(i) + pad} textAnchor={anchor} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...fontCss }}>{line || ' '}</text>
          ))}
        </svg>
      </div>
    </div>
  )
}
