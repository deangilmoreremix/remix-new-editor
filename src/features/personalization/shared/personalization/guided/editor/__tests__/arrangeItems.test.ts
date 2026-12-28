import { describe, expect, it } from 'vitest'
import { alignToComposition, alignToEachOther, distribute, type ArrangeContext, type ArrangeItem } from '../arrange'
import { createLayer } from '../../../preview/presets'

const ctx: ArrangeContext = { width: 1920, height: 1080, textOf: () => '' }
const item = (id: string, cx: number, cy: number, w: number, h: number, locked = false): ArrangeItem => ({ id, x: cx / 1920, y: cy / 1080, box: { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2 }, locked })
const apply = (items: ArrangeItem[], patches: { id: string; patch: { x?: number; y?: number } }[]) => items.map((i) => { const p = patches.find((q) => q.id === i.id)?.patch; return p ? { ...i, x: p.x ?? i.x, y: p.y ?? i.y } : i })

describe('Arrange tools on shapes and Lottie clips', () => {
  it('aligns items to the frame and to each other, writing centre fractions', () => {
    const items = [item('shape-a', 400, 300, 200, 100), item('shape-b', 1000, 700, 400, 100)]
    const toFrame = alignToComposition([], 'left', ctx, items)
    // left edge goes to the 2% safe margin (38.4px): a's centre = 38.4 + 100
    expect(toFrame.find((p) => p.id === 'shape-a')!.patch.x! * 1920).toBeCloseTo(138.4, 0)
    expect(toFrame.find((p) => p.id === 'shape-b')!.patch.x! * 1920).toBeCloseTo(238.4, 0)
    const each = alignToEachOther([], 'right', ctx, items)
    const moved = apply(items, each)
    expect(moved[0].x * 1920 + 100).toBeCloseTo(moved[1].x * 1920 + 200, 0) // right edges meet
    const centred = alignToComposition([], 'hcenter', ctx, items)
    expect(centred.every((p) => Math.abs(p.patch.x! - 0.5) < 1e-3)).toBe(true)
  })

  it('mixes layers and items in one alignment group', () => {
    const headline = { ...createLayer('headline'), x: 0.3, y: 0.3 }
    const items = [item('shape-a', 1500, 900, 200, 100)]
    const each = alignToEachOther([headline], 'top', ctx, items)
    expect(each.map((p) => p.id).sort()).toEqual(expect.arrayContaining(['shape-a']))
  })

  it('never moves a locked item, and needs two movable ones to align to each other', () => {
    const items = [item('shape-a', 400, 300, 200, 100, true), item('shape-b', 1000, 700, 400, 100)]
    expect(alignToComposition([], 'left', ctx, items).map((p) => p.id)).toEqual(['shape-b'])
    expect(alignToEachOther([], 'left', ctx, items)).toEqual([])
  })

  it('distributes three items with equal gaps and keeps the outer two', () => {
    const items = [item('a', 200, 500, 100, 100), item('b', 500, 500, 100, 100), item('c', 1400, 500, 100, 100)]
    const out = apply(items, distribute([], 'horizontal', ctx, items))
    const gaps = [out[1].box.left - out[0].box.right, out[2].box.left - out[1].box.right]
    const moved = out.map((o, i) => ({ ...o, left: o.x * 1920 - 50, orig: items[i] }))
    expect(moved[0].left).toBeCloseTo(150, 0)
    expect(moved[2].left).toBeCloseTo(1350, 0)
    expect(moved[1].x * 1920 - 50 - (moved[0].x * 1920 + 50)).toBeCloseTo(moved[2].x * 1920 - 50 - (moved[1].x * 1920 + 50), 0)
    expect(gaps.length).toBe(2)
  })
})
