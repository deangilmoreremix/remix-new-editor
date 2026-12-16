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
