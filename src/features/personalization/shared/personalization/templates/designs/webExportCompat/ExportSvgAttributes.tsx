/**
 * Export only (slice designs4): sets presentation ATTRIBUTES on SVG elements inside the design.
 *
 * Why: the web renderer draws an inline `<svg>` by serialising it on its own, so a stylesheet rule that targets an element INSIDE the svg
 * (`svg text { font-size: ... }` in the scoped sheet of an adapter) does not reach the export: neon-sign drew its sign text at the upstream's
 * fixed size and letter spacing (the preview shrinks it to fit the sign), 1.21% of the frame differing at the flicker-on frame. Attributes are
 * serialised, so the same values written as attributes are honoured.
 *
 * Renders nothing outside the export. Place it once as a child of the element that holds the svg; after every frame it applies `attrs` to
 * every element under that parent matching `selector`. The attributes are constant for a given design instance, so React never rewrites them.
 */
import React, { useLayoutEffect, useRef } from 'react'
import { useCurrentFrame } from 'remotion'
import { useWebExportCompat } from './compat'

/** Applies `attrs` to every element under `root` matching `selector`. Returns how many elements were touched. */
export function applySvgAttributes(root: Element, selector: string, attrs: Record<string, string | number>): number {
  const nodes = root.querySelectorAll(selector)
  nodes.forEach((node) => {
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value))
  })
  return nodes.length
}

export const ExportSvgAttributes: React.FC<{ selector: string; attrs: Record<string, string | number> | null }> = ({ selector, attrs }) => {
  const exporting = useWebExportCompat() && attrs !== null
  const frame = useCurrentFrame()
  const anchor = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!exporting || !attrs) return
    const parent = anchor.current?.parentElement
    if (parent) applySvgAttributes(parent, selector, attrs)
  })
  if (!exporting) return null
  return <span ref={anchor} hidden data-export-svg-attrs={frame} style={{ display: 'none' }} />
}

export default ExportSvgAttributes
