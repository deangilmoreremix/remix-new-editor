/**
 * Adapter for the upstream `lower-third-glass-card` template.
 *
 * Upstream: `src/components/lower-third-glass-card/LowerThirdGlassCard.tsx`
 * (MIT, © 2026 Trimora Inc. / RenderComp).
 *
 * The upstream anchors the glass card to the bottom-left of the *composition*
 * and draws both text lines with `whiteSpace: "nowrap"`, which is not
 * overridable through props. A long business name or offer would therefore
 * run off the card and off the canvas, so the adapter truncates the strings
 * it passes (≈ 28 characters for the name, ≈ 40 for the title).
 *
 * The card body's fill is a hardcoded translucent white gradient — NOT the
 * `backgroundColor` prop — so the frosted-glass look survives; the
 * `backgroundColor` prop is the canvas fill and is forced to `transparent`.
 */

import React from 'react'
import { LowerThirdGlassCard } from '../_upstream/lower-third-glass-card/LowerThirdGlassCard'
import {
  DesignStage,
  TRANSPARENT,
  pickColor,
  slotValue,
  truncateText,
  type DesignAdapterProps,
} from './shared'

/** `whiteSpace: "nowrap"` means the text must be cut to fit the card. */
const MAX_NAME_LENGTH = 28
const MAX_TITLE_LENGTH = 40

/**
 * The upstream sizes the card by the composition WIDTH (0.42) but its text by the composition HEIGHT (0.058 / 0.026), so in a portrait frame
 * the same 28 characters are far wider than the frame and the name was cut off at the design box (measured: "Smith & Sons Plur" in 9:16).
 * The limits therefore follow what fits between the card's left edge and the right edge of the frame at the upstream's own font sizes
 * (average glyph ≈ 0.6 em, left edge 0.06 w + the card's padding), never more than the original 28 / 40.
 */
export function lowerThirdTextLimits(width: number, height: number): { name: number; title: number } {
  const avail = Math.max(1, width * 0.85)
  const fit = (fontFactor: number, cap: number) => Math.max(8, Math.min(cap, Math.floor(avail / (0.6 * fontFactor * Math.max(1, height)))))
  return { name: fit(0.058, MAX_NAME_LENGTH), title: fit(0.026, MAX_TITLE_LENGTH) }
}

export const LowerThirdDesign: React.FC<DesignAdapterProps> = (props) => {
  const limits = lowerThirdTextLimits(props.width, props.height)
  const name = truncateText(
    slotValue(props, 'businessName') || slotValue(props, 'offer'),
    limits.name,
  )
  const title = truncateText(slotValue(props, 'offer'), limits.title)

  return (
    <DesignStage designId="lower-third" props={props}>
      <LowerThirdGlassCard
        backgroundColor={TRANSPARENT}
        accentColor={pickColor([props.colors?.accent, props.colors?.primary], '#06b6d4')}
        textColor={pickColor([props.color, props.colors?.text])}
        nameText={name}
        titleText={title}
      />
    </DesignStage>
  )
}

export default LowerThirdDesign
