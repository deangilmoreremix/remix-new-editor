import { describe, expect, it } from 'vitest'
import { addLayer, createProject, makeShapeLayer, makeTextLayer, removeLayer, updateLayer } from '../../model'
import { diffProjects } from '../projectDiff'

describe('diffProjects', () => {
  it('is empty for identical designs', () => {
    const p = addLayer(createProject(1280, 720), makeTextLayer(createProject(1280, 720), 'headline', 'Hello'))
    expect(diffProjects(p, structuredClone(p))).toEqual([])
  })
  it('says what changed in plain words', () => {
    const base = createProject(1280, 720)
    const t = makeTextLayer(base, 'headline', 'Hi Priya')
    const s = makeShapeLayer(base, 'badge')
    const a = addLayer(addLayer(base, t), s)
    let b = updateLayer(a, t.id, { text: 'Hi Sam', x: t.x + 40 } as never)
    b = removeLayer(b, s.id)
    b = addLayer(b, { ...makeShapeLayer(base, 'arrow'), name: 'Arrow 1' })
    b = { ...b, background: { ...b.background, color: '#ff0000' } }
    const d = diffProjects(a, b)
    expect(d).toContain('"Headline": wording changed from "Hi Priya" to "Hi Sam", moved')
    expect(d.some((x) => x.startsWith('Removed shape'))).toBe(true)
    expect(d).toContain('Added shape "Arrow 1"')
    expect(d.some((x) => /Background/.test(x))).toBe(true)
  })
  it('pairs same-named layers when a template is applied again and the ids change', () => {
    const base = createProject(1280, 720)
    const h1 = { ...makeTextLayer(base, 'headline', 'Hi'), id: 'old-1' }
    const h2 = { ...makeTextLayer(base, 'headline', 'Hi Priya'), id: 'new-1' }
    expect(diffProjects(addLayer(base, h1), addLayer(base, h2))).toEqual(['"Headline": wording changed from "Hi" to "Hi Priya"'])
  })
  it('notices a reorder and a size change, and caps long lists', () => {
    const base = createProject(1280, 720)
    const l1 = makeShapeLayer(base, 'rect'), l2 = makeShapeLayer(base, 'circle')
    const a = addLayer(addLayer(base, l1), l2)
    const b = { ...a, layers: [l2, l1], width: 1080, height: 1080 }
    const d = diffProjects(a, b)
    expect(d).toContain('Layer order changed')
    expect(d[0]).toBe('Size changed from 1280 × 720 to 1080 × 1080')
    let big = base
    for (let i = 0; i < 60; i++) big = addLayer(big, makeShapeLayer(base, 'rect'))
    const many = diffProjects(base, big)
    expect(many).toHaveLength(41)
    expect(many[40]).toBe('…and 20 more changes')
  })
})
