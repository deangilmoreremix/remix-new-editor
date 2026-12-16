import { describe, expect, it } from 'vitest'
import { addLayer, createProject, makeShapeLayer, makeTextLayer, type DesignProject, type Layer } from '../model'
import { boundsOf, duplicateMany, expandToGroups, groupLayers, groupsIn, layersInRect, moveMany, renameGroup, reorderMany, rotateMany, scaleMany, setHiddenMany, setLockedMany, ungroup } from '../groupOps'

const at = (p: DesignProject, l: Layer, x: number, y: number, w = 100, h = 50): [DesignProject, Layer] => { const m = { ...l, x, y, w, h, rotation: 0 } as Layer; return [addLayer(p, m), m] }
function scene() {
  let p = createProject(1280, 720)
  const [p1, a] = at(p, makeShapeLayer(p, 'rect'), 100, 100); p = p1
  const [p2, b] = at(p, makeShapeLayer(p, 'circle'), 300, 100); p = p2
  const [p3, c] = at(p, makeTextLayer(p, 'headline', 'Hi'), 600, 400); p = p3
  return { p, a, b, c }
}

describe('grouping', () => {
  it('groups two or more layers and refuses fewer', () => {
    const { p, a, b } = scene()
    expect(groupLayers(p, [a.id]).groupId).toBeNull()
    const g = groupLayers(p, [a.id, b.id], 'Badges')
    expect(g.groupId).toBeTruthy(); expect(groupsIn(g.project)).toEqual([{ id: g.groupId, name: 'Badges', ids: [a.id, b.id] }])
  })
  it('a group is always selected whole, and ungroup frees the layers', () => {
    const { p, a, b, c } = scene()
    const g = groupLayers(p, [a.id, b.id])
    expect(expandToGroups(g.project, [a.id])).toEqual([a.id, b.id])
    expect(expandToGroups(g.project, [c.id])).toEqual([c.id])
    const u = ungroup(g.project, g.groupId as string)
    expect(groupsIn(u)).toEqual([]); expect(u.layers.every((l) => !('groupId' in l) && !('groupName' in l))).toBe(true)
  })
  it('renames, and regrouping moves a layer to the new group', () => {
    const { p, a, b, c } = scene()
    const g1 = groupLayers(p, [a.id, b.id], 'One')
    const g2 = groupLayers(g1.project, [b.id, c.id], 'Two')
    expect(groupsIn(renameGroup(g2.project, g2.groupId as string, ' Renamed ')).find((g) => g.id === g2.groupId)?.name).toBe('Renamed')
    expect(g2.project.layers.find((l) => l.id === b.id)?.groupId).toBe(g2.groupId)
  })
  it('keeps each layer\'s own properties when grouped and ungrouped', () => {
    const { p, a, b } = scene()
    const round = ungroup(groupLayers(p, [a.id, b.id]).project, groupLayers(p, [a.id, b.id]).groupId as string)
    expect(round.layers.map((l) => [l.x, l.y, l.w, l.h])).toEqual(p.layers.map((l) => [l.x, l.y, l.w, l.h]))
  })
})

describe('moving, scaling and turning together', () => {
  it('moves every member by the same amount and keeps the set on the canvas', () => {
    const { p, a, b } = scene()
    const m = moveMany(p, [a.id, b.id], 50, 20)
    expect(m.layers[0].x).toBe(150); expect(m.layers[1].x).toBe(350); expect(m.layers[1].y).toBe(120)
    const far = moveMany(p, [a.id, b.id], 99999, 0)
    expect(boundsOf(far.layers.slice(0, 2))!.x + boundsOf(far.layers.slice(0, 2))!.w / 2).toBeLessThanOrEqual(1280)
  })
  it('scales proportionally about a point: every size and gap grows by the same factor', () => {
    const { p, a, b } = scene()
    const before = boundsOf([a, b])!
    const s = scaleMany(p, [a.id, b.id], { x: before.x, y: before.y }, 2)
    const after = boundsOf(s.layers.slice(0, 2))!
    expect(after.w).toBeCloseTo(before.w * 2, 0); expect(after.h).toBeCloseTo(before.h * 2, 0)
    expect(after.x).toBeCloseTo(before.x, 0); expect(after.y).toBeCloseTo(before.y, 0)
  })
  it('scales text size with the group', () => {
    const { p, c } = scene()
    const s = scaleMany(p, [c.id], { x: 0, y: 0 }, 0.5)
    expect((s.layers[2] as { fontSize: number }).fontSize).toBeCloseTo((c as { fontSize: number }).fontSize * 0.5, 0)
  })
  it('turns the set about its centre: the box centre stays, each layer turns by the angle', () => {
    const { p, a, b } = scene()
    const before = boundsOf([a, b])!
    const r = rotateMany(p, [a.id, b.id], 90)
    expect(r.layers[0].rotation).toBe(90); expect(r.layers[1].rotation).toBe(90)
    const after = boundsOf(r.layers.slice(0, 2))!
    expect(after.x + after.w / 2).toBeCloseTo(before.x + before.w / 2, 0); expect(after.y + after.h / 2).toBeCloseTo(before.y + before.h / 2, 0)
    expect(after.w).toBeCloseTo(before.h, 0)
  })
})

describe('duplicate, lock, hide and order', () => {
  it('duplicates a group as a new group with new ids', () => {
    const { p, a, b } = scene()
    const g = groupLayers(p, [a.id, b.id])
    const d = duplicateMany(g.project, [a.id, b.id])
    expect(d.ids).toHaveLength(2); expect(d.project.layers).toHaveLength(5)
    const gs = groupsIn(d.project); expect(gs).toHaveLength(2); expect(new Set(gs.map((x) => x.id)).size).toBe(2)
    expect(d.project.layers.filter((l) => d.ids.includes(l.id)).every((l) => !l.locked)).toBe(true)
  })
  it('locks and hides the whole set', () => {
    const { p, a, b } = scene()
    expect(setLockedMany(p, [a.id, b.id], true).layers.map((l) => l.locked)).toEqual([true, true, false])
    expect(setHiddenMany(p, [a.id], true).layers.map((l) => l.hidden)).toEqual([true, false, false])
  })
  it('orders the block while keeping its inner order', () => {
    const { p, a, b, c } = scene()
    const ids = (q: DesignProject) => q.layers.map((l) => l.id)
    expect(ids(reorderMany(p, [a.id, b.id], 'front'))).toEqual([c.id, a.id, b.id])
    expect(ids(reorderMany(p, [b.id, c.id], 'back'))).toEqual([b.id, c.id, a.id])
    expect(ids(reorderMany(p, [a.id, b.id], 'forward'))).toEqual([c.id, a.id, b.id])
    expect(ids(reorderMany(p, [b.id, c.id], 'backward'))).toEqual([b.id, c.id, a.id])
    expect(ids(reorderMany(p, [a.id], 'backward'))).toEqual([a.id, b.id, c.id])
  })
})

describe('layersInRect (drag-to-select)', () => {
  it('selects layers the rectangle touches, in any zoom (it works in canvas pixels), and skips hidden or locked ones', () => {
    const { p: p0, a, b, c } = scene()
    let p = p0
    expect(layersInRect(p, { x: 90, y: 90, w: 230, h: 80 }).sort()).toEqual([a.id, b.id].sort())
    expect(layersInRect(p, { x: 0, y: 0, w: 50, h: 50 })).toEqual([])
    p = setLockedMany(p, [b.id], true)
    expect(layersInRect(p, { x: 90, y: 90, w: 230, h: 80 })).toEqual([a.id])
    p = setHiddenMany(p, [c.id], true)
    expect(layersInRect(p, { x: 0, y: 0, w: 1280, h: 720 })).toEqual([a.id])
  })
  it('counts a turned layer by its turned outline', () => {
    const { p, a } = scene()
    const t = rotateMany(p, [a.id], 90)
    const box = boundsOf([t.layers[0]])!
    expect(layersInRect(t, { x: box.x + 1, y: box.y + 1, w: 2, h: 2 })).toEqual([a.id])
  })
})
