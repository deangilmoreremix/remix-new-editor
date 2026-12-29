import { describe, expect, it } from 'vitest'
import fixture from './fixtures/spin-square.json'
import { MAX_LOTTIE_BYTES, MAX_LOTTIE_CLIPS, defaultLottieClip, lottieCompat, lottieBoxPx, lottiePassFrames, normalizeLottieClips, validateLottieJson } from '../lottie'
import { createDefaultPreviewSettings, normalizePreviewSettings } from '../presets'

const clone = () => JSON.parse(JSON.stringify(fixture))
const refused = (v: unknown) => { const r = validateLottieJson(v); expect(r.ok).toBe(false); return r.ok ? '' : r.error }

describe('validateLottieJson', () => {
  it('accepts the sample animation (object or text) and reports its measurements', () => {
    for (const input of [clone(), JSON.stringify(fixture)]) {
      const r = validateLottieJson(input)
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.meta).toMatchObject({ width: 200, height: 200, fps: 30, frames: 60, layers: 1, seconds: 2, name: 'spin-square' })
    }
  })
  it('returns a deep copy, not the caller\'s object', () => {
    const input = clone()
    const r = validateLottieJson(input)
    expect(r.ok && r.data !== input).toBe(true)
  })
  it('rejects text that is not JSON and values that are not objects', () => {
    expect(refused('not json')).toMatch(/not valid JSON/)
    expect(refused('[1,2]')).toMatch(/not a Lottie/)
    expect(refused(null)).toMatch(/not a Lottie/)
    expect(refused(42)).toMatch(/not a Lottie/)
  })
  it('rejects a file over the size cap, text or object', () => {
    const big = clone()
    big.nm = 'x'.repeat(MAX_LOTTIE_BYTES)
    expect(refused(big)).toMatch(/too large/)
    expect(refused(JSON.stringify(big))).toMatch(/too large/)
  })
  it.each([
    ['fr', 0, /frame rate/], ['fr', 'x', /frame rate/], ['w', 0, /size/], ['h', 99999, /size/], ['op', 0, /frame range/], ['ip', 100, /frame range/],
  ])('rejects a bad %s', (key, value, message) => {
    const bad = clone()
    bad[key as string] = value
    expect(refused(bad)).toMatch(message as RegExp)
  })
  it('rejects missing layers, too many layers and unknown layer types', () => {
    const none = clone(); none.layers = []
    expect(refused(none)).toMatch(/no layers/)
    const many = clone(); many.layers = Array.from({ length: 500 }, () => clone().layers[0])
    expect(refused(many)).toMatch(/too many layers/)
    const odd = clone(); odd.layers[0].ty = 99
    expect(refused(odd)).toMatch(/unknown type/)
  })
  it('rejects pictures loaded from a path, a web address or protocol-relative URL', () => {
    for (const asset of [{ id: 'i', w: 1, h: 1, u: 'images/', p: 'a.png' }, { id: 'i', w: 1, h: 1, u: '', p: 'https://evil.example/a.png' }, { id: 'i', w: 1, h: 1, u: '', p: '//evil.example/a.png' }, { id: 'i', w: 1, h: 1, u: '', p: 'a.png' }]) {
      const bad = clone(); bad.assets = [asset]
      expect(refused(bad)).toMatch(/picture/)
    }
  })
  it('rejects SVG and non-raster data pictures but accepts an embedded PNG', () => {
    const svg = clone(); svg.assets = [{ id: 'i', w: 1, h: 1, u: '', p: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', e: 1 }]
    expect(refused(svg)).toMatch(/embedded/)
    const ok = clone(); ok.assets = [{ id: 'i', w: 1, h: 1, u: '', p: 'data:image/png;base64,iVBORw0KGgo=', e: 1 }]
    expect(validateLottieJson(ok).ok).toBe(true)
  })
  it('rejects external and web fonts', () => {
    const f = clone(); f.fonts = { list: [{ fName: 'X', fFamily: 'X', fStyle: 'Regular', fPath: 'https://fonts.example/x.woff', fOrigin: 'u' }] }
    expect(refused(f)).toMatch(/font/)
    const g = clone(); g.fonts = { list: [{ fName: 'X', fFamily: 'X', fStyle: 'Regular', fOrigin: 'g' }] }
    expect(refused(g)).toMatch(/font/)
  })
  it('rejects expressions (a string "x" is JavaScript to lottie-web), wherever they are nested', () => {
    const e = clone()
    e.layers[0].ks.p = { a: 0, k: [0, 0, 0], x: 'var $bm_rt = time * 100;' }
    expect(refused(e)).toMatch(/expressions/)
    const deep = clone()
    deep.layers[0].shapes[0].it[0].s = { a: 0, k: [1, 1], x: '$bm_rt = [1,1]' }
    expect(refused(deep)).toMatch(/expressions/)
    // lottie-web joins an array into the same eval().
    const list = clone()
    list.layers[0].ks.p = { a: 0, k: [0, 0, 0], x: [['$bm_rt = time * 100;']] }
    expect(refused(list)).toMatch(/expressions/)
    // A numeric "x" (the easing handle's x) is not an expression.
    expect(validateLottieJson(clone()).ok).toBe(true)
  })
  it('rejects prototype-pollution keys and script links', () => {
    expect(refused(JSON.parse('{"fr":30,"ip":0,"op":10,"w":10,"h":10,"layers":[{"ty":3}],"__proto__":{"x":1},"constructor":{"a":1}}'))).toBeTruthy()
    const link = clone(); link.nm = 'javascript:alert(1)'
    expect(refused(link)).toMatch(/script link/)
  })
  it('rejects nesting that is too deep', () => {
    const deep = clone()
    let node: Record<string, unknown> = deep
    for (let i = 0; i < 80; i++) { const next: Record<string, unknown> = {}; node.n = next; node = next }
    expect(refused(deep)).toMatch(/nested too deeply/)
  })
})

describe('normalizeLottieClips', () => {
  const clip = () => ({ ...defaultLottieClip('a', 'spin', clone()) })
  it('is undefined when there is nothing valid, and drops clips whose data fails validation', () => {
    expect(normalizeLottieClips(undefined)).toBeUndefined()
    expect(normalizeLottieClips([])).toBeUndefined()
    const bad = clip(); (bad.data as Record<string, unknown>).fr = 0
    expect(normalizeLottieClips([bad])).toBeUndefined()
    const evil = clip(); (evil.data.layers[0] as Record<string, unknown>).ks = { p: { x: 'eval(1)' } }
    expect(normalizeLottieClips([evil])).toBeUndefined()
  })
  it('clamps speed, opacity, rotation and size, and keeps the sample', () => {
    const [c] = normalizeLottieClips([{ ...clip(), speed: 99, opacity: 5, rotation: 500, width: 0, startFrame: -3, endFrame: 4, loop: false, front: true }])!
    expect(c).toMatchObject({ speed: 4, opacity: 1, rotation: 180, width: 0.02, startFrame: 0, endFrame: 4, loop: false, front: true })
  })
  it('caps the number of clips and drops duplicate ids', () => {
    const many = Array.from({ length: MAX_LOTTIE_CLIPS + 3 }, (_, i) => ({ ...clip(), id: `c${i}` }))
    expect(normalizeLottieClips(many)).toHaveLength(MAX_LOTTIE_CLIPS)
    expect(normalizeLottieClips([clip(), clip()])).toHaveLength(1)
  })
  it('is idempotent', () => {
    const once = normalizeLottieClips([clip()])!
    expect(normalizeLottieClips(once)).toEqual(once)
  })
})

describe('settings back-compat and geometry', () => {
  it('a project saved before Lottie existed restores with no `lotties` key; saved clips survive', () => {
    const base = createDefaultPreviewSettings()
    expect('lotties' in normalizePreviewSettings(JSON.parse(JSON.stringify(base)))).toBe(false)
    const withClip = normalizePreviewSettings({ ...base, lotties: [defaultLottieClip('a', 'spin', clone(), { speed: 2 })] })
    expect(withClip.lotties?.[0]).toMatchObject({ id: 'a', speed: 2 })
  })
  it('tampered saved clips cannot reach the renderer', () => {
    const base = createDefaultPreviewSettings()
    const bad = defaultLottieClip('a', 'x', clone())
    ;(bad.data.layers[0] as Record<string, unknown>).ks = { o: { x: 'bad' } }
    expect(normalizePreviewSettings({ ...base, lotties: [bad] }).lotties).toBeUndefined()
  })
  it('sizes the box from the animation\'s ratio and computes the pass length at the chosen speed', () => {
    const data = clone()
    expect(lottieBoxPx({ width: 0.5, data }, 1920)).toEqual({ width: 960, height: 960 })
    expect(lottiePassFrames({ data, speed: 1 }, 30)).toBe(60)
    expect(lottiePassFrames({ data, speed: 2 }, 30)).toBe(30)
    expect(lottiePassFrames({ data, speed: 0.5 }, 60)).toBe(240)
  })
})

describe('lottieCompat', () => {
  const ok = (extra: Record<string, unknown>) => { const d = clone(); Object.assign(d.layers[0], extra); const r = validateLottieJson(d); if (!r.ok) throw new Error(r.error); return lottieCompat(r.data) }
  it('treats the plain sample as verified', () => {
    const r = validateLottieJson(clone())
    expect(r.ok && lottieCompat(r.data)).toEqual({ verified: true, unverified: [] })
  })
  it('marks unchecked features instead of calling them compatible', () => {
    expect(ok({ ddd: 1 }).unverified).toContain('3D layers')
    expect(ok({ ef: [{ ty: 29 }] }).unverified).toContain('layer effects')
    expect(ok({ bm: 3 }).unverified).toContain('blend modes')
    expect(ok({ tt: 3 }).unverified).toContain('luma and inverted mattes')
    expect(ok({ ty: 5 }).unverified).toContain('text without embedded glyphs')
    expect(ok({ masksProperties: [{ mode: 's' }] }).unverified).toContain('subtract, intersect or inverted masks')
    expect(ok({ shapes: [{ ty: 'gf', t: 2 }, { ty: 'gs' }] }).unverified).toEqual(['gradient strokes', 'radial gradients'])
  })
  it('keeps checked features verified', () => {
    expect(ok({ bm: 10, tt: 1, masksProperties: [{ mode: 'a' }], shapes: [{ ty: 'gf', t: 1 }] }).verified).toBe(true)
  })
})

describe('a very deeply nested "x" in an imported file', () => {
  it('is refused with a message, not a stack overflow', () => {
    const d = clone()
    d.layers[0].x = 'DEEP'
    const text = JSON.stringify(d).replace('"DEEP"', '['.repeat(20000) + '1' + ']'.repeat(20000))
    expect(() => validateLottieJson(text)).not.toThrow()
    expect(validateLottieJson(text).ok).toBe(false)
  })
})
