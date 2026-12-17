import { describe, expect, it } from 'vitest'
import { addLogoMark, autoColorCorrect, composeOnBackground, hasTransparency, hexToRgb, makePixels, outlineCutout, type Pixels } from '../photoFixes'

const px = (p: Pixels, x: number, y: number): number[] => { const i = (y * p.width + x) * 4; return [p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3]] }
const fill = (p: Pixels, x0: number, y0: number, x1: number, y1: number, c: [number, number, number, number]): void => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * p.width + x) * 4; p.data[i] = c[0]; p.data[i + 1] = c[1]; p.data[i + 2] = c[2]; p.data[i + 3] = c[3] }
}
/** A photo-like gradient: values spread between lo and hi on every channel, optionally scaled per channel (a colour cast). */
const gradient = (w: number, h: number, lo: number, hi: number, cast: [number, number, number] = [1, 1, 1]): Pixels => {
  const p = makePixels(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = (x + y * 0.37) / (w + h * 0.37)
    const v = lo + (hi - lo) * t
    const i = (y * w + x) * 4
    p.data[i] = Math.min(255, v * cast[0]); p.data[i + 1] = Math.min(255, v * cast[1]); p.data[i + 2] = Math.min(255, v * cast[2]); p.data[i + 3] = 255
  }
  return p
}
const mean = (p: Pixels, c: number): number => { let s = 0; let n = 0; for (let i = 0; i < p.data.length; i += 4) { s += p.data[i + c]; n++ } return s / n }

describe('hexToRgb', () => {
  it('reads three- and six-digit colours and refuses anything else', () => {
    expect(hexToRgb('#8B272D')).toEqual([139, 39, 45])
    expect(hexToRgb('fff')).toEqual([255, 255, 255])
    expect(hexToRgb('rgb(1,2,3)')).toBeNull()
    expect(hexToRgb(undefined)).toBeNull()
  })
})

describe('autoColorCorrect', () => {
  it('removes a strong orange cast so the channel means come together, and says so', () => {
    const warm = gradient(64, 64, 40, 220, [1.0, 0.85, 0.7])
    const relCast = (p: Pixels): number => { const m = [mean(p, 0), mean(p, 1), mean(p, 2)]; return (Math.max(...m) - Math.min(...m)) / ((m[0] + m[1] + m[2]) / 3) }
    const out = autoColorCorrect(warm)
    expect(out.applied).toBe(true)
    expect(relCast(out.image)).toBeLessThan(relCast(warm) * 0.7)
    expect(out.notes.join(' ')).toMatch(/colour cast/i)
  })

  it('stretches a flat, washed-out picture to use more of the brightness range', () => {
    const flat = gradient(64, 64, 100, 150)
    const out = autoColorCorrect(flat)
    expect(out.applied).toBe(true)
    const spread = (p: Pixels): number => { let lo = 255; let hi = 0; for (let i = 0; i < p.data.length; i += 4) { lo = Math.min(lo, p.data[i]); hi = Math.max(hi, p.data[i]) } return hi - lo }
    expect(spread(out.image)).toBeGreaterThan(spread(flat) * 2)
    expect(out.notes.join(' ')).toMatch(/brightness range/i)
  })

  it('leaves a balanced picture that already uses the full range alone and does not offer a change', () => {
    const fine = gradient(64, 64, 0, 255)
    const out = autoColorCorrect(fine)
    expect(out.applied).toBe(false)
    expect(out.image).toBe(fine) // the very same buffer: nothing was copied or altered
  })

  it('never changes transparency and does not invent colour in a nearly empty picture', () => {
    const cut = makePixels(32, 32)
    fill(cut, 8, 8, 24, 24, [200, 120, 80, 255])
    const out = autoColorCorrect(cut)
    for (let i = 3; i < cut.data.length; i += 4) expect(out.image.data[i]).toBe(cut.data[i])
    const blank = makePixels(8, 8)
    expect(autoColorCorrect(blank).applied).toBe(false)
  })

  it('does not modify its input', () => {
    const warm = gradient(32, 32, 40, 220, [1, 0.8, 0.6])
    const copy = new Uint8ClampedArray(warm.data)
    autoColorCorrect(warm)
    expect(Array.from(warm.data)).toEqual(Array.from(copy))
  })
})

describe('outlineCutout', () => {
  const cutout = (): Pixels => { const p = makePixels(20, 20); fill(p, 6, 6, 14, 14, [200, 30, 30, 255]); return p }

  it('grows the picture by the outline width and draws the outline colour around the shape, keeping the shape itself', () => {
    const r = outlineCutout(cutout(), { radiusPx: 3, color: '#ffffff' })!
    expect(r.padPx).toBe(3)
    expect(r.image.width).toBe(26)
    expect(r.image.height).toBe(26)
    // The shape's centre is unchanged (shifted by the padding).
    expect(px(r.image, 6 + 3 + 4, 6 + 3 + 4)).toEqual([200, 30, 30, 255])
    // Just outside the shape: opaque white.
    expect(px(r.image, 3 + 6 - 1, 6 + 3 + 4)).toEqual([255, 255, 255, 255])
    // Far from the shape: still transparent.
    expect(px(r.image, 0, 0)[3]).toBe(0)
  })

  it('refuses a picture with no transparency, because there is no shape to outline', () => {
    expect(outlineCutout(gradient(8, 8, 0, 255), { radiusPx: 2, color: '#000' })).toBeNull()
  })

  it('keeps a soft edge soft: a half-transparent edge pixel shows both the picture and the outline', () => {
    const p = makePixels(9, 9)
    fill(p, 3, 3, 6, 6, [10, 200, 10, 255])
    fill(p, 3, 3, 4, 4, [10, 200, 10, 128])
    const r = outlineCutout(p, { radiusPx: 2, color: '#0000ff' })!
    const edge = px(r.image, 3 + 2, 3 + 2)
    expect(edge[3]).toBeGreaterThan(128)
    expect(edge[2]).toBeGreaterThan(0) // some outline blue came through
    expect(edge[1]).toBeGreaterThan(0) // and some of the picture's green
  })

  it('clamps the radius to 1..48 and falls back to white for a bad colour', () => {
    const big = outlineCutout(cutout(), { radiusPx: 500, color: 'nope' })!
    expect(big.padPx).toBe(48)
    expect(px(big.image, 48 + 6 - 2, 48 + 10)).toEqual([255, 255, 255, 255])
  })
})

describe('composeOnBackground', () => {
  const cutout = (): Pixels => { const p = makePixels(16, 16); fill(p, 4, 4, 12, 12, [250, 10, 10, 255]); return p }

  it('puts the cutout on a solid colour: the shape stays, the transparent area becomes the colour, and the result is opaque', () => {
    const out = composeOnBackground(cutout(), { kind: 'color', color: '#112233' })
    expect(px(out, 8, 8)).toEqual([250, 10, 10, 255])
    expect(px(out, 0, 0)).toEqual([17, 34, 51, 255])
    for (let i = 3; i < out.data.length; i += 4) expect(out.data[i]).toBe(255)
  })

  it('blends a half-transparent pixel with the colour', () => {
    const p = makePixels(2, 1)
    fill(p, 0, 0, 1, 1, [200, 0, 0, 128])
    const out = composeOnBackground(p, { kind: 'color', color: '#000000' })
    expect(px(out, 0, 0)[0]).toBeGreaterThan(90)
    expect(px(out, 0, 0)[0]).toBeLessThan(110)
  })

  it('runs a gradient from the first colour to the second along the angle (top to bottom at 180 degrees)', () => {
    const empty = makePixels(4, 40)
    const out = composeOnBackground(empty, { kind: 'gradient', from: '#000000', to: '#ffffff', angleDeg: 180 })
    expect(px(out, 2, 0)[0]).toBeLessThan(15)
    expect(px(out, 2, 39)[0]).toBeGreaterThan(240)
    expect(px(out, 2, 20)[0]).toBeGreaterThan(100)
    expect(px(out, 2, 20)[0]).toBeLessThan(155)
  })

  it('covers the frame with another picture without stretching it (a wide backdrop is cropped, not squashed)', () => {
    const back = makePixels(40, 10)
    fill(back, 0, 0, 20, 10, [255, 0, 0, 255])
    fill(back, 20, 0, 40, 10, [0, 0, 255, 255])
    const out = composeOnBackground(makePixels(10, 10), { kind: 'image', image: back })
    // A 10x10 frame over a 40x10 backdrop shows its centre 10x10: left half red, right half blue.
    expect(px(out, 1, 5)[0]).toBeGreaterThan(200)
    expect(px(out, 8, 5)[2]).toBeGreaterThan(200)
  })
})

describe('addLogoMark', () => {
  const photo = (): Pixels => makePixels(100, 60, [20, 120, 20, 255])
  const logo = (): Pixels => makePixels(40, 20, [255, 255, 255, 255])

  it('places the logo in the chosen corner at the chosen share of the width and leaves the rest of the photo untouched', () => {
    const out = addLogoMark(photo(), logo(), { corner: 'bottom-right', sizePct: 20, opacity: 1, marginPct: 3 })
    expect(out.width).toBe(100)
    expect(out.height).toBe(60)
    // 20% of 100 = 20 wide, 10 tall; margin = round(60*3/100) = 2.
    expect(px(out, 100 - 2 - 5, 60 - 2 - 5)).toEqual([255, 255, 255, 255])
    expect(px(out, 10, 10)).toEqual([20, 120, 20, 255])
  })

  it('puts the logo top-left when asked', () => {
    const out = addLogoMark(photo(), logo(), { corner: 'top-left', sizePct: 20, opacity: 1 })
    expect(px(out, 6, 6)[0]).toBe(255)
    expect(px(out, 90, 50)).toEqual([20, 120, 20, 255])
  })

  it('applies the opacity (a half-opaque white mark over green is lighter than green but not white)', () => {
    const out = addLogoMark(photo(), logo(), { opacity: 0.5, sizePct: 20 })
    const v = px(out, 100 - 2 - 5, 60 - 2 - 5)
    expect(v[0]).toBeGreaterThan(60)
    expect(v[0]).toBeLessThan(200)
  })

  it('keeps a transparent logo background transparent so the photo shows through', () => {
    const l = makePixels(10, 10)
    fill(l, 3, 3, 7, 7, [255, 0, 0, 255])
    const out = addLogoMark(photo(), l, { corner: 'top-left', sizePct: 10, opacity: 1, marginPct: 0 })
    // The logo is 10 wide; its transparent corner leaves the green photo.
    expect(px(out, 0, 0)).toEqual([20, 120, 20, 255])
  })

  it('does not change the input photo and clamps an oversized mark inside the frame', () => {
    const base = photo()
    const copy = new Uint8ClampedArray(base.data)
    const out = addLogoMark(base, logo(), { sizePct: 999, marginPct: 99 })
    expect(Array.from(base.data)).toEqual(Array.from(copy))
    expect(out.data.length).toBe(base.data.length)
  })
})

describe('hasTransparency', () => {
  it('is true only when some pixel is meaningfully see-through', () => {
    expect(hasTransparency(makePixels(4, 4, [1, 2, 3, 255]))).toBe(false)
    expect(hasTransparency(makePixels(4, 4, [1, 2, 3, 249]))).toBe(true)
  })
})
