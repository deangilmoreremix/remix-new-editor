import { describe, it, expect } from 'vitest'
import { clipPathSupported, parseClipPath } from '../designs/webExportCompat/clipPathCanvas'
import { canvasBlendOperation, gradientLayers, isPlainTile, layerValue, backgroundTile, unpaintableRich } from '../designs/webExportCompat/richCardCanvas'

const box = { left: 10, top: 20, width: 200, height: 100 }

describe('parseClipPath', () => {
  it('none and unknown values give null', () => {
    expect(parseClipPath('none', box)).toBeNull()
    expect(parseClipPath('url(#a)', box)).toBeNull()
    expect(parseClipPath('inset(10px) border-box', box)).toBeNull()
    expect(parseClipPath('polygon(0 0, calc(100% - 1px) 0, 50% 100%)', box)).toBeNull()
  })
  it('polygon in the reference box, with the fill rule', () => {
    const s = parseClipPath('polygon(50% 0%, 100% 100%, 0% 100%)', box)
    expect(s?.evenodd).toBe(false)
    expect(s?.ops).toEqual([{ op: 'M', x: 110, y: 20 }, { op: 'L', x: 210, y: 120 }, { op: 'L', x: 10, y: 120 }, { op: 'Z' }])
    expect(parseClipPath('polygon(evenodd, 0px 0px, 10px 0px, 10px 10px)', box)?.evenodd).toBe(true)
    expect(parseClipPath('polygon(0 0, 10px 0)', box)).toBeNull()
  })
  it('inset with sides and rounded corners', () => {
    const s = parseClipPath('inset(10px 20px 30px 40px round 8px)', box)
    expect(s?.ops).toEqual([{ op: 'roundRect', x: 50, y: 30, w: 140, h: 60, radii: [8, 8, 8, 8] }])
    expect(parseClipPath('inset(10%)', box)?.ops).toEqual([{ op: 'roundRect', x: 30, y: 30, w: 160, h: 80, radii: [0, 0, 0, 0] }])
    expect(parseClipPath('inset(60px)', box)?.ops).toEqual([])
  })
  it('circle and ellipse: closest-side default, percentages, `at`', () => {
    expect(parseClipPath('circle(50% at 50% 50%)', box)?.ops).toEqual([{ op: 'ellipse', cx: 110, cy: 70, rx: Math.sqrt((200 * 200 + 100 * 100) / 2) / 2, ry: Math.sqrt((200 * 200 + 100 * 100) / 2) / 2 }])
    expect(parseClipPath('circle(closest-side at 50% 50%)', box)?.ops).toEqual([{ op: 'ellipse', cx: 110, cy: 70, rx: 50, ry: 50 }])
    expect(parseClipPath('ellipse(40px 20px at 10px 20px)', box)?.ops).toEqual([{ op: 'ellipse', cx: 20, cy: 40, rx: 40, ry: 20 }])
    expect(parseClipPath('ellipse(40px at 10px 20px)', box)).toBeNull()
  })
  it('path() keeps the svg string, in the box\'s own coordinates', () => {
    const s = parseClipPath('path("M 0 0 L 100 0 L 50 80 Z")', box)
    expect(s?.svgPath).toBe('M 0 0 L 100 0 L 50 80 Z')
    expect(parseClipPath('path(evenodd, "M0 0H10V10Z")', box)).toMatchObject({ evenodd: true, svgPath: 'M0 0H10V10Z' })
  })
  it('clipPathSupported', () => {
    expect(clipPathSupported('none')).toBe(true)
    expect(clipPathSupported('circle(50% at 50% 50%)')).toBe(true)
    expect(clipPathSupported('url(#x)')).toBe(false)
  })
})

describe('canvasBlendOperation', () => {
  it('maps the separable and non-separable CSS blend modes to the canvas operation of the same name', () => {
    for (const m of ['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']) expect(canvasBlendOperation(m)).toBe(m)
    expect(canvasBlendOperation('normal')).toBeNull()
    expect(canvasBlendOperation('plus-lighter')).toBe('plus-lighter') // final35 painter keeps it
  })
})

describe('gradient layers', () => {
  it('splits several linear-gradient layers and rejects anything else', () => {
    expect(gradientLayers('linear-gradient(red, blue), linear-gradient(90deg, rgb(0, 0, 0) 0%, rgb(9, 9, 9) 100%)')).toHaveLength(2)
    expect(gradientLayers('linear-gradient(red, blue), url("a.png")')).toBeNull()
    expect(gradientLayers('radial-gradient(red, blue)')).toBeNull()
    expect(gradientLayers('none')).toBeNull()
  })
  it('cycles a short list over the layers', () => {
    expect(layerValue('10px 10px, 20px 20px', 0, 'auto')).toBe('10px 10px')
    expect(layerValue('10px 10px, 20px 20px', 3, 'auto')).toBe('20px 20px')
    expect(layerValue('', 1, 'auto')).toBe('auto')
  })
  it('a plain tile covers the whole positioning area', () => {
    const t = backgroundTile('auto', '0% 0%', 'repeat', 100, 60, 100, 60)!
    expect(isPlainTile(t, 100, 60)).toBe(true)
    expect(isPlainTile(backgroundTile('20px 20px', '0% 0%', 'repeat', 100, 60, 100, 60)!, 100, 60)).toBe(false)
  })
  it('unpaintableRich accepts tiled gradient layers and a supported clip-path', () => {
    const plain = {
      filter: 'none', transform: 'none', boxShadow: 'none', clipPath: 'none', backgroundImage: 'none', mixBlendMode: 'normal', textDecorationLine: 'none',
      borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px',
      borderTopStyle: 'none', borderRightStyle: 'none', borderBottomStyle: 'none', borderLeftStyle: 'none',
      borderTopColor: 'rgb(0, 0, 0)', borderRightColor: 'rgb(0, 0, 0)', borderBottomColor: 'rgb(0, 0, 0)', borderLeftColor: 'rgb(0, 0, 0)',
    }
    expect(unpaintableRich({ ...plain, backgroundImage: 'linear-gradient(red, blue), linear-gradient(90deg, red, blue)' }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, clipPath: 'url(#x)' }, false)).toBe('clip-path')
    expect(unpaintableRich({ ...plain, mixBlendMode: 'multiply' }, true)).toMatch(/mix-blend-mode/)
    expect(unpaintableRich({ ...plain, mixBlendMode: 'multiply' }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, mixBlendMode: 'banana' }, false)).toMatch(/mix-blend-mode/)
  })
})
