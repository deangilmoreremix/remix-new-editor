import { describe, expect, it } from 'vitest'
import { addLayer, createProject, makeImageLayer, makeShapeLayer } from '../model'
import { alignLayer, clearCopied, copiedLayer, copyLayer, flipLayer, pasteLayer } from '../layerOps'

const base = () => {
  let p = createProject(1280, 720)
  const img = makeImageLayer(p, 'data:image/png;base64,AAAA', 400, 300)
  p = addLayer(p, img)
  const shape = makeShapeLayer(p, 'rect')
  p = addLayer(p, shape)
  return { p, img, shape }
}

describe('layer copy and paste', () => {
  it('pastes a separate, nudged copy on top and keeps the original', () => {
    clearCopied()
    const { p, img } = base()
    expect(pasteLayer(p).id).toBeNull()
    expect(copyLayer(p, img.id)).toBe(true)
    const r = pasteLayer(p)
    expect(r.id).not.toBe(img.id)
    expect(r.project.layers).toHaveLength(p.layers.length + 1)
    const copy = r.project.layers[r.project.layers.length - 1]
    expect(copy.id).toBe(r.id)
    expect(copy.x).toBeGreaterThan(img.x)
    expect(r.project.layers.find((l) => l.id === img.id)).toEqual(img)
  })
  it('copies by value, so later edits to the original do not change the copy', () => {
    const { p, img } = base()
    copyLayer(p, img.id)
    img.x = 999
    expect(copiedLayer()?.x).not.toBe(999)
  })
  it('pastes into a different design and unlocks the copy', () => {
    const { p, img } = base()
    copyLayer({ ...p, layers: p.layers.map((l) => (l.id === img.id ? { ...l, locked: true } : l)) }, img.id)
    const other = createProject(1080, 1080)
    const r = pasteLayer(other)
    const pasted = r.project.layers[0]
    expect(pasted.locked).toBe(false)
    expect(pasted.x + pasted.w).toBeLessThanOrEqual(1080)
  })
})

describe('align', () => {
  it('moves a layer to each edge and the middle of the canvas', () => {
    const { p, shape } = base()
    const at = (to: Parameters<typeof alignLayer>[2]) => alignLayer(p, shape.id, to).layers.find((l) => l.id === shape.id)!
    expect(at('left').x).toBe(0)
    expect(at('right').x + shape.w).toBe(1280)
    expect(at('center').x).toBe(Math.round((1280 - shape.w) / 2))
    expect(at('top').y).toBe(0)
    expect(at('bottom').y + shape.h).toBe(720)
    expect(at('middle').y).toBe(Math.round((720 - shape.h) / 2))
  })
  it('leaves a locked layer where it is', () => {
    const { p, shape } = base()
    const locked = { ...p, layers: p.layers.map((l) => (l.id === shape.id ? { ...l, locked: true } : l)) }
    expect(alignLayer(locked, shape.id, 'left')).toEqual(locked)
  })
})

describe('flip', () => {
  it('toggles the mirror on a picture, on each axis separately', () => {
    const { p, img } = base()
    const once = flipLayer(p, img.id, 'x')
    const l1 = once.layers.find((l) => l.id === img.id) as typeof img
    expect(l1.flipX).toBe(true)
    expect(l1.flipY).toBeFalsy()
    const back = flipLayer(once, img.id, 'x').layers.find((l) => l.id === img.id) as typeof img
    expect(back.flipX).toBe(false)
    expect((flipLayer(p, img.id, 'y').layers.find((l) => l.id === img.id) as typeof img).flipY).toBe(true)
  })
  it('ignores shapes and locked pictures', () => {
    const { p, shape, img } = base()
    expect(flipLayer(p, shape.id, 'x')).toEqual(p)
    const locked = { ...p, layers: p.layers.map((l) => (l.id === img.id ? { ...l, locked: true } : l)) }
    expect(flipLayer(locked, img.id, 'x')).toEqual(locked)
  })
})

import { alignMany, distributeMany, removeMany } from '../layerOps'
import type { Layer } from '../model'

const boxes = () => {
  let p = createProject(1000, 600)
  const mk = (x: number, y: number, w: number, h: number): Layer => ({ ...makeShapeLayer(p, 'rect'), x, y, w, h })
  const a = mk(0, 0, 100, 50), b = mk(130, 100, 100, 80), c = mk(800, 300, 100, 60)
  p = { ...p, layers: [a, b, c] }
  return { p, a, b, c }
}
const at = (p: ReturnType<typeof boxes>['p'], id: string) => p.layers.find((l) => l.id === id)!

describe('several layers at once', () => {
  it('aligns to the group edge or middle, not the canvas', () => {
    const { p, a, b, c } = boxes()
    const left = alignMany(p, [a.id, b.id, c.id], 'left')
    expect([at(left, a.id).x, at(left, b.id).x, at(left, c.id).x]).toEqual([0, 0, 0])
    const bottom = alignMany(p, [a.id, b.id, c.id], 'bottom')
    expect(at(bottom, a.id).y + 50).toBe(360)
    expect(at(bottom, c.id).y + 60).toBe(360)
    const mid = alignMany(p, [a.id, c.id], 'middle')
    expect(at(mid, a.id).y + 25).toBe(at(mid, c.id).y + 30)
  })
  it('needs two unlocked layers', () => {
    const { p, a, b } = boxes()
    expect(alignMany(p, [a.id], 'left')).toBe(p)
    const locked = { ...p, layers: p.layers.map((l) => (l.id === b.id ? { ...l, locked: true } : l)) }
    expect(alignMany(locked, [a.id, b.id], 'right')).toBe(locked)
  })
  it('distributes with equal gaps and keeps the outer two in place', () => {
    const { p, a, b, c } = boxes()
    const d = distributeMany(p, [a.id, b.id, c.id], 'x')
    expect(at(d, a.id).x).toBe(0)
    expect(at(d, c.id).x).toBe(800)
    const gap1 = at(d, b.id).x - (at(d, a.id).x + 100), gap2 = at(d, c.id).x - (at(d, b.id).x + 100)
    expect(Math.abs(gap1 - gap2)).toBeLessThanOrEqual(1)
    expect(distributeMany(p, [a.id, b.id], 'x')).toBe(p)
  })
  it('removes only unlocked layers', () => {
    const { p, a, b, c } = boxes()
    const locked = { ...p, layers: p.layers.map((l) => (l.id === b.id ? { ...l, locked: true } : l)) }
    const r = removeMany(locked, [a.id, b.id])
    expect(r.layers.map((l) => l.id)).toEqual([b.id, c.id])
  })
})
