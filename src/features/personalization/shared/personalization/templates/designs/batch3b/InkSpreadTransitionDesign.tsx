/**
 * Adapter for the upstream `ink-spread-transition` template.
 *
 * Upstream: `src/components/ink-spread-transition/InkSpreadTransition.tsx`
 * (MIT, © 2026 Trimora Inc. / RenderComp).
 *
 * Ink droplets (an SVG gooey filter chain) bleed across the "before" page in
 * the after-scene colour, then the after-scene label brushes in.
 *
 * WHY THE "AFTER" SIDE IS NOT TRANSPARENT: the ink IS painted in
 * `colorAfter`, and the after label is painted in `colorBefore`. A
 * transparent `colorAfter` would make the ink invisible (nothing would ever
 * cover the before page), and a transparent `colorBefore` would make the after
 * label invisible. So the adapter plays it as a branded two-card intro: a
 * brand-primary card with the business name is swallowed by ink in a deep
 * shade of the brand, the headline brushes in (in the primary), and the whole
 * card then dissolves into the customer's video (frames 70-84, layer ends at
 * 84).
 *
 * The labels are 220 px with wide letter spacing and wrap on word boundaries;
 * on a 1080 px wide canvas that leaves ~6 characters per line. On tall and
 * square canvases the label size is reduced (`labelFontSizeFor`) and up to
 * four lines are allowed, so the design also serves 1:1, 4:5 and 9:16; 16:9
 * keeps 220 px and two lines.
 */

import React from 'react'
import { InkSpreadTransition } from '../../_upstream/ink-spread-transition/InkSpreadTransition'
import { DesignStage, pickColor, slotText, slotValue, type DesignAdapterProps } from '../shared'
import { FadeOut, charsPerLine, ensureDark, fitWords, hex6, mix } from './shared'

export const INK_FADE_START = 70
export const INK_END_FRAME = 84
const LABEL_FONT_SIZE = 220

/** 220 px on wide frames; on frames that are not wider than 4:3 the label shrinks with the width so a business name stays readable. */
export function labelFontSizeFor(width: number, height: number): number {
  if (width >= height * 1.3) return LABEL_FONT_SIZE
  return Math.round(Math.min(LABEL_FONT_SIZE, width * 0.1))
}

export const InkSpreadTransitionDesign: React.FC<DesignAdapterProps> = (props) => {
  const primary = hex6(props.colors?.primary, '#f5f1e8')
  const ink = ensureDark(mix(hex6(pickColor([props.colors?.accent, props.colors?.primary]), '#1a1a1a'), '#000000', 0.7), 0.03)
  // The before label uses the widest spacing the after label animates from.
  const fontSize = labelFontSizeFor(props.width, props.height)
  const maxLines = props.height > props.width * 1.15 ? 4 : 2
  const beforePerLine = charsPerLine(props.width, fontSize, { letterSpacing: 16, safe: 0.8, advanceEm: 0.68 })
  const afterPerLine = charsPerLine(props.width, fontSize, { letterSpacing: 24, safe: 0.8, advanceEm: 0.68 })
  const before = fitWords(slotText(props, 'businessName', ['headline']), beforePerLine, maxLines)
  const after = fitWords(slotValue(props, 'headline') || slotValue(props, 'offer'), afterPerLine, maxLines)

  return (
    <DesignStage designId="ink-spread-transition" props={props}>
      <FadeOut from={INK_FADE_START} to={INK_END_FRAME}>
        <InkSpreadTransition
          colorBefore={primary}
          colorAfter={ink}
          labelBefore={before}
          labelAfter={after}
          textColor={pickColor([props.color, props.colors?.text], '#1a1a1a')}
          labelFontSize={fontSize}
        />
      </FadeOut>
    </DesignStage>
  )
}

export default InkSpreadTransitionDesign
