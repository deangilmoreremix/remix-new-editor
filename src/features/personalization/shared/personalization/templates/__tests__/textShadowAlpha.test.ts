import { describe, it, expect } from 'vitest'
import { canvasColorAlpha, isShadowPass, opaqueCanvasColor, patchFillText, shadowOnlyShift, withRawCanvasText, type Proto } from '../designs/webExportCompat/textShadowAlpha'

describe('canvasColorAlpha / opaqueCanvasColor', () => {
  it('reads the alpha of the strings a canvas reports', () => {
    expect(canvasColorAlpha('#ffffff')).toBe(1)
    expect(canvasColorAlpha('rgba(255, 255, 255, 0.4)')).toBeCloseTo(0.4)
    expect(canvasColorAlpha('rgb(1, 2, 3)')).toBe(1)
    expect(canvasColorAlpha('rgba(0, 0, 0, 0)')).toBe(0)
    expect(canvasColorAlpha('#ff000080')).toBeCloseTo(0.5, 1)
    expect(canvasColorAlpha('transparent')).toBeNull()
    expect(canvasColorAlpha({})).toBeNull()
  })
  it('makes a colour opaque', () => {
    expect(opaqueCanvasColor('rgba(255, 255, 255, 0.4)')).toBe('rgb(255, 255, 255)')
    expect(opaqueCanvasColor('#ff000080')).toBe('#ff0000')
    expect(opaqueCanvasColor('#abc')).toBe('#abc')
    expect(opaqueCanvasColor('hsl(1,2%,3%)')).toBeNull()
  })
})

describe('isShadowPass', () => {
  const base = { shadowColor: 'rgba(0, 0, 0, 0.5)', shadowBlur: 4, shadowOffsetX: 0, shadowOffsetY: 2, fillStyle: 'rgba(255, 255, 255, 0.4)' }
  it('is true for a visible shadow cast by a plain colour fill', () => {
    expect(isShadowPass(base)).toBe(true)
  })
  it('is false without a shadow, with a transparent one, or with a gradient fill', () => {
    expect(isShadowPass({ ...base, shadowColor: 'rgba(0, 0, 0, 0)' })).toBe(false)
    expect(isShadowPass({ ...base, shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0 })).toBe(false)
    expect(isShadowPass({ ...base, fillStyle: {} })).toBe(false)
  })
})

describe('shadowOnlyShift', () => {
  it('clears the bitmap and the blur', () => {
    expect(shadowOnlyShift({ width: 1920, height: 1080 }, 10, { x: 3, y: -4 })).toBeGreaterThan(1920 * 2)
  })
})

/** A fake 2D context that records every draw with the state it was drawn in. */
function fakeProto() {
  const calls: Array<{ text: string; x: number; fillStyle: string; shadowColor: string; shadowOffsetX: number; shadowBlur: number }> = []
  class Ctx {
    canvas = { width: 100, height: 50 }
    fillStyle = 'rgb(0, 0, 0)'
    shadowColor = 'rgba(0, 0, 0, 0)'
    shadowBlur = 0
    shadowOffsetX = 0
    shadowOffsetY = 0
    private stack: Array<Record<string, unknown>> = []
    getTransform() { return { a: 2, b: 0, c: 0, d: 2 } }
    save() { this.stack.push({ fillStyle: this.fillStyle, shadowColor: this.shadowColor, shadowBlur: this.shadowBlur, shadowOffsetX: this.shadowOffsetX, shadowOffsetY: this.shadowOffsetY }) }
    restore() { Object.assign(this, this.stack.pop()) }
    fillText(text: string, x: number) { calls.push({ text, x, fillStyle: this.fillStyle, shadowColor: this.shadowColor, shadowOffsetX: this.shadowOffsetX, shadowBlur: this.shadowBlur }) }
  }
  return { Ctx, calls, proto: Ctx.prototype as unknown as Proto }
}

describe('patchFillText (the renderer draws one fillText per text-shadow, then one for the fill)', () => {
  it('draws each shadow pass as an opaque, far-shifted glyph whose shadow offset is shifted back, and the closing fill once', () => {
    const { Ctx, calls, proto } = fakeProto()
    const restore = patchFillText(proto)
    const c = new Ctx()
    c.fillStyle = 'rgba(255, 255, 255, 0.4)'
    c.shadowColor = 'rgba(59, 130, 246, 0.9)'
    c.shadowBlur = 8
    c.shadowOffsetX = 1
    c.fillText('A', 10)
    c.fillText('A', 10)
    c.shadowColor = 'transparent'
    c.shadowBlur = 0
    c.shadowOffsetX = 0
    c.fillText('A', 10)
    restore()
    expect(calls.length).toBe(3)
    const shift = shadowOnlyShift({ width: 100, height: 50 }, 8, { x: 1, y: 0 })
    for (const s of calls.slice(0, 2)) {
      expect(s.fillStyle).toBe('rgb(255, 255, 255)')
      expect(s.x).toBe(10 - shift)
      expect(s.shadowOffsetX).toBe(1 + 2 * shift)
      expect(s.shadowColor).toBe('rgba(59, 130, 246, 0.9)')
    }
    expect(calls[2]).toMatchObject({ text: 'A', x: 10, fillStyle: 'rgba(255, 255, 255, 0.4)', shadowColor: 'transparent' })
  })
  it('paints the glyph when no closing fill follows (never loses text)', () => {
    const { Ctx, calls, proto } = fakeProto()
    const restore = patchFillText(proto)
    const c = new Ctx()
    c.fillStyle = 'rgb(0, 0, 0)'
    c.shadowColor = 'rgba(0, 0, 0, 0.5)'
    c.shadowBlur = 2
    c.fillText('A', 1)
    c.fillText('B', 5)
    restore()
    expect(calls.map((x) => x.text)).toEqual(['A', 'A', 'B', 'B'])
    expect(calls.filter((x) => x.text === 'A' && x.shadowColor === 'transparent').length).toBe(1)
  })
  it('leaves plain text and raw calls alone, and restores the prototype', () => {
    const { Ctx, calls, proto } = fakeProto()
    const original = proto.fillText
    const restore = patchFillText(proto)
    const c = new Ctx()
    c.fillText('plain', 3)
    c.fillStyle = 'rgba(0, 0, 0, 0.5)'
    c.shadowColor = 'rgba(0, 0, 0, 0.5)'
    c.shadowBlur = 3
    withRawCanvasText(() => c.fillText('raw', 4))
    restore()
    expect(calls.map((x) => [x.text, x.x])).toEqual([['plain', 3], ['raw', 4]])
    expect(proto.fillText).toBe(original)
  })
})
