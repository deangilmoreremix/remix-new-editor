import { describe, expect, it } from 'vitest'
import { boundsOf } from '../groupOps'
import { addLayer, createProject, makeShapeLayer, updateLayer, type DesignProject } from '../model'
import { snapLines, snapMove } from '../snapGuides'

/** A 1000 x 500 canvas with plain rectangles at known places. */
const rect = (p: DesignProject, x: number, y: number, w: number, h: number, patch: object = {}) => {
  const l = { ...makeShapeLayer(p, 'rect'), x, y, w, h, ...patch }
  return { project: addLayer(p, l), id: l.id }
}
const blank = () => createProject(1000, 500, {})

describe('snapping while dragging', () => {
  it('pulls the centre of a layer onto the canvas centre when it is close', () => {
    const { project, id } = rect(blank(), 0, 0, 100, 100)
    const r = snapMove(project, [id], { x: 447, y: 203, w: 100, h: 100 }, 8) // centre is 497 x 253: 3 and -3 away
    expect(r.dx).toBe(3)
    expect(r.dy).toBe(-3)
    expect(r.guides.map((g) => `${g.axis}:${g.at}`).sort()).toEqual(['x:500', 'y:250'])
  })

  it('does not move anything farther away than the threshold', () => {
    const { project, id } = rect(blank(), 0, 0, 100, 100)
    const r = snapMove(project, [id], { x: 420, y: 100, w: 100, h: 100 }, 8)
    expect(r).toEqual({ dx: 0, dy: 0, guides: [] })
  })

  it('snaps to the canvas edges', () => {
    const { project, id } = rect(blank(), 300, 100, 100, 100)
    const r = snapMove(project, [id], { x: 4, y: 402, w: 100, h: 100 }, 8) // left edge 4 from 0; bottom 502 is 2 past 500
    expect(r.dx).toBe(-4)
    expect(r.dy).toBe(-2)
  })

  it('snaps to the edges and centre of another layer, and joins guides at the same position', () => {
    const a = rect(blank(), 600, 50, 200, 100) // edges 600/800, centre 700; top 50, bottom 150, middle 100
    const b = rect(a.project, 0, 0, 100, 100)
    const r = snapMove(b.project, [b.id], { x: 597, y: 300, w: 100, h: 100 }, 8) // left edge 597 is 3 short of 600; right edge 697 is 3 short of the centre 700
    expect(r.dx).toBe(3) // pulled 3 to the right, so the left edge sits on 600 (and the right edge on 700)
    const x600 = r.guides.find((g) => g.axis === 'x' && g.at === 600)
    expect(x600).toBeTruthy()
    expect(x600!.from).toBeLessThanOrEqual(50) // the guide spans both layers
    expect(x600!.to).toBeGreaterThanOrEqual(400)
  })

  it('never snaps a layer to itself or to the other members it is moving with', () => {
    const a = rect(blank(), 100, 100, 100, 100)
    const b = rect(a.project, 300, 100, 100, 100)
    const r = snapMove(b.project, [a.id, b.id], { x: 101, y: 100, w: 300, h: 100 }, 8)
    expect(snapLines(b.project, [a.id, b.id]).xs.length).toBe(3) // only the canvas lines
    expect(r.dx).toBe(0)
  })

  it('ignores hidden layers', () => {
    const a = rect(blank(), 600, 50, 200, 100, { hidden: true })
    const b = rect(a.project, 0, 0, 100, 100)
    const r = snapMove(b.project, [b.id], { x: 598, y: 300, w: 100, h: 100 }, 8)
    expect(r.dx).toBe(0)
  })

  it('uses the outline of a turned layer, not its unturned box', () => {
    let p = rect(blank(), 0, 0, 100, 100).project
    const turned = rect(p, 300, 200, 200, 40)
    p = updateLayer(turned.project, turned.id, { rotation: 90 })
    const b = boundsOf(p.layers.filter((l) => l.id === turned.id))!
    expect(Math.round(b.w)).toBe(40) // turned a quarter: now tall and thin
    const other = rect(p, 0, 0, 50, 50)
    const r = snapMove(other.project, [other.id], { x: b.x + b.w + 3, y: 300, w: 50, h: 50 }, 8) // 3 right of the turned outline's right edge
    expect(r.dx).toBeCloseTo(-3, 5)
  })
})
