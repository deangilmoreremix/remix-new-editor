/**
 * Adapter for the upstream `rve-popping-text` template.
 *
 * Upstream: `templates/popping-text.tsx`
 * (remotion-templates, MIT — React Video Editor, no named copyright holder).
 *
 * The upstream splits one string into characters and pops each one in (a
 * scale and a fade, staggered by seven frames per character). Each character
 * takes the next colour of a three-entry palette (`i % colors.length`), so
 * the adapter keeps THREE entries — a dark, a mid and a light shade of the
 * brand primary — and the rotation looks exactly like the upstream's.
 *
 * The upstream's type size is `8rem` and its family is `Impact`, neither of
 * which is canvas-relative, so the adapter passes a canvas-relative px size
 * and the bundled deterministic family instead (contract additions C9 and
 * C11).
 */

import React from 'react'
import { PoppingText } from '../_upstream/rve-popping-text/PoppingText'
import { DESIGN_FONT_STACK } from './fonts'
import { darkenColor, pickColor, slotText, truncateText, type DesignAdapterProps } from './shared'
import { RveDesignStage, lightenColor, rveFontSizePx } from './rveSharedDesign'

/**
 * The headline's size, as a fraction of the composition's short edge.
 *
 * The upstream's own value is `8rem` (128 px at the document's default root
 * font size) — `rem` is not canvas-relative, so the adapter passes a px
 * value instead (contract addition C9).
 */
const FONT_SIZE_RATIO = 0.13

/**
 * The hard character ceiling.
 *
 * The upstream staggers the characters by seven frames each, so a long
 * headline is still animating after two seconds. The real limit is the
 * composition width — `rveMaxChars` applies it.
 */
const MAX_HEADLINE_LENGTH = 12

/**
 * One glyph's advance, in em, as the upstream lays it out: the bold (900) letter itself (about 0.68 em for the bundled face), the
 * `0.05em` letter spacing and the `0 0.1em` margin on each side. `rveMaxChars` assumes 0.62 em per character and ignores the margins and
 * the spacing, so a ten-letter headline was drawn about 40 % wider than the frame in portrait and square frames and its first and last
 * letters were cut off (template audit: `rve-popping-text` 9:16, 1:1, 4:5). The row never wraps (one flex line), so the font is shrunk
 * until the whole row fits in 90 % of the width.
 */
export const POPPING_ADVANCE_EM = 0.68 + 0.05 + 0.2
const ROW_WIDTH_SHARE = 0.9

/** How far the palette's dark and light entries sit from the brand primary. */
const PALETTE_DARKEN_FACTOR = 0.45
const PALETTE_LIGHTEN_FACTOR = 0.45

/** The design size, reduced only as far as needed for `chars` glyphs to fit on one line of a `width` px frame. */
export function poppingFontSizePx(width: number, designSizePx: number, chars: number): number {
  const fit = Math.floor((width * ROW_WIDTH_SHARE) / (Math.max(1, chars) * POPPING_ADVANCE_EM))
  return Math.max(8, Math.min(designSizePx, fit))
}

export const RvePoppingTextDesign: React.FC<DesignAdapterProps> = (props) => {
  const text = truncateText(slotText(props, 'headline', ['offer', 'businessName']), MAX_HEADLINE_LENGTH)
  const fontSizePx = poppingFontSizePx(props.width, rveFontSizePx(props, FONT_SIZE_RATIO), text.length)

  const primary = pickColor([props.colors?.primary], '#1e3a8a')

  // Three entries, in the upstream's dark → mid → light order, so the
  // per-character rotation reads the same way the upstream's does.
  const palette = [
    darkenColor(primary, PALETTE_DARKEN_FACTOR),
    primary,
    lightenColor(primary, PALETTE_LIGHTEN_FACTOR),
  ]

  return (
    <RveDesignStage designId="rve-popping-text" props={props}>
      <PoppingText
        text={text}
        colors={palette}
        outlineColor={pickColor([props.colors?.text], '#ffffff')}
        fontSize={`${fontSizePx}px`}
        fontFamily={DESIGN_FONT_STACK}
        letterSpacing="0.05em"
      />
    </RveDesignStage>
  )
}

export default RvePoppingTextDesign
