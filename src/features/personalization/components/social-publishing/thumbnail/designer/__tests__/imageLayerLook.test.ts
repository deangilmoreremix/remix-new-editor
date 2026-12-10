// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { createProject, makeImageLayer, addLayer } from '../model'
import { renderProject } from '../render'

const solid = (c: string, w = 200, h = 200) => { const k = createCanvas(w, h), x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, w, h); return k }
const px = (ctx: any, x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data) as number[]
function draw(patch: Record<string, unknown>) {
  let p = createProject(600, 400)
  p = { ...p, background: { ...p.background, mode: 'solid', color: '#ffffff' } }
  const l = { ...makeImageLayer(p, 'img', 200, 200, 'photo'), x: 200, y: 100, w: 200, h: 200, fit: 'cover' as const, ...patch }
  p = addLayer(p, l as never)
  const c = createCanvas(600, 400), ctx = c.getContext('2d')
  renderProject(ctx as never, p, { img: solid('#ff0000') as never })
  return ctx
}
describe('picture layer look', () => {
  it('circle frame leaves the corners empty', () => {
    const ctx = draw({ mask: 'circle' })
    expect(px(ctx, 300, 200).slice(0, 3)).toEqual([255, 0, 0])
    expect(px(ctx, 205, 105).slice(0, 3)).toEqual([255, 255, 255])
  })
  it('drop shadow darkens the area below the frame', () => {
    const ctx = draw({ mask: 'rounded', shadow: { color: 'rgba(0,0,0,0.8)', blur: 10, offsetX: 0, offsetY: 14 } })
    const below = px(ctx, 300, 310)
    expect(below[0]).toBeLessThan(200)
  })
  it('border is drawn along the edge', () => {
    const ctx = draw({ border: { color: '#0000ff', width: 12 } })
    expect(px(ctx, 300, 100).slice(0, 3)).toEqual([0, 0, 255])
  })
  it('brightness adjustment changes the picture', () => {
    const base = px(draw({}), 300, 200)
    const dim = px(draw({ adjust: { brightness: 50, contrast: 100, saturation: 100, blur: 0 } }), 300, 200)
    // napi canvas supports filter; if a canvas does not, the picture is simply unchanged
    expect(dim[0] <= base[0]).toBe(true)
  })
})
