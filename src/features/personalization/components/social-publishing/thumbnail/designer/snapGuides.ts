/**
 * Snapping while a layer (or a group) is dragged. Pure (no DOM) so it can be unit tested.
 *
 * The moving box's left, centre and right (and top, middle and bottom) are pulled onto the nearest "line" another thing offers: the canvas
 * edges and centre, and every other visible layer's edges and centre. Only a pull of at most `threshold` design units is taken, so a layer is
 * never thrown across the canvas. Guides are returned in design coordinates (the same units as layers), independent of zoom and pan; the
 * stage draws them as an overlay, so they are never part of the picture that is exported.
 */
import { boundsOf, type Box } from './groupOps'
import type { DesignProject } from './model'

/** A guide line: `axis: 'x'` is a vertical line at `at`, running from `from` to `to` on y (and the other way round for 'y'). */
export interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number }
export interface SnapResult { dx: number; dy: number; guides: Guide[] }

interface Line { at: number; from: number; to: number }

/** How far (in screen pixels) a layer is pulled onto a line. */
export const SNAP_SCREEN_PX = 6

/** The lines the others offer: the canvas, then each visible layer that is not being moved. */
export function snapLines(p: DesignProject, movingIds: readonly string[]): { xs: Line[]; ys: Line[] } {
  const skip = new Set(movingIds)
  const xs: Line[] = [0, p.width / 2, p.width].map((at) => ({ at, from: 0, to: p.height }))
  const ys: Line[] = [0, p.height / 2, p.height].map((at) => ({ at, from: 0, to: p.width }))
  for (const l of p.layers) {
    if (skip.has(l.id) || l.hidden) continue
    const b = boundsOf([l])
    if (!b) continue
    for (const at of [b.x, b.x + b.w / 2, b.x + b.w]) xs.push({ at, from: b.y, to: b.y + b.h })
    for (const at of [b.y, b.y + b.h / 2, b.y + b.h]) ys.push({ at, from: b.x, to: b.x + b.w })
  }
  return { xs, ys }
}

/** The smallest pull (target minus feature) within the threshold, or null when nothing is close enough. */
function nearest(features: readonly number[], lines: readonly Line[], threshold: number): number | null {
  let best: number | null = null
  for (const f of features) for (const t of lines) {
    const d = t.at - f
    if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d
  }
  return best
}

/**
 * How far to nudge `box` (where the moving layers would land) so it sits on a line, plus the guides to draw once it does.
 * `movingIds` are the layers being dragged (a whole group counts as its members), so they are never a target for themselves.
 */
export function snapMove(p: DesignProject, movingIds: readonly string[], box: Box, threshold: number): SnapResult {
  const { xs, ys } = snapLines(p, movingIds)
  const dx = nearest([box.x, box.x + box.w / 2, box.x + box.w], xs, threshold) ?? 0
  const dy = nearest([box.y, box.y + box.h / 2, box.y + box.h], ys, threshold) ?? 0
  const at: Box = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h }
  const guides: Guide[] = []
  const EPS = 0.5
  for (const f of [at.x, at.x + at.w / 2, at.x + at.w]) for (const t of xs) {
    if (Math.abs(t.at - f) <= EPS) guides.push({ axis: 'x', at: t.at, from: Math.min(t.from, at.y), to: Math.max(t.to, at.y + at.h) })
  }
  for (const f of [at.y, at.y + at.h / 2, at.y + at.h]) for (const t of ys) {
    if (Math.abs(t.at - f) <= EPS) guides.push({ axis: 'y', at: t.at, from: Math.min(t.from, at.x), to: Math.max(t.to, at.x + at.w) })
  }
  // One line per position: the same x can match several lines (a layer's centre and the canvas centre), so their spans are joined.
  const merged = new Map<string, Guide>()
  for (const g of guides) {
    const k = `${g.axis}:${Math.round(g.at * 2)}`
    const m = merged.get(k)
    merged.set(k, m ? { ...m, from: Math.min(m.from, g.from), to: Math.max(m.to, g.to) } : g)
  }
  return { dx, dy, guides: [...merged.values()] }
}
