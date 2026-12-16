import { describe, expect, it } from 'vitest'
import { createProject, addLayer, sanitizeProject } from '../../model'
import { renderProject } from '../../render'
import { ANNOTATIONS, makeAnnotation } from '../annotations'

describe('annotation layers', () => {
  it('builds every kind with a unique id, valid geometry and a readable name', () => {
    let p = createProject(1280, 720)
    const ids = new Set<string>()
    for (const a of ANNOTATIONS) {
      const l = makeAnnotation(p, a.kind, { text: 'Look' })
      expect(ids.has(l.id)).toBe(false); ids.add(l.id)
      expect(l.w).toBeGreaterThan(0); expect(l.h).toBeGreaterThan(0)
      expect(l.name.length).toBeGreaterThan(2)
      p = addLayer(p, l)
    }
    expect(p.layers).toHaveLength(ANNOTATIONS.length)
    const back = sanitizeProject(JSON.parse(JSON.stringify(p)))
    expect(back?.layers).toHaveLength(ANNOTATIONS.length)          // every kind, spotlight included, survives save and reopen
  })
  it('numbers markers one after another', () => {
    let p = createProject(1280, 720)
    for (let i = 0; i < 3; i++) p = addLayer(p, makeAnnotation(p, 'marker'))
    expect(p.layers.map((l) => (l.kind === 'shape' ? l.label : ''))).toEqual(['1', '2', '3'])
  })
  it('recolours with a valid hex only and shows the callout wording and web address', () => {
    const p = createProject(1280, 720)
    expect((makeAnnotation(p, 'box', { color: '#00ff00' }) as { stroke: string }).stroke).toBe('#00ff00')
    expect((makeAnnotation(p, 'box', { color: 'url(javascript:1)' }) as { stroke: string }).stroke).toBe('#ef4444')
    expect((makeAnnotation(p, 'callout', { text: 'Slow page' }) as { text: string }).text).toBe('Slow page')
    expect((makeAnnotation(p, 'url', { text: 'nairdental.com' }) as { text: string }).text).toBe('nairdental.com')
  })
  it('draws a spotlight that dims the outside and leaves the opening clear', () => {
    let p = createProject(200, 100, { mode: 'solid', color: '#ffffff' })
    const s = makeAnnotation(p, 'spotlight')
    p = addLayer(p, { ...s, x: 60, y: 30, w: 80, h: 40, strokeWidth: 0 })
    const c = document.createElement('canvas'); c.width = 200; c.height = 100
    const ctx = c.getContext('2d')
    if (!ctx || typeof ctx.getImageData !== 'function') return    // jsdom without a canvas: covered by the browser run
    renderProject(ctx, p, {})
    const out = ctx.getImageData(10, 10, 1, 1).data, inside = ctx.getImageData(100, 50, 1, 1).data
    expect(out[0]).toBeLessThan(140); expect(inside[0]).toBeGreaterThan(240)
  })
})
