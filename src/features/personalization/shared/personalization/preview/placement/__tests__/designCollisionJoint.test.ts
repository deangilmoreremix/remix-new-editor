import { describe, expect, it } from 'vitest'
import { planJointMoves, describeMove, type InkRect, type JointLayer } from '../designCollisionFix'

const W = 1920, H = 1080
const R = (left: number, top: number, right: number, bottom: number, noTrim = false): InkRect => ({ left, top, right, bottom, ...(noTrim ? { noTrim } : {}) })
const touch = (a: InkRect, b: InkRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
// The end card seen in the Simple Mode journey: a design with three bullets, and a centred stack of picture, website text and call to action.
const design: InkRect[] = [R(381, 362, 989, 447), R(381, 487, 705, 572), R(381, 613, 1459, 698)]
const name = R(735, 505, 1185, 575)
const scaled = (rects: InkRect[], s: number): InkRect[] => rects.map((r) => { const cx = (r.left + r.right) / 2, w = (r.right - r.left) * s, h = (r.bottom - r.top) * s; return { ...r, left: cx - w / 2, right: cx + w / 2, bottom: r.top + h } })

describe('planJointMoves', () => {
  it('moves a picture clear of design text without resizing when room exists', () => {
    const pic = R(749, 345, 1171, 486, true)
    const out = planJointMoves({ layers: [{ layerId: 'logo', own: [pic] }], fixed: [...design, name], width: W, height: H })
    const m = out.get('logo')!
    expect(m).toBeTruthy()
    expect(m.scaleBy).toBeUndefined()
    const after = m.afterRects![0]
    for (const d of [...design, name]) expect(touch({ ...after, top: after.top, bottom: after.bottom }, d)).toBe(false)
    expect(after.left).toBeGreaterThanOrEqual(W * 0.025 - 1); expect(after.right).toBeLessThanOrEqual(W * 0.975 + 1)
  })
  it('places stacked layers one after the other so they do not land on each other', () => {
    const website = R(743, 597, 1177, 639), cta = R(821, 673, 1099, 719)
    const layers: JointLayer[] = [{ layerId: 'web', own: [website] }, { layerId: 'cta', own: [cta] }]
    const out = planJointMoves({ layers, fixed: [...design, name], width: W, height: H })
    expect(out.size).toBe(2)
    const a = out.get('web')!.afterRects![0], b = out.get('cta')!.afterRects![0]
    expect(touch(a, b)).toBe(false)
    for (const r of [a, b]) for (const d of [...design, name]) expect(touch({ ...r, top: r.top + 4, bottom: r.bottom - 4 }, { ...d, top: d.top + 8, bottom: d.bottom - 8 })).toBe(false)
  })
  it('shrinks a layer when it fits nowhere at full size', () => {
    // A 1700 px wide line between two full-width design bars: only a smaller line fits the gap.
    const bars = [R(48, 100, 1872, 400), R(48, 560, 1872, 960)]
    const line = R(100, 410, 1800, 540)
    const layer: JointLayer = { layerId: 'x', own: [line], rectsAt: (s) => scaled([line], s) }
    const out = planJointMoves({ layers: [layer], fixed: bars, width: W, height: H })
    const m = out.get('x')
    expect(m).toBeTruthy()
    expect(m!.scaleBy).toBeLessThan(1)
    expect(describeMove(m!)).toMatch(/smaller by/)
  })
  it('gives no move when nothing fits, even resized', () => {
    const wall = [R(0, 0, W, H, true)]
    const out = planJointMoves({ layers: [{ layerId: 'x', own: [R(500, 500, 900, 600)], rectsAt: (s) => scaled([R(500, 500, 900, 600)], s) }], fixed: wall, width: W, height: H })
    expect(out.size).toBe(0)
  })
})
