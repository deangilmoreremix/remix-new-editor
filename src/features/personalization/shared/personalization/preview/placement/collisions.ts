/**
 * Automatic reflow of colliding overlays (text vs text, text vs logo, text vs picture, picture vs picture).
 *
 * `recommendPlacement` already knows how to move layers off each other, but it runs only on request (or with a marked subject). Default
 * layouts still collide for some businesses and video shapes (a product photo over the headline in 16:9, a logo over the headline in 1:1,
 * a long name over the headline). This takes the MEASURED boxes, finds the overlays that really overlap while on screen together, lets the
 * engine propose placements, and returns only the moves for layers that are part of a collision. Layers that do not collide are never
 * touched, and locked / hand-placed layers never move (the engine's own rules). Pure and deterministic.
 */
import { contractFor } from '../mediaRoles'
import { recommendPlacement } from './engine'
import { boxOf, visibleSeconds } from './engine'
import { area, inflate, intersectionArea } from './geometry'
import { collidingFixed } from './fixedBoxes'
import type { PlacementInput, PlacementLayer, PlacementProposal } from './types'

/** Share of the smaller box that must be covered before the quality check REPORTS two overlays as colliding. */
export const COLLISION_RATIO = 0.15
/** Share at which the automatic reflow acts: lower than the report, so a visible overlap is fixed before it is bad enough to be flagged. */
export const REFLOW_COLLISION_RATIO = 0.01

/** Ids of the layers that take part in a collision, given the layers' current geometry. */
export function collidingLayerIds(input: PlacementInput): Set<string> {
  const { width, height } = input
  const isImage = (l: PlacementLayer) => l.role === 'logo' || l.role === 'product-image' || l.role === 'service-image'
  const drawn = input.layers.filter((l) => l.layer.visible && l.layer.kind !== 'design' && !contractFor(l.role).mayCoverSubject
    && (!isImage(l) || (l.imageUrl ?? '').trim() !== '') && (isImage(l) || l.text.trim() !== ''))
  const boxes = new Map(drawn.map((l) => [l.layer.id, boxOf(l.layer, l.text, l.layer.x, l.layer.y, width, height, l.imageAspect, input.brandFonts)]))
  const win = (l: PlacementLayer) => visibleSeconds(l.layer, input.fps, input.durationInFrames, input.endCardStartFrame)
  const out = new Set<string>()
  for (let i = 0; i < drawn.length; i++) {
    for (let j = i + 1; j < drawn.length; j++) {
      const a = drawn[i], b = drawn[j]
      const [as, ae] = win(a), [bs, be] = win(b)
      if (Math.max(as, bs) > Math.min(ae, be)) continue
      const ba = inflate(boxes.get(a.layer.id)!, a.bleedPx ?? 0)
      const bb = inflate(boxes.get(b.layer.id)!, b.bleedPx ?? 0)
      if (intersectionArea(ba, bb) / Math.max(1, Math.min(area(ba), area(bb))) > REFLOW_COLLISION_RATIO) { out.add(a.layer.id); out.add(b.layer.id) }
    }
  }
  // Shapes and Lottie clips (never moved by the engine): the text or picture that overlaps one takes part in a collision.
  for (const l of drawn) {
    const hit = collidingFixed(boxes.get(l.layer.id)!, l.bleedPx ?? 0, win(l), input.fixedBoxes, REFLOW_COLLISION_RATIO)
    for (const f of hit) { out.add(l.layer.id); out.add(f.id) }
  }
  return out
}

/** Moves that take colliding overlays apart; empty when nothing collides. */
export function reflowCollisions(input: PlacementInput): PlacementProposal[] {
  const involved = collidingLayerIds(input)
  if (!involved.size) return []
  return recommendPlacement(input).proposals.filter((p) => p.moved && involved.has(p.layerId))
}
