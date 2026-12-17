/**
 * The correction for a `design-collision`: move the customer's OWN text layer clear of what the design draws.
 *
 * A design is the design's own, so only the customer's layer moves (never the design). The plan works from the same MEASURED line boxes
 * the detector found the collision with: it looks for the smallest shift of the layer's lines (sideways, up or down, or one of each) after
 * which none of them touches any other text or picture in that frame, with the layer still inside the frame. No shift that fits means no
 * correction (the customer chooses another spot, a shorter text or another design). Moving never changes size, so the text stays readable.
 */
import type { MeasuredItem, MeasuredRect } from './designCollision'

/** The planned move: fractions of the frame (the layer's own x / y units) and the measured rectangles the preview of the change is drawn from. */
export interface DesignCollisionMove {
  layerId: string
  /** Shift as a fraction of the frame width / height. */
  dx: number
  dy: number
  /** The layer's measured line boxes before the move, and what it must stay clear of (composition px). */
  ownRects: MeasuredRect[]
  obstacleRects: MeasuredRect[]
  frame: { width: number; height: number }
}

/** Gap kept between the moved text and what it was colliding with, as a share of the frame height. */
const GAP = 0.012
/** Margin kept inside the frame edge, as a share of the frame side. */
const EDGE = 0.025
/** Largest shift considered, as a share of the frame diagonal. A bigger jump is a different layout, not a correction. */
const MAX_COST = 0.5
const INK_TRIM = 0.14

const ink = (r: MeasuredRect): MeasuredRect => { const h = r.bottom - r.top; return { left: r.left, right: r.right, top: r.top + h * INK_TRIM, bottom: r.bottom - h * INK_TRIM } }
const shift = (r: MeasuredRect, dx: number, dy: number): MeasuredRect => ({ left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy })

function touches(a: MeasuredRect, b: MeasuredRect, gap: number): boolean {
  return a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap
}

/** Does the text (any of its line boxes) of this layer belong to `layerText`? Line boxes are pieces of the layer's text. */
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
export function itemBelongsToLayer(itemText: string, layerText: string): boolean {
  const t = norm(itemText)
  return t.length > 0 && norm(layerText).includes(t)
}

/**
 * Plans the smallest clearing move for `own` (the layer's measured line boxes) among `obstacles`. Returns null when the layer already
 * clears everything, or when no move within the limits does.
 */
export function planClearOfObstacles(own: readonly MeasuredRect[], obstacles: readonly MeasuredRect[], width: number, height: number): { dx: number; dy: number } | null {
  if (!own.length || width <= 0 || height <= 0) return null
  const mine = own.map(ink)
  const others = obstacles.map(ink)
  const gap = height * GAP
  const mx = width * EDGE, my = height * EDGE
  const union = mine.reduce((u, r) => ({ left: Math.min(u.left, r.left), right: Math.max(u.right, r.right), top: Math.min(u.top, r.top), bottom: Math.max(u.bottom, r.bottom) }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity })
  const clear = (dx: number, dy: number): boolean => {
    if (union.left + dx < mx - 0.5 || union.right + dx > width - mx + 0.5 || union.top + dy < my - 0.5 || union.bottom + dy > height - my + 0.5) return false
    for (const r of mine) {
      const s = shift(r, dx, dy)
      for (const o of others) if (touches(s, o, gap * 0.5)) return false
    }
    return true
  }
  // Only the obstacles the layer actually touches decide where it must go; moving past one must not land on the next, which `clear` checks.
  const hit = others.filter((o) => mine.some((r) => touches(r, o, 0)))
  if (!hit.length) return null
  const xs = new Set<number>([0])
  const ys = new Set<number>([0])
  for (const o of others) {
    xs.add(o.right + gap - union.left); xs.add(o.left - gap - union.right)
    ys.add(o.bottom + gap - union.top); ys.add(o.top - gap - union.bottom)
  }
  // Also: against each frame edge (the layer may only fit when it sits right against the margin).
  xs.add(mx - union.left); xs.add(width - mx - union.right); ys.add(my - union.top); ys.add(height - my - union.bottom)
  const cost = (dx: number, dy: number) => Math.hypot(dx / width, dy / height)
  const dxs = [...xs].filter((v) => Math.abs(v) / width <= MAX_COST).sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 28)
  const dys = [...ys].filter((v) => Math.abs(v) / height <= MAX_COST).sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 28)
  let best: { dx: number; dy: number; c: number } | null = null
  for (const dx of dxs) {
    for (const dy of dys) {
      if (dx === 0 && dy === 0) continue
      const c = cost(dx, dy)
      if (c > MAX_COST || (best && c >= best.c)) continue
      if (clear(dx, dy)) best = { dx, dy, c }
    }
  }
  if (!best) return null
  // A hair of extra clearance so rounding in the saved fraction never puts it back on the edge.
  return { dx: best.dx + Math.sign(best.dx) * 0.5, dy: best.dy + Math.sign(best.dy) * 0.5 }
}

/**
 * The move for one customer layer found colliding with a design, from the items measured in the frame where it was seen.
 * `layerText` is the layer's full text (its line boxes are the measured overlay-text nodes that are pieces of it).
 */
export function planDesignCollisionMove(args: { layerId: string; layerText: string; items: readonly MeasuredItem[]; width: number; height: number}): DesignCollisionMove | null {
  const own = args.items.filter((i) => i.kind === 'overlay-text' && itemBelongsToLayer(i.text, args.layerText))
  if (!own.length) return null
  const ownIds = new Set(own.map((i) => i.nodeId))
  // What the text must stay clear of: every other text (a design's or another layer's) and the customer's own pictures. A design's own
  // pictures are backdrops sitting behind its text on purpose.
  const obstacles = args.items.filter((i) => !ownIds.has(i.nodeId) && (i.kind !== 'picture' || !i.owner))
  const ownRects = own.flatMap((i) => i.rects)
  const obstacleRects = obstacles.flatMap((i) => i.rects)
  const plan = planClearOfObstacles(ownRects, obstacleRects, args.width, args.height)
  if (!plan) return null
  return { layerId: args.layerId, dx: plan.dx / args.width, dy: plan.dy / args.height, ownRects, obstacleRects, frame: { width: args.width, height: args.height } }
}

/** "up 14% and right 3%" for a move, in plain words. */
export function describeMove(m: Pick<DesignCollisionMove, 'dx' | 'dy'>): string {
  const parts: string[] = []
  const pct = (v: number) => `${Math.max(1, Math.round(Math.abs(v) * 100))}%`
  if (Math.abs(m.dy) >= 0.004) parts.push(`${m.dy < 0 ? 'up' : 'down'} ${pct(m.dy)}`)
  if (Math.abs(m.dx) >= 0.004) parts.push(`${m.dx < 0 ? 'left' : 'right'} ${pct(m.dx)}`)
  return parts.join(' and ') || 'slightly'
}

