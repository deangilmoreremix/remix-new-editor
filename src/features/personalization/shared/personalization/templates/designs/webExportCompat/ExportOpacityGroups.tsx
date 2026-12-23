/**
 * Export only (slice designs3): makes EVERY faded element of a design composite as a group, like a browser does.
 *
 * Why: the web renderer applies `opacity` per element and per descendant, and text painted inside a faded ancestor comes out at full strength
 * (kinetic-word-stack settled at 92% opacity: the preview text is #eee, the export text pure white; photo-stack cards fading in: the picture
 * under a half-faded card shows the card's own fill). A faded element is only composited as one group when it has a descendant with a
 * `mix-blend-mode` other than `normal` (`getElementsNeedingIsolation` in @remotion/web-renderer), which is what `ExportGroupMarker` provides for the
 * designs that were fixed one at a time. This component does it for all of them: after every frame it walks the design's subtree and appends the
 * same empty 1x1 `mix-blend-mode: multiply` marker to each element whose computed opacity is below 1.
 *
 * It renders nothing in the live Player and in the gallery thumbnails (`useWebExportCompat()` is false there), so the preview markup is untouched.
 * Place it once, as a child of the element that holds a design; it scans that element's subtree. Markers are `<i>` elements so structural CSS
 * written against `div` children is not affected, and an element that already holds a marker (an explicit `ExportGroupMarker`) is skipped.
 */
import React, { useLayoutEffect, useRef } from 'react'
import { useCurrentFrame } from 'remotion'
import { useWebExportCompat } from './compat'

/**
 * Designs where the generic marker made the export WORSE (measured with `harness/tplfix-compare.mjs`, 12 frames, before / after): in `promo-cta` the CTA pill
 * (opacity < 1 while it enters, `overflow: hidden`, a skewed sheen child that reaches outside the box) was not drawn and the sheen appeared outside it
 * (0.18% to 1.04% of pixels), and in `lower-third` the entering bar changed colour (0.47% to 1.16%). They keep the renderer's own per-descendant opacity.
 */
export const OPACITY_GROUPS_OPT_OUT: ReadonlySet<string> = new Set(['promo-cta', 'lower-third'])

export const GROUP_MARKER_ATTRIBUTE = 'data-export-opacity-marker'

/** The inline `<svg>` element's own opacity is applied TWICE by the web renderer (probe d4-svgop-svg: 0.5 exports as 0.25), a `<g>`'s or a wrapper's once. */
export const SVG_OPACITY_APPLIED_ATTRIBUTE = 'data-export-svg-opacity'

/**
 * Slice designs4: makes an `<svg>` element with opacity o draw at o (not o squared) by writing sqrt(o) as its inline opacity. React rewrites the
 * style only when its value changes, so the written value is remembered in an attribute: if the inline opacity still equals it, it is ours and
 * is left alone; otherwise React has written a new design value, which is compensated once. Returns true when a value was written.
 */
export function compensateSvgOpacity(el: Element, view: Pick<Window, 'getComputedStyle'> = window): boolean {
  if (el.tagName.toLowerCase() !== 'svg') return false
  const style = (el as SVGElement).style
  if (!style) return false
  const applied = el.getAttribute(SVG_OPACITY_APPLIED_ATTRIBUTE)
  if (applied !== null && style.opacity === applied) return false
  const raw = style.opacity !== '' ? style.opacity : view.getComputedStyle(el).opacity
  const own = parseFloat(raw)
  if (!Number.isFinite(own) || !(own < 1) || !(own > 0)) { el.removeAttribute(SVG_OPACITY_APPLIED_ATTRIBUTE); return false }
  const written = String(Math.round(Math.sqrt(own) * 1e4) / 1e4)
  style.opacity = written
  el.setAttribute(SVG_OPACITY_APPLIED_ATTRIBUTE, style.opacity)
  return true
}

/** Appends a group marker to every element under `root` (and `root` itself) whose opacity is below 1. Returns how many were added. */
export function markFadedElements(root: Element, view: Pick<Window, 'getComputedStyle'> = window): number {
  let added = 0
  const all: Element[] = [root, ...Array.from(root.querySelectorAll('*'))]
  for (const el of all) {
    compensateSvgOpacity(el, view)
    if (el.hasAttribute(GROUP_MARKER_ATTRIBUTE) || el.hasAttribute('data-export-group-marker')) continue
    if (/^(svg|path|rect|circle|ellipse|line|polyline|polygon|g|defs|use|image|text|tspan|clippath|mask|lineargradient|radialgradient|stop|filter|style|script|canvas|img|video|audio|i)$/i.test(el.tagName)) continue
    // The element's OWN opacity (inline style first: cheap and exact for the designs; computed style for stylesheet-driven fades).
    const inline = (el as HTMLElement).style?.opacity
    const parsed = parseFloat(inline !== undefined && inline !== '' ? inline : view.getComputedStyle(el).opacity)
    const own = Number.isFinite(parsed) ? parsed : 1
    if (!(own < 1)) continue
    if (el.querySelector(`:scope > [${GROUP_MARKER_ATTRIBUTE}], :scope > [data-export-group-marker]`)) continue
    const marker = el.ownerDocument.createElement('i')
    marker.setAttribute(GROUP_MARKER_ATTRIBUTE, '')
    marker.setAttribute('aria-hidden', 'true')
    marker.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;mix-blend-mode:multiply;pointer-events:none;display:block;'
    el.appendChild(marker)
    added++
  }
  return added
}

export const ExportOpacityGroups: React.FC<{ designId?: string }> = ({ designId }) => {
  const exporting = useWebExportCompat() && !(designId && OPACITY_GROUPS_OPT_OUT.has(designId))
  const frame = useCurrentFrame()
  const anchor = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!exporting) return
    const parent = anchor.current?.parentElement
    if (parent) markFadedElements(parent)
  })
  if (!exporting) return null
  return <span ref={anchor} hidden data-export-opacity-anchor={frame} style={{ display: 'none' }} />
}

export default ExportOpacityGroups
