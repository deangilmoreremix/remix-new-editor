import { describe, expect, it } from 'vitest'
import { describeMove, itemBelongsToLayer, planClearOfObstacles, planDesignCollisionMove } from '../designCollisionFix'
import { designCollisionIssues, findDesignCollisions, type MeasuredItem, type MeasuredRect } from '../designCollision'
import { correctionFor } from '../layoutQa'

const W = 1920, H = 1080
const R = (left: number, top: number, right: number, bottom: number): MeasuredRect => ({ left, top, right, bottom })
const item = (kind: MeasuredItem['kind'], owner: string, nodeId: number, text: string, ...rects: MeasuredRect[]): MeasuredItem => ({ kind, owner, nodeId, text, rects })
// Line boxes include leading, so (like the detector) only their ink band counts.
const ink = (r: MeasuredRect): MeasuredRect => ({ left: r.left, right: r.right, top: r.top + (r.bottom - r.top) * 0.14, bottom: r.bottom - (r.bottom - r.top) * 0.14 })
const touchesAny = (a0: MeasuredRect, bs: MeasuredRect[]) => { const a = ink(a0); return bs.map(ink).some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) }

// The journey's case: three bullets of a design down the middle, the customer's headline dragged onto the third one.
const bullets = [
  item('design-text', 'animated-bullets', 1, '20% off this week', R(400, 330, 1000, 440)),
  item('design-text', 'animated-bullets', 2, '555-0100', R(400, 450, 700, 560)),
  item('design-text', 'animated-bullets', 3, 'https://acme-plumbing.example', R(400, 570, 1500, 680)),
]
const headline = [item('overlay-text', '', 4, 'Fast,', R(230, 640, 330, 700)), item('overlay-text', '', 5, 'friendly', R(340, 640, 520, 700)), item('overlay-text', '', 6, 'repairs', R(530, 640, 700, 700))]

describe('design collision: the move that clears it', () => {
  it('the detector sees the overlap, and the planned move leaves none of the headline touching the design', () => {
    expect(findDesignCollisions([...bullets, ...headline]).length).toBeGreaterThan(0)
    const m = planDesignCollisionMove({ layerId: 'headline', layerText: 'Fast, friendly repairs', items: [...bullets, ...headline], width: W, height: H })
    expect(m).not.toBeNull()
    const moved = headline.flatMap((h) => h.rects).map((r) => ({ left: r.left + m!.dx * W, right: r.right + m!.dx * W, top: r.top + m!.dy * H, bottom: r.bottom + m!.dy * H }))
    expect(moved.some((r) => touchesAny(r, bullets.flatMap((b) => b.rects)))).toBe(false)
    // Still fully inside the frame.
    for (const r of moved) { expect(r.left).toBeGreaterThanOrEqual(0); expect(r.right).toBeLessThanOrEqual(W); expect(r.top).toBeGreaterThanOrEqual(0); expect(r.bottom).toBeLessThanOrEqual(H) }
    // The smallest clearing move is a nudge, not a jump across the frame.
    expect(Math.hypot(m!.dx, m!.dy)).toBeLessThan(0.3)
  })
  it('moves past one obstacle without landing on the next', () => {
    const plan = planClearOfObstacles([R(300, 330, 700, 440)], [R(300, 300, 800, 460), R(300, 470, 800, 600)], W, H)
    expect(plan).not.toBeNull()
    const r = R(300 + plan!.dx, 330 + plan!.dy, 700 + plan!.dx, 440 + plan!.dy)
    expect(touchesAny(r, [R(300, 300, 800, 460), R(300, 470, 800, 600)])).toBe(false)
  })
  it('returns null when nothing is touched, or when no shift inside the frame clears it', () => {
    expect(planClearOfObstacles([R(0.1 * W, 100, 0.3 * W, 160)], [R(0.6 * W, 500, 0.9 * W, 600)], W, H)).toBeNull()
    // Rows of design text fill the whole height with gaps smaller than a line: nowhere to go.
    const rows = Array.from({ length: 11 }, (_, i) => R(0, i * 100, W, (i + 1) * 100))
    expect(planClearOfObstacles([R(800, 400, 1100, 500)], rows, W, H)).toBeNull()
  })
  it('attributes line / word boxes to their layer by text', () => {
    expect(itemBelongsToLayer('friendly', 'Fast,  friendly repairs')).toBe(true)
    expect(itemBelongsToLayer('plumbing', 'Fast, friendly repairs')).toBe(false)
    expect(itemBelongsToLayer('  ', 'x')).toBe(false)
  })
  it('describes a move in plain words', () => {
    expect(describeMove({ dx: 0.031, dy: -0.142 })).toBe('up 14% and right 3%')
    expect(describeMove({ dx: -0.2, dy: 0 })).toBe('left 20%')
  })
})

describe('design collision: the issue carries the move, and Apply all only moves layers it may', () => {
  const items = [...bullets, ...headline]
  const collisions = findDesignCollisions(items)
  const issues = designCollisionIssues(collisions, {
    designName: () => 'Animated Bullets',
    layerIdForText: (t) => (itemBelongsToLayer(t, 'Fast, friendly repairs') ? 'headline' : undefined),
    planFor: (_c, layerId) => planDesignCollisionMove({ layerId, layerText: 'Fast, friendly repairs', items, width: W, height: H }),
  })
  const layer = (over: Record<string, unknown>) => ({ id: 'headline', kind: 'headline', x: 0.2, y: 0.62, scale: 0.05, visible: true, ...over })
  const input = (l: unknown) => ({ layers: [{ layer: l, text: 'Fast, friendly repairs', role: 'text' }], width: W, height: H, fps: 30, durationInFrames: 150, samples: [], textColor: '#fff' }) as never

  it('has a move for the headline', () => {
    expect(issues.length).toBeGreaterThan(0)
    expect(issues[0].move?.layerId).toBe('headline')
    expect(issues[0].fixable).toBe(false)
  })
  it('an automatically placed layer is moved by the correction (x / y, kept as recommended)', () => {
    const fix = correctionFor(issues[0], input(layer({ placementSource: 'recommended' })))
    expect(fix?.layerId).toBe('headline')
    expect(fix?.patch.y).toBeLessThan(0.62 + 0.5)
    expect(fix?.patch.placementSource).toBe('recommended')
    expect((fix!.patch.x as number) !== 0.2 || (fix!.patch.y as number) !== 0.62).toBe(true)
  })
  it('a hand-placed or locked layer gets no automatic correction (the panel offers it with a preview instead)', () => {
    expect(correctionFor(issues[0], input(layer({ placementSource: 'manual' })))).toBeNull()
    expect(correctionFor(issues[0], input(layer({ locked: true })))).toBeNull()
  })
})
