/**
 * Shapes and Lottie clips in the placement and layout-quality checks.
 *
 * They are not auto-placed (the customer put them there), so they are obstacles: text and pictures are kept off them, and an overlap is
 * reported like any other overlay collision. One deliberate exception: a shape drawn BEHIND the text that wholly contains a layer is a
 * backing panel (a bar under a headline), not a collision. Pure.
 */
import { area, inflate, intersectionArea } from './geometry'
import type { FixedPlacementBox, PxRect } from './types'

/** Share of a layer's own box that must lie inside a behind-the-text shape for it to count as that shape's backing panel. */
export const BACKING_CONTAINMENT = 0.85

/** True when `box` (a layer's box, shadow included) is a deliberate backing panel of `fixed`. */
export function isBackedBy(box: PxRect, fixed: FixedPlacementBox): boolean {
  if (fixed.front || fixed.kind !== 'shape') return false
  return intersectionArea(box, fixed.rect) / Math.max(1, area(box)) >= BACKING_CONTAINMENT
}

/** Seconds the two windows share (0 when they never overlap). */
export const windowOverlap = (a: [number, number], b: [number, number]): number => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]))

/** The fixed boxes that take part in a collision with `box` during `window`, given the share of the smaller box that must be covered. */
export function collidingFixed(box: PxRect, bleedPx: number, window: [number, number], fixed: readonly FixedPlacementBox[] | undefined, ratio: number): FixedPlacementBox[] {
  if (!fixed?.length) return []
  const b = inflate(box, bleedPx)
  return fixed.filter((f) => {
    if (Math.max(window[0], f.tStart) > Math.min(window[1], f.tEnd)) return false
    if (isBackedBy(box, f)) return false
    return intersectionArea(b, f.rect) / Math.max(1, Math.min(area(b), area(f.rect))) > ratio
  })
}
