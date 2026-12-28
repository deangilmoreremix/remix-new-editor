import { describe, it, expect } from 'vitest'
import { backgroundLayers, backgroundTile, canvasBlendOperation, canvasFilter, final35Feature, insetShadowHole, parseClipPath, plainGradientLayer, canvasShadowBlur, filterBleeds, parseBackgroundUrl, parseBorder, parseBoxShadows, shadowShape, tileStarts, unpaintableRich } from '../designs/webExportCompat/richCardCanvas'

const side = (w: string, style = 'solid', color = 'rgb(255, 255, 255)') => ({ w, style, color })
const border = (t = side('0px', 'none'), r = t, b = t, l = t, image = 'none') => ({
  borderTopWidth: t.w, borderRightWidth: r.w, borderBottomWidth: b.w, borderLeftWidth: l.w,
  borderTopStyle: t.style, borderRightStyle: r.style, borderBottomStyle: b.style, borderLeftStyle: l.style,
  borderTopColor: t.color, borderRightColor: r.color, borderBottomColor: b.color, borderLeftColor: l.color,
  borderImageSource: image,
})

describe('parseBorder', () => {
  it('no border: null', () => {
    expect(parseBorder(border())).toBeNull()
    expect(parseBorder(border(side('4px', 'none')))).toBeNull()
  })
  it('uniform solid border', () => {
    expect(parseBorder(border(side('6px')))).toEqual({ widths: { top: 6, right: 6, bottom: 6, left: 6 }, color: 'rgb(255, 255, 255)' })
  })
  it('different widths of one colour are kept per side; an undrawn side counts 0', () => {
    expect(parseBorder(border(side('3px'), side('3px'), side('3px'), side('8px')))).toMatchObject({ widths: { top: 3, right: 3, bottom: 3, left: 8 } })
    expect(parseBorder(border(side('3px'), side('0px', 'none'), side('3px'), side('0px', 'none')))).toMatchObject({ widths: { top: 3, right: 0, bottom: 3, left: 0 } })
  })
  it('dashed, two colours and border-image are not painted', () => {
    expect(parseBorder(border(side('2px', 'dashed')))).toBe('unsupported')
    expect(parseBorder(border(side('2px'), side('2px', 'solid', 'rgb(0, 0, 0)')))).toBe('unsupported')
    expect(parseBorder(border(side('2px'), undefined, undefined, undefined, 'linear-gradient(red, blue)'))).toBe('unsupported')
  })
})

describe('parseBoxShadows', () => {
  it('none and empty give an empty list', () => {
    expect(parseBoxShadows('none')).toEqual([])
    expect(parseBoxShadows('')).toEqual([])
  })
  it('computed form: colour first, then x y blur spread', () => {
    expect(parseBoxShadows('rgba(0, 0, 0, 0.65) 4px 10px 22px 2px')).toEqual([{ inset: false, x: 4, y: 10, blur: 22, spread: 2, color: 'rgba(0, 0, 0, 0.65)' }])
  })
  it('several shadows, the colour may be last, blur and spread default to 0, inset is flagged', () => {
    const list = parseBoxShadows('rgba(0, 0, 0, 0.5) 0px 8px, 0px 0px 10px rgb(255, 255, 255), inset 1px 1px 0px 0px #fff')
    expect(list).toHaveLength(3)
    expect(list![0]).toMatchObject({ x: 0, y: 8, blur: 0, spread: 0 })
    expect(list![1]).toMatchObject({ blur: 10, color: 'rgb(255, 255, 255)' })
    expect(list![2].inset).toBe(true)
  })
  it('a malformed value is null', () => {
    expect(parseBoxShadows('4px')).toBeNull()
  })
})

describe('shadow geometry', () => {
  it('the CSS blur radius and the canvas shadowBlur are the same Gaussian (sigma = value / 2): only the device scale applies', () => {
    expect(canvasShadowBlur(20, 1)).toBe(20)
    expect(canvasShadowBlur(20, 0.8)).toBeCloseTo(16)
    expect(canvasShadowBlur(-5, 2)).toBe(0)
  })
  it('spread grows the box and its radius, a negative spread shrinks them (never below 0)', () => {
    expect(shadowShape({ left: 10, top: 20, width: 100, height: 50 }, 8, 4)).toEqual({ left: 6, top: 16, width: 108, height: 58, radius: 12 })
    expect(shadowShape({ left: 10, top: 20, width: 100, height: 50 }, 8, -10)).toMatchObject({ left: 20, top: 30, width: 80, height: 30, radius: 0 })
    expect(shadowShape({ left: 0, top: 0, width: 10, height: 10 }, 0, 3).radius).toBe(0)
  })
})

describe('parseBackgroundUrl', () => {
  it('quoted, single-quoted and bare url()', () => {
    expect(parseBackgroundUrl('url("https://a.test/x.png")')).toBe('https://a.test/x.png')
    expect(parseBackgroundUrl("url('x.png')")).toBe('x.png')
    expect(parseBackgroundUrl('url(x.png)')).toBe('x.png')
  })
  it('a data: url with commas and parentheses stays one layer', () => {
    const d = 'data:image/svg+xml;utf8,<svg xmlns="x"><rect fill="rgb(1,2,3)"/></svg>'
    expect(parseBackgroundUrl(`url("${d.replace(/"/g, '\\"')}")`)).toBe(d)
  })
  it('gradients, none and several layers are not a single url', () => {
    expect(parseBackgroundUrl('linear-gradient(red, blue)')).toBeNull()
    expect(parseBackgroundUrl('none')).toBeNull()
    expect(parseBackgroundUrl('url("a.png"), url("b.png")')).toBeNull()
    expect(parseBackgroundUrl('url("a.png"), linear-gradient(red, blue)')).toBeNull()
  })
})

describe('backgroundTile', () => {
  it('cover centres the enlarged picture (400x300 on 200x200: 266.67 x 200, x -33.33)', () => {
    const t = backgroundTile('cover', '50% 50%', 'no-repeat', 200, 200, 400, 300)!
    expect(t.w).toBeCloseTo(266.667, 2)
    expect(t.h).toBeCloseTo(200)
    expect(t.x).toBeCloseTo(-33.333, 2)
    expect(t.y).toBeCloseTo(0)
    expect(t.repeatX).toBe(false)
  })
  it('contain, with a position in % of the free space', () => {
    const t = backgroundTile('contain', '20% 80%', 'no-repeat', 200, 100, 100, 100)!
    expect(t).toMatchObject({ w: 100, h: 100, x: 20, y: 0 })
    const u = backgroundTile('contain', '20% 80%', 'no-repeat', 100, 200, 100, 100)!
    expect(u).toMatchObject({ w: 100, h: 100, x: 0, y: 80 })
  })
  it('auto uses the natural size; one length keeps the ratio; px and % positions', () => {
    expect(backgroundTile('auto', '0px 0px', 'repeat', 300, 300, 40, 20)).toMatchObject({ w: 40, h: 20, x: 0, y: 0, repeatX: true, repeatY: true })
    expect(backgroundTile('100px auto', '10px 5px', 'repeat-x', 300, 300, 40, 20)).toMatchObject({ w: 100, h: 50, x: 10, y: 5, repeatX: true, repeatY: false })
    expect(backgroundTile('50% 25%', '0% 0%', 'no-repeat', 200, 100, 10, 10)).toMatchObject({ w: 100, h: 25 })
  })
  it('space / round, keywords other than the above and bad sizes are not drawn', () => {
    expect(backgroundTile('cover', '50% 50%', 'space', 10, 10, 5, 5)).toBeNull()
    expect(backgroundTile('cover', 'left top', 'no-repeat', 10, 10, 5, 5)).toBeNull()
    expect(backgroundTile('cover', '0% 0%', 'no-repeat', 10, 10, 0, 5)).toBeNull()
    expect(backgroundTile('foo', '0% 0%', 'no-repeat', 10, 10, 5, 5)).toBeNull()
  })
})

describe('tileStarts', () => {
  it('no-repeat is one tile at its position', () => {
    expect(tileStarts(-33.3, 266, 200, false)).toEqual([-33.3])
  })
  it('repeat covers the area from the first tile that reaches it', () => {
    expect(tileStarts(5, 40, 100, true)).toEqual([-35, 5, 45, 85])
    expect(tileStarts(-10, 300, 200, true)).toEqual([-10])
  })
  it('too many tiles is refused', () => {
    expect(tileStarts(0, 1, 100000, true)).toBeNull()
  })
})

describe('canvasFilter', () => {
  it('none and empty pass through', () => {
    expect(canvasFilter('none', 2)).toBe('none')
    expect(canvasFilter('', 2)).toBe('none')
  })
  it('lengths are scaled to device px; amounts are not', () => {
    expect(canvasFilter('blur(4px) grayscale(0.5)', 0.5)).toBe('blur(2px) grayscale(0.5)')
    expect(canvasFilter('drop-shadow(rgba(0, 0, 0, 0.7) 3px 6px 8px)', 2)).toBe('drop-shadow(rgba(0, 0, 0, 0.7) 6px 12px 16px)')
    expect(canvasFilter('brightness(0.8) saturate(1.5) hue-rotate(25deg)', 3)).toBe('brightness(0.8) saturate(1.5) hue-rotate(25deg)')
  })
  it('url() filters and unknown functions are refused', () => {
    expect(canvasFilter('url(#f)', 1)).toBeNull()
    expect(canvasFilter('blur(2px) foo(1)', 1)).toBeNull()
  })
  it('filterBleeds: blur and drop-shadow reach beyond the painted area', () => {
    expect(filterBleeds('blur(2px)')).toBe(true)
    expect(filterBleeds('grayscale(1) drop-shadow(0 0 4px red)')).toBe(true)
    expect(filterBleeds('grayscale(1) contrast(1.2)')).toBe(false)
    expect(filterBleeds('none')).toBe(false)
  })
})

describe('unpaintableRich', () => {
  const plain = { filter: 'none', transform: 'none', boxShadow: 'none', clipPath: 'none', backgroundImage: 'none', mixBlendMode: 'normal', textDecorationLine: 'none', ...border() }
  it('a plain element is painted', () => {
    expect(unpaintableRich(plain, false)).toBeNull()
  })
  it('the four kinds of this slice are painted', () => {
    expect(unpaintableRich({ ...plain, ...border(side('4px')) }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, boxShadow: 'rgba(0, 0, 0, 0.6) 0px 8px 20px 0px' }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, backgroundImage: 'url("data:image/png;base64,AAAA")' }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, filter: 'grayscale(1)' }, false)).toBeNull()
  })
  it('what is still not painted keeps the DOM path', () => {
    expect(unpaintableRich({ ...plain, transform: 'matrix(1, 0, 0, 1, 5, 0)' }, false)).toBe('transform')
    expect(unpaintableRich({ ...plain, clipPath: 'path("M0 0 L10 10")' }, false, 1, { width: 100, height: 50 })).toBe('clip-path')
    expect(unpaintableRich({ ...plain, clipPath: 'circle(50%)' }, false)).toBe('clip-path') // size unknown
    expect(unpaintableRich({ ...plain, mixBlendMode: 'multiply' }, true)).toMatch(/card itself/)
    expect(unpaintableRich({ ...plain, filter: 'url(#x)' }, false)).toMatch(/^filter/)
    expect(unpaintableRich({ ...plain, ...border(side('2px', 'dashed')) }, false)).toMatch(/border/)
    expect(unpaintableRich({ ...plain, backgroundImage: 'radial-gradient(red, blue)' }, false)).toMatch(/background-image/)
    expect(unpaintableRich({ ...plain, backgroundClip: 'text', backgroundImage: 'url("a.png")' }, false)).toMatch(/background-clip/)
  })
  it('slice final35: inset shadow, clip-path, several backgrounds, child blend, blur on the card are painted', () => {
    const box = { width: 200, height: 100 }
    expect(unpaintableRich({ ...plain, boxShadow: 'inset 0px 0px 4px rgb(0, 0, 0)' }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, clipPath: 'circle(50% at 50% 50%)' }, false, 1, box)).toBeNull()
    expect(unpaintableRich({ ...plain, mixBlendMode: 'multiply' }, false)).toBeNull()
    expect(unpaintableRich({ ...plain, filter: 'blur(2px)' }, true)).toBeNull()
    expect(unpaintableRich({ ...plain, filter: 'sepia(0.5)' }, true)).toBeNull()
    const two = 'linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255)), url("a.png")'
    expect(unpaintableRich({ ...plain, backgroundImage: two, backgroundSize: 'auto, cover', backgroundPosition: '0% 0%, 50% 50%', backgroundRepeat: 'repeat, no-repeat', backgroundClip: 'border-box, border-box', backgroundOrigin: 'padding-box, padding-box' }, false)).toBeNull()
  })
  it('a tiled or offset gradient among several layers, a clip of mixed kinds and a card clip with a shadow stay on the DOM path', () => {
    const two = 'linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255)), url("a.png")'
    expect(unpaintableRich({ ...plain, backgroundImage: two, backgroundSize: '20px 20px, cover' }, false)).toMatch(/background layer/)
    expect(unpaintableRich({ ...plain, backgroundImage: two, backgroundClip: 'border-box, text' }, false)).toMatch(/background-clip/)
    expect(unpaintableRich({ ...plain, backgroundImage: two, backgroundClip: 'border-box, padding-box' }, false)).toMatch(/background-clip/)
    expect(unpaintableRich({ ...plain, clipPath: 'inset(0px)', boxShadow: 'rgba(0, 0, 0, 0.5) 0px 4px 8px 0px' }, true, 1, { width: 10, height: 10 })).toMatch(/clip-path with box-shadow/)
  })
})

describe('parseClipPath', () => {
  it('polygon with % and px, fill rule', () => {
    expect(parseClipPath('polygon(50% 0%, 100% 100%, 0% 100%)', 200, 100)).toEqual({ kind: 'polygon', points: [[100, 0], [200, 100], [0, 100]], evenodd: false })
    expect(parseClipPath('polygon(evenodd, 0px 0px, 10px 0px, 10px 10px)', 200, 100)).toMatchObject({ kind: 'polygon', evenodd: true })
  })
  it('inset with 1 to 4 offsets and round', () => {
    expect(parseClipPath('inset(10px)', 100, 60)).toEqual({ kind: 'inset', left: 10, top: 10, width: 80, height: 40, radii: [0, 0, 0, 0] })
    expect(parseClipPath('inset(10% 20px round 8px)', 100, 50)).toEqual({ kind: 'inset', left: 20, top: 5, width: 60, height: 40, radii: [8, 8, 8, 8] })
    expect(parseClipPath('inset(60px)', 100, 100)).toBeNull()
  })
  it('circle and ellipse: radius, keywords, position', () => {
    expect(parseClipPath('circle(40% at 50% 50%)', 200, 100)).toMatchObject({ kind: 'ellipse', cx: 100, cy: 50 })
    const c = parseClipPath('circle(50% at 50% 50%)', 200, 100)
    expect(c && c.kind === 'ellipse' && +c.rx.toFixed(3)).toBe(+(0.5 * Math.sqrt((200 * 200 + 100 * 100) / 2)).toFixed(3))
    expect(parseClipPath('circle(closest-side at 30px 50px)', 200, 100)).toMatchObject({ cx: 30, cy: 50, rx: 30, ry: 30 })
    expect(parseClipPath('ellipse(30% 20% at 50% 50%)', 200, 100)).toMatchObject({ kind: 'ellipse', rx: 60, ry: 20 })
  })
  it('border-box keyword accepted, others and unknown shapes refused', () => {
    expect(parseClipPath('inset(5px) border-box', 100, 100)).toMatchObject({ kind: 'inset' })
    expect(parseClipPath('inset(5px) margin-box', 100, 100)).toBeNull()
    expect(parseClipPath('path("M0 0")', 100, 100)).toBeNull()
    expect(parseClipPath('url(#c)', 100, 100)).toBeNull()
    expect(parseClipPath('none', 100, 100)).toBeNull()
  })
})

describe('background layers', () => {
  it('splits the comma lists (data: urls hold commas) and cycles the short ones', () => {
    const l = backgroundLayers({ backgroundImage: 'linear-gradient(rgb(0, 0, 0), rgb(1, 1, 1)), url("data:image/png;base64,AA,BB"), url("b.png")', backgroundSize: 'auto, cover', backgroundPosition: '0% 0%', backgroundRepeat: 'no-repeat' })
    expect(l).toHaveLength(3)
    expect(l[1]).toMatchObject({ size: 'cover', position: '0% 0%', repeat: 'no-repeat' })
    expect(l[2].size).toBe('auto')
    expect(backgroundLayers({ backgroundImage: 'none' })).toEqual([])
  })
  it('plainGradientLayer: only a gradient that fills the area', () => {
    expect(plainGradientLayer({ image: 'linear-gradient(red, blue)', size: 'auto', position: '0% 0%', repeat: 'repeat' })).toBe(true)
    expect(plainGradientLayer({ image: 'linear-gradient(red, blue)', size: '20px 20px', position: '0% 0%', repeat: 'repeat' })).toBe(false)
  })
})

describe('blend, inset and the final33 rule', () => {
  it('canvas blend operations', () => {
    expect(canvasBlendOperation('multiply')).toBe('multiply')
    expect(canvasBlendOperation('normal')).toBeNull()
    expect(canvasBlendOperation('bogus')).toBeNull()
  })
  it('insetShadowHole shrinks the padding box by the spread (never below 0)', () => {
    expect(insetShadowHole({ left: 10, top: 20, width: 100, height: 50 }, 0, 4)).toMatchObject({ left: 14, top: 24, width: 92, height: 42 })
    expect(insetShadowHole({ left: 0, top: 0, width: 10, height: 10 }, 0, 20).width).toBe(0)
  })
  it('final35Feature names each feature of this slice, so the earlier rule can be restored for before / after numbers', () => {
    const base = { boxShadow: 'none', clipPath: 'none', backgroundImage: 'none', mixBlendMode: 'normal', filter: 'none' }
    expect(final35Feature(base, false)).toBeNull()
    expect(final35Feature({ ...base, boxShadow: 'inset 0px 0px 3px rgb(0, 0, 0)' }, false)).toBe('box-shadow inset')
    expect(final35Feature({ ...base, clipPath: 'inset(0px)' }, false)).toBe('clip-path')
    expect(final35Feature({ ...base, mixBlendMode: 'screen' }, false)).toMatch(/mix-blend/)
    expect(final35Feature({ ...base, backgroundImage: 'url("a.png"), url("b.png")' }, false)).toBe('several background layers')
    expect(final35Feature({ ...base, filter: 'blur(2px)' }, true)).toMatch(/card/)
    expect(final35Feature({ ...base, filter: 'blur(2px)' }, false)).toBeNull()
  })
})
