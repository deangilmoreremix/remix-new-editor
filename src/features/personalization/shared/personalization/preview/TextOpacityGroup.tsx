/**
 * Fades a text block (its ring outline, shadow, gradient and underlay) as ONE group.
 *
 * Why: the browser exporter fades every draw operation by itself (the glyphs, and each shadow of an outline ring), so text with an
 * outline or shadow and `opacity < 1` accumulated alpha and came out far brighter, with the ring showing through the letters, while the live
 * preview (which composites the element as a group) did not. The exporter does compose an element as a group when it contains a descendant with
 * a non-normal `mix-blend-mode` (it isolates that descendant's stacking-context ancestors): the invisible marker below (opacity 0, 1px,
 * multiply) is that descendant. It draws nothing in the browser, so the preview is unchanged.
 * Real-export evidence: docs/remotion-upgrade/slice-typo2.md (translucent + ring: 0.14 mean abs diff preview vs export; translucent + shadow: 0).
 */
import React from 'react'

export function TextOpacityGroup({ opacity, inline, children }: { opacity: number | undefined; /** Takes layout space (the label inside a call-to-action pill) instead of overlaying the block. */ inline?: boolean; children: React.ReactNode }): React.JSX.Element {
  if (opacity === undefined || opacity >= 1) return <>{children}</>
  return (
    <div data-testid="text-opacity-group" style={inline ? { position: 'relative', display: 'block', opacity, pointerEvents: 'none' } : { position: 'absolute', left: 0, top: 0, width: '100%', opacity, pointerEvents: 'none' }}>
      <div aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, background: '#ffffff', mixBlendMode: 'multiply', opacity: 0, pointerEvents: 'none' }} />
      {children}
    </div>
  )
}

/**
 * Marks the element that carries a `filter: blur()` as a group for the browser exporter, and widens the area it composes to the blur's reach.
 * Why: the exporter draws a glyph once per text-shadow and once more for the fill, each draw blurred and faded by itself, so blurred or translucent text with a
 * shadow accumulated alpha at its soft edges and came out bolder and brighter than the live preview, which blurs the element as one group. An element with a
 * descendant that has a non-normal `mix-blend-mode` is composed as a group (see TextOpacityGroup), and the group is then blurred as one picture. The group's area
 * is the element's own boxes, so the marker covers 3 sigma of the blur around it, or the halo would be cut at the box edge. Draws nothing in the browser.
 * Put it inside the element that has the filter (the nearest ancestor that is a stacking context is the one that becomes the group).
 */
export const blurReachPx = (blurPx: number): number => Math.ceil(3 * blurPx) + 2

export function BlurGroupMark({ blurPx }: { blurPx: number }): React.JSX.Element | null {
  if (!(blurPx > 0.05)) return null
  const r = blurReachPx(blurPx)
  return <span aria-hidden="true" data-testid="blur-group-mark" style={{ position: 'absolute', left: -r, top: -r, right: -r, bottom: -r, background: '#ffffff', mixBlendMode: 'multiply', opacity: 0, pointerEvents: 'none' }} />
}
