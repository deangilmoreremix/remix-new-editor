/**
 * Collision-aware reflow of stacked text.
 *
 * Text layers are placed by the template at fixed anchors, but their measured
 * height depends on the business: a long name wraps to 2-3 lines and runs into
 * the headline stacked under it. This pass takes the MEASURED boxes (the same
 * ones the composition draws and the quality check judges) and resolves
 * overlaps between text layers that are on screen at the same time:
 *
 *  - locked, hand-placed and non-auto-placeable layers never move (they are
 *    obstacles the others flow around);
 *  - a colliding layer moves down below what it hit, or up above it, whichever
 *    is the smaller move that stays in the safe area;
 *  - when neither fits, the layer is shrunk (down to MIN_SCALE_FACTOR) and the
 *    move is tried again;
 *  - when nothing resolves it, the layer is left alone and the quality check
 *    keeps reporting it.
 *
 * Layers that do not collide are never touched, so a good layout is unchanged.
 * Pure and deterministic.
 */
import { contractFor } from '../mediaRoles'
import { boxOf, visibleSeconds, MIN_SCALE_FACTOR } from './engine'
import { SAFE_MARGIN, intersectionArea, area } from './geometry'
import type { PlacementInput, PlacementLayer, PlacementProposal, PxRect } from './types'

/** Overlap (share of the smaller box) that counts as a collision; matches the quality check's COLLISION_RATIO. */
export const REFLOW_OVERLAP_RATIO = 0.02
const GAP_RATIO = 0.012
const MAX_ITER = 8

const isText = (l: PlacementLayer) =>
  l.role === 'text' && l.layer.visible && l.layer.kind !== 'design' && l.text.trim() !== ''

const mayMove = (l: PlacementLayer) =>
  contractFor(l.role).autoPlaceable && !l.layer.locked && l.layer.placementSource !== 'manual'

export function reflowTextCollisions(input: PlacementInput): PlacementProposal[] {
  const { width, height } = input
  const gap = Math.round(height * GAP_RATIO)
  // built here, not at module load: engine.ts imports this file, so MIN_SCALE_FACTOR is not initialised yet when the module runs
  const SCALE_STEPS = [1, 0.92, 0.85, MIN_SCALE_FACTOR]
  const minTop = height * SAFE_MARGIN
  const maxBottom = height * (1 - SAFE_MARGIN)
  const win = (l: PlacementLayer) => visibleSeconds(l.layer, input.fps, input.durationInFrames, input.endCardStartFrame)
  const coexist = (a: PlacementLayer, b: PlacementLayer) => {
    const [as, ae] = win(a)
    const [bs, be] = win(b)
    return Math.max(as, bs) < Math.min(ae, be)
  }
  const measure = (l: PlacementLayer, y: number, f: number): PxRect =>
    boxOf(f === 1 ? l.layer : { ...l.layer, scale: l.layer.scale * f }, l.text, l.layer.x, y, width, height, l.imageAspect, input.brandFonts)
  const collides = (a: PxRect, b: PxRect) =>
    intersectionArea(a, b) / Math.max(1, Math.min(area(a), area(b))) > REFLOW_OVERLAP_RATIO

  const texts = input.layers.filter(isText)
  const settled: { layer: PlacementLayer; box: PxRect }[] = []
  const pending: PlacementLayer[] = []
  for (const l of texts) {
    if (mayMove(l)) pending.push(l)
    else settled.push({ layer: l, box: measure(l, l.layer.y, 1) })
  }
  // Top-most first: the reading order the template designed. Earlier layers keep their place, later ones yield.
  pending.sort((a, b) => measure(a, a.layer.y, 1).top - measure(b, b.layer.y, 1).top || texts.indexOf(a) - texts.indexOf(b))

  const out: PlacementProposal[] = []
  for (const l of pending) {
    const others = () => settled.filter((s) => coexist(s.layer, l)).map((s) => s.box)
    const obstacles = others()
    let result: { y: number; f: number; box: PxRect } | null = null
    const start = measure(l, l.layer.y, 1)
    if (!obstacles.some((o) => collides(start, o))) {
      result = { y: l.layer.y, f: 1, box: start }
    } else {
      search: for (const f of SCALE_STEPS) {
        const fit = (dir: 1 | -1): { y: number; box: PxRect } | null => {
          let y = l.layer.y
          let box = measure(l, y, f)
          for (let i = 0; i < MAX_ITER; i++) {
            const hit = obstacles.filter((o) => collides(box, o))
            if (!hit.length) return box.top >= minTop - 1 && box.top + box.height <= maxBottom + 1 ? { y, box } : null
            const target = dir === 1 ? Math.max(...hit.map((o) => o.top + o.height)) + gap : Math.min(...hit.map((o) => o.top)) - gap - box.height
            y += (target - box.top) / height
            box = measure(l, y, f)
          }
          return null
        }
        const down = fit(1)
        const up = fit(-1)
        const best = [down, up].filter((c): c is { y: number; box: PxRect } => c !== null)
          .sort((a, b) => Math.abs(a.y - l.layer.y) - Math.abs(b.y - l.layer.y))[0]
        if (best) { result = { y: best.y, f, box: best.box }; break search }
      }
    }
    if (!result) { settled.push({ layer: l, box: start }); continue }
    const scale = l.layer.scale * result.f
    const moved = Math.abs(result.y - l.layer.y) > 1e-3 || Math.abs(scale - l.layer.scale) > 1e-6
    settled.push({ layer: l, box: result.box })
    if (moved) out.push({ layerId: l.layer.id, x: l.layer.x, y: result.y, scale, penalty: 0, moved: true, reasons: ['stacked text overlap'] })
  }
  return out
}
