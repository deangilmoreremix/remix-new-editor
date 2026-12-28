import { describe, expect, it } from 'vitest'
import { defaultLottieClip, lottieColors, lottieCompat, normalizeLottieClips, recolorLottie, validateLottieJson } from '../lottie'
import { LOTTIE_SAMPLES } from '../lottieSamples'

describe('first-party sample Lotties', () => {
  it('has at least three, each valid, safe and export-compatible', () => {
    expect(LOTTIE_SAMPLES.length).toBeGreaterThanOrEqual(3)
    for (const s of LOTTIE_SAMPLES) {
      const v = validateLottieJson(JSON.stringify(s.build()))
      expect(v.ok, s.name).toBe(true)
      if (v.ok) {
        expect(lottieCompat(v.data)).toEqual({ verified: true, unverified: [] })
        expect(v.bytes).toBeLessThan(20_000)
      }
    }
  })
  it('lists their solid colours', () => {
    const d = LOTTIE_SAMPLES[0].build()
    expect(lottieColors(d)).toEqual(['#f97316', '#2563eb'])
  })
})

describe('recolorLottie', () => {
  const d = LOTTIE_SAMPLES[0].build()
  it('replaces mapped colours, keeps alpha and leaves the original untouched', () => {
    const before = JSON.stringify(d)
    const r = recolorLottie(d, { '#2563eb': '#ff0000' })
    expect(lottieColors(r)).toEqual(['#f97316', '#ff0000'])
    expect(JSON.stringify(d)).toBe(before)
    expect(JSON.stringify(r)).toContain(',1]')
  })
  it('returns the same object when nothing changes, ignores bad hex', () => {
    expect(recolorLottie(d, undefined)).toBe(d)
    expect(recolorLottie(d, { '#2563eb': 'red', zzz: '#fff000' })).toBe(d)
  })
  it('recolours keyframed colours', () => {
    const k = { ...d, layers: [{ ty: 4, shapes: [{ ty: 'fl', c: { a: 1, k: [{ t: 0, s: [1, 0, 0, 1], e: [0, 0, 1, 1] }] } }] }] }
    const r = recolorLottie(k as never, { '#ff0000': '#00ff00' })
    expect(JSON.stringify(r)).toContain('"s":[0,1,0,1]')
    expect(JSON.stringify(r)).toContain('"e":[0,0,1,1]')
  })
})

describe('clip colours in saved settings', () => {
  const d = LOTTIE_SAMPLES[1].build()
  it('round-trips valid colours and drops invalid ones; old clips have none', () => {
    const base = defaultLottieClip('a', 'A', d)
    const out = normalizeLottieClips([{ ...base, colors: { '#2563EB': '#00FF00', bad: '#fff', '#f97316': 'x' } }, { ...base, id: 'b' }])
    expect(out?.[0].colors).toEqual({ '#2563eb': '#00ff00' })
    expect(out?.[1].colors).toBeUndefined()
  })
})

describe('unsafe files stay refused', () => {
  it('rejects expressions, remote pictures and external fonts', () => {
    const d = LOTTIE_SAMPLES[0].build() as Record<string, unknown>
    const layers = (d.layers as Array<Record<string, unknown>>)
    const withExpr = { ...d, layers: [{ ...layers[0], ks: { ...(layers[0].ks as object), p: { a: 0, k: [0, 0, 0], x: 'time*100' } } }] }
    expect(validateLottieJson(withExpr).ok).toBe(false)
    expect(validateLottieJson({ ...d, assets: [{ id: 'i', u: 'https://x.test/', p: 'a.png' }] }).ok).toBe(false)
    expect(validateLottieJson({ ...d, assets: [{ id: 'i', u: '', p: 'http://x.test/a.png' }] }).ok).toBe(false)
  })
})
