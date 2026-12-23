/**
 * Staggered text: each character (grapheme cluster), word or line enters on its own, a few frames after the previous one.
 *
 * Units are drawn as inline-blocks in the SAME line rows the layout engine measured (the caller passes the layout's own lines), so
 * the block keeps its box, wrapping and alignment; only each unit's opacity, offset and blur change. Spaces stay plain text. A
 * typewriter reveals units by opacity (the text is always laid out in full), so the box never grows as it "types".
 */
import React from 'react'
import { staggerPlan } from './motionPlan'
import { unitMotion, type LayerMotion, type MotionStagger } from './motionFx'

export interface MotionTextProps {
  /** The lines to draw. With `rows` each is drawn as its own nowrap row (the measured layout); otherwise they are inline in one flow. */
  lines: readonly string[]
  rows: boolean
  mode: Exclude<MotionStagger, 'none'>
  frame: number
  startFrame: number
  fps: number
  motion: LayerMotion | undefined
  animation: string
  fontSizePx: number
  /** Drawn only as a decoration (the outline underlay): no test ids, so measurements and tests see the text once. */
  decorative?: boolean
  /** The outline copy of the text (OutlineStrokeUnderlay, per-unit mode): draws that unit's stroke inside its own span, so it enters with the unit. */
  stroke?: (text: string) => React.ReactNode
  /**
   * Gradient text: the style that paints this unit's own slice of the gradient (see `unitGradient.ts`). The browser's `background-clip: text` of the
   * block does not reach into inline-block units (they paint atomically), so without it staggered gradient text is invisible in the live preview.
   */
  /** Text with both directions: units are plain inline spans that only fade (no inline-block, lift or blur), so the browser's bidi ordering still sees one run. */
  plain?: boolean
  unitGradient?: (rowIndex: number, unit: string, before: string, row: string) => React.CSSProperties
}

export function MotionText({ lines, rows, mode, frame, startFrame, fps, motion, animation, fontSizePx, decorative, stroke, unitGradient, plain }: MotionTextProps): React.JSX.Element {
  const plan = staggerPlan(lines, mode)
  const renderLine = (units: (typeof plan.lines)[number]['units'], rowIndex = 0) => {
    const row = units.map((x) => x.text).join('')
    let before = ''
    return units.map((u, i) => {
      const prefix = before
      before += u.text
      if (u.space) return <React.Fragment key={i}>{u.text}</React.Fragment>
      const m = unitMotion(u.index, plan.count, frame, startFrame, fps, motion, animation, fontSizePx, mode)
      const transform = m.translateX || m.translateY ? `translate(${m.translateX}px, ${m.translateY}px)` : undefined
      // Mixed text: a plain inline span (no atomic box, so the bidi order is kept). It fades and lifts with `top` (a relative offset moves it without
      // a transform, which an inline box cannot take); blur and sideways travel are not drawn on it.
      if (plain) return <span key={i} data-testid={decorative ? undefined : 'motion-unit'} style={{ opacity: m.opacity, whiteSpace: 'pre', ...(Math.abs(m.translateY) >= 0.01 ? { position: 'relative' as const, top: Math.round(m.translateY * 100) / 100 } : stroke ? { position: 'relative' as const } : {}) }}>{stroke ? stroke(u.text) : null}{u.text}</span>
      const gradient = unitGradient && !decorative && rows ? unitGradient(rowIndex, u.text, prefix, row) : null
      return (
        <span
          key={i}
          data-testid={decorative ? undefined : 'motion-unit'}
          style={{ display: 'inline-block', whiteSpace: 'pre', opacity: m.opacity, transform, filter: m.blurPx > 0.05 ? `blur(${m.blurPx}px)` : undefined, ...(stroke ? { position: 'relative' as const } : {}) }}
        >
          {stroke ? stroke(u.text) : null}
          {/* The unit's gradient sits on an INNER span: the exporter ignores the opacity of an element that is itself clipped to a gradient, so the fade stays on the outer one. */}
          {gradient ? <span style={{ display: 'inline-block', whiteSpace: 'pre', ...gradient }}>{u.text}</span> : u.text}
        </span>
      )
    })
  }
  if (rows) {
    return (
      <>
        {plan.lines.map((l, li) => (
          <div key={li} data-testid={decorative ? undefined : 'text-line'} style={{ whiteSpace: 'nowrap' }}>
            {l.units.length ? renderLine(l.units) : ' '}
          </div>
        ))}
      </>
    )
  }
  return <>{plan.lines.map((l, li) => <React.Fragment key={li}>{renderLine(l.units)}</React.Fragment>)}</>
}
