/**
 * Staggered text: each character (grapheme cluster), word or line enters on its own, a few frames after the previous one.
 *
 * Units are drawn as inline-blocks in the SAME line rows the layout engine measured (the caller passes the layout's own lines), so
 * the block keeps its box, wrapping and alignment; only each unit's opacity, offset and blur change. Spaces stay plain text. A
 * typewriter reveals units by opacity (the text is always laid out in full), so the box never grows as it "types".
 */
import React from 'react'
import { staggerPlan } from './motionPlan'
import { BlurGroupMark } from './TextOpacityGroup'
import { ExportGroupMarker } from '../templates/designs/webExportCompat/ExportGroupMarker'
import { analyzeRuns, breakParts, pieceStarts, realRuns, strokedParts, type BidiContext } from './OutlineStrokeUnderlay'
import { forcedKerningMargins, hostMeasure, readsLeftToRight, unitKerningMargins } from './unitKerning'
import { paragraphGapBefore } from './textLayout'
import { foldBlurPx, unitMotion, type LayerMotion, type MotionStagger } from './motionFx'

export interface MotionTextProps {
  /** The lines to draw. With `rows` each is drawn as its own nowrap row (the measured layout); otherwise they are inline in one flow. */
  lines: readonly string[]
  rows: boolean
  /** Paragraph spacing: line indexes that start a paragraph after the first and the gap before each (px). Rows only. */
  paragraphStarts?: readonly number[]
  paragraphGapPx?: number
  /** Justified text: each line of `lines` is a PARAGRAPH, drawn as its own block (natural wrapping and justification inside it) with the paragraph gap above all but the first. */
  blocks?: boolean
  mode: Exclude<MotionStagger, 'none'>
  frame: number
  startFrame: number
  fps: number
  motion: LayerMotion | undefined
  animation: string
  fontSizePx: number
  /** The block's own blur (`textRevealFor`), folded into every unit's blur (see `foldBlurPx`): the exporter keeps only the innermost filter. */
  revealBlurPx?: number
  /** Drawn only as a decoration (the outline underlay): no test ids, so measurements and tests see the text once. */
  decorative?: boolean
  /** The outline copy of the text (OutlineStrokeUnderlay, per-unit mode): draws that unit's stroke inside its own span, so it enters with the unit. */
  stroke?: (text: string, ctx?: BidiContext) => React.ReactNode
  /**
   * Gradient text: the style that paints this unit's own slice of the gradient (see `unitGradient.ts`). The browser's `background-clip: text` of the
   * block does not reach into inline-block units (they paint atomically), so without it staggered gradient text is invisible in the live preview.
   */
  /** Text with both directions: units are plain inline spans (no inline-block, so the browser's bidi ordering still sees one run) that fade, lift (`top`), travel (`left`) and blur (`filter`). */
  plain?: boolean
  /** With `plain` and a per-unit stroke: the text is cut into the same parts in the stroke copy and in the real text (see `breakParts`). */
  splitParts?: boolean
  /** The block's own text style: with it, units regain the kerning they lose as separate boxes (see `unitKerning.ts`). */
  host?: React.CSSProperties
  unitGradient?: (rowIndex: number, unit: string, before: string, row: string) => React.CSSProperties
}

/**
 * A plain inline span (text with both directions) cannot take a transform, but a RELATIVE offset moves it without one: `top` for lift, `left` for sideways
 * travel (physical, like the transform it replaces). Exported so the stroke copy (OutlineStrokeUnderlay) rounds the very same numbers.
 */
export function plainOffsets(m: { translateX: number; translateY: number }): { top?: number; left?: number } {
  const r = (v: number) => Math.round(v * 100) / 100
  return { ...(Math.abs(m.translateY) >= 0.01 ? { top: r(m.translateY) } : {}), ...(Math.abs(m.translateX) >= 0.01 ? { left: r(m.translateX) } : {}) }
}

/** Is every character of this unit drawn inside a left-to-right run (`RunAnalysis.ltr`)? */
function ltrOnly(ltr: boolean[] | undefined, at: number, text: string): boolean {
  if (!ltr) return false
  const n = [...text].filter((c) => !/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(c)).length
  if (n === 0) return false
  for (let k = 0; k < n; k++) if (!ltr[at + k]) return false
  return true
}

export function MotionText({ lines, rows, paragraphStarts, paragraphGapPx, blocks, mode, frame, startFrame, fps, motion, animation, fontSizePx, revealBlurPx = 0, decorative, stroke, unitGradient, plain, splitParts, host }: MotionTextProps): React.JSX.Element {
  const plan = staggerPlan(lines, mode)
  // Mixed text: each unit's stroke text carries the bidi context of its neighbours (see `bidiContext`).
  const flat = plain && splitParts ? plan.lines.flatMap((l) => l.units.filter((x) => !x.space).flatMap((x) => breakParts(x.text))) : []
  let flatAt = 0
  // What the exporter draws differently in the real text of a right-to-left paragraph (see `realRuns`), decided once for the whole text.
  const unitTexts = plan.lines.flatMap((l) => l.units.filter((x) => !x.space).map((x) => x.text))
  // The whole paragraph, white space included (the rows are lines of one text): neutrals and numbers are decided from the words around them.
  const fullAnalysis = analyzeRuns(plan.lines.map((l) => l.units.map((x) => x.text).join('')).join(' '))
  // Every unit is a box of its own, so the per-character `direction: ltr` spans of `realRuns` are not written here (they would nest inside the unit and its stroke copy); a unit made only of such characters gets the direction itself.
  const analysis = fullAnalysis.ltr ? { ...fullAnalysis, ltr: undefined } : fullAnalysis
  const unitStarts = pieceStarts(unitTexts)
  let unitAt = 0
  const renderLine = (units: (typeof plan.lines)[number]['units'], rowIndex = 0) => {
    const row = units.map((x) => x.text).join('')
    let before = ''
    // A wrapped row starts with the forced direction still open from the rows before it (plain inline units only: an atomic box cannot be reordered by it).
    const measure = hostMeasure(host, fontSizePx)
    // Boxes of their own: kerning at each unit's left edge. Plain inline units keep it by themselves, except inside a forced-direction run (see `forcedKerningMargins`).
    const rowFirst = unitAt
    const nonSpace = units.filter((x) => !x.space).map((x) => x.text)
    const kern = !measure ? null : plain ? (analysis.forced ? forcedKerningMargins(units, (n) => { const at = unitStarts[rowFirst + n] ?? -1; const t = nonSpace[n]; return /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u.test(t) || analysis.unspaced[at] ? null : analysis.forced?.[at] }, measure) : null) : unitKerningMargins(units, measure)
    const carried = plain ? analysis.open?.[unitStarts[unitAt] ?? -1] : undefined
    const cells = units.map((u, i) => {
      const prefix = before
      before += u.text
      if (u.space) return <React.Fragment key={i}>{u.text}</React.Fragment>
      const at = unitStarts[unitAt++] ?? 0
      const partsAt = flatAt
      if (plain && splitParts) flatAt += breakParts(u.text).length
      const um = unitMotion(u.index, plan.count, frame, startFrame, fps, motion, animation, fontSizePx, mode)
      const m = revealBlurPx > 0.05 ? { ...um, blurPx: foldBlurPx(um.blurPx, revealBlurPx) } : um
      const transform = m.translateX || m.translateY ? `translate(${m.translateX}px, ${m.translateY}px)` : undefined
      // Mixed text: a plain inline span (no atomic box, so the bidi order is kept). It fades and lifts with `top` (a relative offset moves it without
      // a transform, which an inline box cannot take); blur and sideways travel are not drawn on it.
      if (plain) {
        const off = plainOffsets(m)
        // A unit made only of numbers and separators in a right-to-left paragraph: drawn one character at a time like the plain text (the exporter's canvas advance of the whole token is narrower than the browser's box, so a long number drifts).
        const ltrUnit = host?.direction === 'rtl' && !splitParts && ltrOnly(fullAnalysis.ltr, at, u.text)
        return <span key={i} data-testid={decorative ? undefined : 'motion-unit'} style={{ opacity: m.opacity, whiteSpace: 'pre', ...(kern?.[i] ? { marginLeft: kern[i] } : {}), ...(host?.direction === 'rtl' && (readsLeftToRight(u.text, analysis.forced?.[at]) || ltrOnly(fullAnalysis.ltr, at, u.text)) ? { direction: 'ltr' as const } : {}), ...(off.top !== undefined || off.left !== undefined ? { position: 'relative' as const, ...off } : stroke ? { position: 'relative' as const } : {}), ...(m.blurPx > 0.05 ? { filter: `blur(${m.blurPx}px)` } : {}) }}><BlurGroupMark blurPx={m.blurPx} />{m.opacity < 1 ? <ExportGroupMarker /> : null}{splitParts ? strokedParts(u.text, stroke, flat, partsAt) : <>{stroke ? stroke(u.text) : null}{realRuns(u.text, at, ltrUnit ? fullAnalysis : analysis)}</>}</span>
      }
      const gradient = unitGradient && !decorative && rows ? unitGradient(rowIndex, u.text, prefix, row) : null
      return (
        <span
          key={i}
          data-testid={decorative ? undefined : 'motion-unit'}
          style={{ display: 'inline-block', whiteSpace: 'pre', opacity: m.opacity, transform, filter: m.blurPx > 0.05 ? `blur(${m.blurPx}px)` : undefined, ...(kern?.[i] ? { marginLeft: kern[i] } : {}), ...(stroke ? { position: 'relative' as const } : {}) }}
        >
          <BlurGroupMark blurPx={m.blurPx} />{m.opacity < 1 ? <ExportGroupMarker /> : null}
          {stroke ? stroke(u.text) : null}
          {/* The unit's gradient sits on an INNER span: the exporter ignores the opacity of an element that is itself clipped to a gradient, so the fade stays on the outer one. */}
          {gradient ? <span style={{ display: 'inline-block', whiteSpace: 'pre', ...gradient }}>{realRuns(u.text, at, analysis)}</span> : realRuns(u.text, at, analysis)}
        </span>
      )
    })
    return carried ? <>{carried}{cells}</> : cells
  }
  if (rows) {
    return (
      <>
        {plan.lines.map((l, li) => (
          <div key={li} data-testid={decorative ? undefined : 'text-line'} style={{ whiteSpace: 'nowrap', ...(paragraphGapBefore(paragraphStarts, paragraphGapPx, li) ? { marginTop: paragraphGapBefore(paragraphStarts, paragraphGapPx, li) } : {}) }}>
            {l.units.length ? renderLine(l.units) : ' '}
          </div>
        ))}
      </>
    )
  }
  if (blocks) {
    return (
      <>
        {plan.lines.map((l, li) => (
          <div key={li} data-testid={decorative ? undefined : 'text-paragraph'} style={li > 0 && paragraphGapPx ? { marginTop: paragraphGapPx } : undefined}>
            {l.units.length ? renderLine(l.units) : '\u00A0'}
          </div>
        ))}
      </>
    )
  }
  return <>{plan.lines.map((l, li) => <React.Fragment key={li}>{renderLine(l.units)}</React.Fragment>)}</>
}
