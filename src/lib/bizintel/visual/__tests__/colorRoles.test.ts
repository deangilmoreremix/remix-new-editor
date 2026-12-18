import { describe, expect, it } from 'vitest'
import { buildBrandRoles, bestTextOn, contrastRatio, mergePalettes, normalizeHex, toBrandKitColorFields } from '../colorRoles'
import { extractBrandKitFromImages, paletteFromPixels } from '../brandKitFromImages'

const solid = (w: number, h: number, paint: (x: number, y: number) => [number, number, number, number]) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b, a] = paint(x, y); data.set([r, g, b, a], (y * w + x) * 4) }
  return { data, width: w, height: h }
}

describe('contrast maths', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 1)
  })
  it('normalises hex and rejects junk', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc')
    expect(normalizeHex('zzz')).toBeNull()
  })
  it('picks the higher-contrast text colour', () => {
    expect(bestTextOn('#0b3d91', ['#ffffff', '#000000']).color).toBe('#ffffff')
    expect(bestTextOn('#ffe066', ['#ffffff', '#000000']).color).toBe('#000000')
  })
})

describe('brand roles', () => {
  const palette = [
    { hex: '#ffffff', share: 0.4 }, { hex: '#1e4fd8', share: 0.3 }, { hex: '#f59e0b', share: 0.12 }, { hex: '#0a0a14', share: 0.1 }, { hex: '#0f766e', share: 0.08 },
  ]
  it('assigns distinct roles and a text colour with usable contrast on every surface', () => {
    const r = buildBrandRoles(palette)!
    expect(r.primary).toBe('#1e4fd8')
    expect(new Set([r.primary, r.secondary, r.accent]).size).toBe(3)
    expect(r.neutralLight).toBe('#ffffff')
    expect(r.neutralDark).toBe('#0a0a14')
    expect(r.estimated).toBe(true)
    for (const [k, v] of Object.entries(r.contrast)) expect(v, k).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(r.primary, r.text.onPrimary)).toBeCloseTo(r.contrast.onPrimary, 1)
  })
  it('says what it had to derive when the images have only one colour', () => {
    const r = buildBrandRoles([{ hex: '#d11a2a', share: 1 }])!
    expect(r.primary).toBe('#d11a2a')
    expect(r.sources.secondary).toBe('derived')
    expect(r.sources.accent).toBe('derived')
    expect(r.sources.neutralLight).toBe('default')
    expect(r.warnings.join(' ')).toMatch(/second brand colour/)
  })
  it('falls back to pure black or white text so even a mid-tone brand colour reaches 4.5:1', () => {
    const r = buildBrandRoles([{ hex: '#808080', share: 0.5 }, { hex: '#7a8a00', share: 0.5 }])!
    expect(r.contrast.onPrimary).toBeGreaterThanOrEqual(4.5)
    expect(r.contrast.onAccent).toBeGreaterThanOrEqual(4.5)
  })
  it('returns null for no colours', () => { expect(buildBrandRoles([])).toBeNull() })
  it('merges palettes with weights and near-duplicate colours', () => {
    const m = mergePalettes([{ colors: [{ hex: '#ff0000', share: 1 }], weight: 2 }, { colors: [{ hex: '#fa0505', share: 0.5 }, { hex: '#0000ff', share: 0.5 }], weight: 1 }])
    expect(m[0]!.hex).toBe('#ff0000')
    expect(m).toHaveLength(2)
    expect(m.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 5)
  })
  it('maps onto the stored brand colour fields', () => {
    const f = toBrandKitColorFields(buildBrandRoles(palette)!)
    expect(f.primary_colors).toBe('#1e4fd8')
    expect(f.secondary_colors.split(', ')).toHaveLength(2)
  })
})

describe('from pixels', () => {
  it('reads a blue logo on white and a hero with orange', async () => {
    const logo = solid(100, 100, (x, y) => (x > 20 && x < 80 && y > 20 && y < 80 ? [30, 79, 216, 255] : [255, 255, 255, 255]))
    const hero = solid(120, 80, (x) => (x < 60 ? [245, 158, 11, 255] : [20, 20, 30, 255]))
    expect(paletteFromPixels(logo)[0]!.hex).toBe('#ffffff')
    const out = await extractBrandKitFromImages([{ kind: 'logo', source: 'logo' }, { kind: 'hero', source: 'hero' }, { kind: 'hero', source: 'broken' }], async (s) => { if (s === 'logo') return logo; if (s === 'hero') return hero; throw new Error('x') })
    expect(out.used).toBe(2)
    expect(out.failed).toEqual(['broken'])
    const r = out.roles!
    expect(r.primary.toLowerCase()).toMatch(/^#1[ef]/) // the logo blue
    expect(r.accent === '#f59e0b' || r.secondary === '#f59e0b').toBe(true)
  })
  it('ignores transparent pixels (a transparent logo has no white background colour)', () => {
    const logo = solid(60, 60, (x) => (x < 30 ? [200, 30, 30, 255] : [0, 0, 0, 0]))
    expect(paletteFromPixels(logo).map((c) => c.hex)).toEqual(['#c81e1e'])
  })
})
