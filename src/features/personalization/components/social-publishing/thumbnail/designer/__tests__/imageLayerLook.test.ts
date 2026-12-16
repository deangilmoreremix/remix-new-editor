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
    // The picture must really get darker; equal values would mean the renderer ignored the adjustment.
    expect(dim[0]).toBeLessThan(base[0])
  })
  it('a shadow never fills a transparent picture with black', () => {
    let p = createProject(600, 400)
    p = { ...p, background: { ...p.background, mode: 'solid', color: '#ffffff' } }
    // A picture that is fully transparent in its left half.
    const k = createCanvas(200, 200), kx = k.getContext('2d'); kx.fillStyle = '#ff0000'; kx.fillRect(100, 0, 100, 200)
    const l = { ...makeImageLayer(p, 'img', 200, 200, 'photo'), x: 200, y: 100, w: 200, h: 200, fit: 'cover' as const, mask: 'rounded' as const, shadow: { color: 'rgba(0,0,0,0.8)', blur: 10, offsetX: 0, offsetY: 14 } }
    p = addLayer(p, l as never)
    const c = createCanvas(600, 400), ctx = c.getContext('2d')
    renderProject(ctx as never, p, { img: k as never })
    // Inside the frame, in the transparent half: the white design, not a black backing.
    expect(px(ctx, 230, 200).slice(0, 3)).toEqual([255, 255, 255])
    // The shadow still shows below the frame.
    expect(px(ctx, 300, 310)[0]).toBeLessThan(200)
  })
})
