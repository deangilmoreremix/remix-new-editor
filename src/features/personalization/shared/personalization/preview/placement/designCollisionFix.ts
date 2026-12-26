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
  /** Shrink the layer by this factor (0..1, multiplies its scale) before moving; absent = no resize. The move (dx, dy) is measured after the resize. */
  scaleBy?: number
  /** Where the layer's measured rectangles end up after the resize and the move (composition px): what the preview draws as "after". */
  afterRects?: MeasuredRect[]
}

/** A measured rectangle; `noTrim` marks a picture, whose whole rectangle is ink (a line box of text is trimmed at top and bottom). */
export type InkRect = MeasuredRect & { noTrim?: boolean }

/** Gap kept between the moved text and what it was colliding with, as a share of the frame height. */
const GAP = 0.012
/** Margin kept inside the frame edge, as a share of the frame side. */
const EDGE = 0.025
/** Largest shift considered, as a share of the frame diagonal. A bigger jump is a different layout, not a correction. */
const MAX_COST = 0.5
const INK_TRIM = 0.14

const ink = (r: InkRect): MeasuredRect => { if (r.noTrim) return r; const h = r.bottom - r.top; return { left: r.left, right: r.right, top: r.top + h * INK_TRIM, bottom: r.bottom - h * INK_TRIM } }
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
export function planClearOfObstacles(own: readonly InkRect[], obstacles: readonly InkRect[], width: number, height: number): { dx: number; dy: number } | null {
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
export function describeMove(m: Pick<DesignCollisionMove, 'dx' | 'dy'> & { scaleBy?: number }): string {
  const parts: string[] = []
  if (m.scaleBy !== undefined && m.scaleBy < 1) parts.push(`smaller by ${Math.round((1 - m.scaleBy) * 100)}%`)
  const pct = (v: number) => `${Math.max(1, Math.round(Math.abs(v) * 100))}%`
  if (Math.abs(m.dy) >= 0.004) parts.push(`${m.dy < 0 ? 'up' : 'down'} ${pct(m.dy)}`)
  if (Math.abs(m.dx) >= 0.004) parts.push(`${m.dx < 0 ? 'left' : 'right'} ${pct(m.dx)}`)
  return parts.join(' and ') || 'slightly'
}


// ── several layers together (an end card is a stack of layers that must move as one layout) ─────────────────

/** One customer layer that collides with a design and may be moved (and shrunk) to clear it. */
export interface JointLayer {
  layerId: string
  /** Its measured rectangles now (composition px); pictures carry `noTrim`. */
  own: readonly InkRect[]
  /** Its rectangles if drawn at `s` times its size with the same x / y (composition px), or null when it cannot be resized. */
  rectsAt?: (s: number) => InkRect[] | null
}

/** Sizes tried, largest first. A text this small is still readable; a bigger cut is a different design, not a correction. */
export const JOINT_SCALES = [1, 0.88, 0.76, 0.64] as const
/** Resizing costs this much per unit of shrink, in the same unit as the move distance (share of the diagonal). */
const SHRINK_COST = 0.6

/**
 * Plans clearing moves for several colliding layers of one frame at once. `fixed` is everything that does not move (the design's text,
 * other layers' text, pictures). The layers are placed one after the other and each placement becomes an obstacle for the next, so two
 * layers never end on the same spot. A layer that fits nowhere (even resized) gets no move and stays report-only.
 * Layers are tried in the order given; a second pass retries those that failed once the others have moved out of the way.
 */
export function planJointMoves(args: { layers: readonly JointLayer[]; fixed: readonly InkRect[]; width: number; height: number }): Map<string, DesignCollisionMove> {
  const { layers, fixed, width, height } = args
  const current = new Map<string, InkRect[]>(layers.map((l) => [l.layerId, [...l.own]]))
  const result = new Map<string, DesignCollisionMove>()
  const obstaclesFor = (id: string): InkRect[] => [...fixed, ...[...current].filter(([k]) => k !== id).flatMap(([, r]) => r)]
  for (let pass = 0; pass < 2; pass++) {
    for (const layer of layers) {
      if (result.has(layer.layerId)) continue
      const obstacles = obstaclesFor(layer.layerId)
      let best: { s: number; rects: InkRect[]; dx: number; dy: number; score: number } | null = null
      for (const s of JOINT_SCALES) {
        const rects = s === 1 ? [...layer.own] : layer.rectsAt?.(s) ?? null
        if (!rects?.length) continue
        const plan = planClearOfObstacles(rects, obstacles, width, height)
        // A layer that already clears everything at this size needs only the resize (dx = dy = 0 is encoded by `planClear...` returning null).
        const touching = rects.some((r) => obstacles.some((o) => rectsTouch(ink(r), ink(o))))
        const dx = plan?.dx ?? 0, dy = plan?.dy ?? 0
        if (!plan && touching) continue
        if (!plan && s === 1) continue // nothing to do at the current size
        const score = Math.hypot(dx / width, dy / height) + (1 - s) * SHRINK_COST
        if (!best || score < best.score) best = { s, rects, dx, dy, score }
      }
      if (!best) continue
      const after = best.rects.map((r) => ({ left: r.left + best!.dx, right: r.right + best!.dx, top: r.top + best!.dy, bottom: r.bottom + best!.dy, ...(r.noTrim ? { noTrim: true } : {}) }))
      current.set(layer.layerId, after)
      result.set(layer.layerId, {
        layerId: layer.layerId, dx: best.dx / width, dy: best.dy / height,
        ownRects: layer.own.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
        obstacleRects: obstacles.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
        frame: { width, height },
        ...(best.s < 1 ? { scaleBy: best.s } : {}),
        afterRects: after.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
      })
    }
  }
  return result
}

function rectsTouch(a: MeasuredRect, b: MeasuredRect): boolean {
  return touches(a, b, 0)
}
