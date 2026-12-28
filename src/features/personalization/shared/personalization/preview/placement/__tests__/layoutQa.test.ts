import { describe, expect, it } from 'vitest'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../presets'
import { buildPlacementInput, evaluateLayoutQuality, type LumaSample } from '..'
import { canvasGlyphProbe, correctionFor, worstCellContrast, detectLayoutIssues, findMissingGlyphs, issueHelp, layoutQualityScore, minReadableTextPx, scoreBand, severeBeforeExport, withLayoutQa } from '../layoutQa'
import type { PersonalizationPreviewSettings, PreviewInputProps } from '../../types'

const BRAND: PreviewInputProps['brand'] = { businessName: 'Acme Roofing', headline: 'Fast roofing', offer: '20% off', cta: 'Call now', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }
const flat = (luma: number, t = 1.5): LumaSample => ({ t, cols: 16, rows: 9, luma: Array(16 * 9).fill(luma) })
function settings(ratio: '16:9' | '9:16' = '16:9'): PersonalizationPreviewSettings {
  const dims = ratio === '16:9' ? [1920, 1080] : [1080, 1920]
  return applyLayoutPreset({ ...createDefaultPreviewSettings(), aspectRatio: ratio, width: dims[0], height: dims[1], showEndCard: false }, 'business-introduction')
}
const patch = (s: PersonalizationPreviewSettings, id: string, p: object): PersonalizationPreviewSettings => ({ ...s, layers: s.layers.map((l) => (l.id === id ? { ...l, ...p } : l)) })
const input = (s: PersonalizationPreviewSettings, over: Partial<Parameters<typeof buildPlacementInput>[0]> = {}) => buildPlacementInput({ settings: s, brand: BRAND, ...over })

describe('score', () => {
  it('a clean layout is 100; penalties by severity; repeats on one layer count once; floor 0', () => {
    expect(layoutQualityScore([])).toBe(100)
    const mk = (code: string, severity: 'critical' | 'adjust' | 'review', layerId = 'a') => ({ code, severity, layerId, message: '', fixable: false }) as never
    expect(layoutQualityScore([mk('off-frame', 'adjust')])).toBe(90)
    expect(layoutQualityScore([mk('off-frame', 'adjust'), mk('off-frame', 'adjust')])).toBe(90)
    expect(layoutQualityScore([mk('off-frame', 'adjust'), mk('off-frame', 'adjust', 'b')])).toBe(80)
    expect(layoutQualityScore([mk('missing-media', 'critical'), mk('reading-speed', 'review')])).toBe(63)
    expect(layoutQualityScore(Array.from({ length: 20 }, (_, i) => mk('off-frame', 'critical', `l${i}`)))).toBe(0)
    expect(scoreBand(95)).toBe('excellent'); expect(scoreBand(60)).toBe('fair'); expect(scoreBand(10)).toBe('poor')
  })
  it('evaluateLayoutQuality carries a score and withLayoutQa recomputes it', () => {
    const r = evaluateLayoutQuality(input(settings()))
    expect(typeof r.score).toBe('number')
    const extra = [{ code: 'text-too-small', severity: 'adjust', layerId: 'headline', message: 'x', fixable: false }] as never
    const w = withLayoutQa(r, extra)
    expect(w.score).toBe(layoutQualityScore(w.issues))
    expect(w.status).toBe('needs-adjustment')
    expect(w.blocksExport).toBe(false)
  })
})

describe('text too small', () => {
  it('flags a tiny headline, not a default one, and corrects it by scaling up', () => {
    const s = settings()
    expect(detectLayoutIssues(input(s)).filter((i) => i.code === 'text-too-small')).toEqual([])
    const small = patch(s, 'headline', { scale: 0.012 })
    const inp = input(small)
    const issue = detectLayoutIssues(inp).find((i) => i.code === 'text-too-small' && i.layerId === 'headline')
    expect(issue).toBeTruthy()
    expect(issue!.message).toContain(String(minReadableTextPx(1920, 1080)))
    const fix = correctionFor(issue!, inp)
    expect(fix?.layerId).toBe('headline')
    expect(fix!.patch.scale!).toBeGreaterThan(0.012)
    // applying it clears the issue
    const after = detectLayoutIssues(input(patch(small, 'headline', fix!.patch)))
    expect(after.some((i) => i.code === 'text-too-small' && i.layerId === 'headline')).toBe(false)
  })
  it('never corrects a locked or hand-placed layer', () => {
    for (const lock of [{ locked: true }, { placementSource: 'manual' }]) {
      const inp = input(patch(settings(), 'headline', { scale: 0.012, ...lock }))
      const issue = detectLayoutIssues(inp).find((i) => i.code === 'text-too-small' && i.layerId === 'headline')!
      expect(issue).toBeTruthy()
      expect(correctionFor(issue, inp)).toBeNull()
    }
  })
})

describe('missing glyphs', () => {
  const probe = (missing: string) => (ch: string) => (missing.includes(ch) ? false : true)
  it('reports only the characters the probe says cannot be drawn, once each', () => {
    expect(findMissingGlyphs('Café ☃☃ 😀', 'x', probe('☃'))).toEqual(['☃'])
    expect(findMissingGlyphs('abc', 'x', () => null)).toEqual([])
    expect(findMissingGlyphs(' \n‍', 'x', () => false)).toEqual([])
  })
  it('becomes an issue on the layer', () => {
    const s = patch(settings(), 'headline', { text: 'Roofing ☃' })
    const issues = detectLayoutIssues(input(s), { glyphProbe: probe('☃') })
    const g = issues.find((i) => i.code === 'missing-glyphs')
    expect(g?.layerId).toBe('headline')
    expect(g?.severity).toBe('adjust')
    expect(issueHelp('missing-glyphs').fix).toMatch(/font/)
  })
  it('without a canvas (jsdom) the browser probe cannot tell and raises nothing', () => {
    expect(findMissingGlyphs('日本語 مرحبا', 'sans-serif', canvasGlyphProbe)).toEqual([])
  })
})

describe('low contrast correction', () => {
  it('switches white text on bright footage to dark, and not when it would not help', () => {
    const s = patch(settings(), 'headline', { color: '#ffffff' })
    const inp = input(s, { samples: [flat(0.95)] })
    const issue = evaluateLayoutQuality(inp).issues.find((i) => i.code === 'low-contrast' && i.layerId === 'headline')
    expect(issue).toBeTruthy()
    const fix = correctionFor(issue!, inp)
    expect(fix?.patch.color).toBe('#111111')
    // dark footage: white text already fine, no issue to correct
    expect(evaluateLayoutQuality(input(s, { samples: [flat(0.05)] })).issues.some((i) => i.code === 'low-contrast')).toBe(false)
  })
})

describe('low contrast correction never darkens text on dark or busy footage', () => {
  /** Alternating bright/dark cells: the MEAN is mid-bright, but half the cells swallow dark text. */
  const busy = (hi = 0.97, lo = 0.04, t = 1.5): LumaSample => ({ t, cols: 16, rows: 9, luma: Array.from({ length: 16 * 9 }, (_, i) => ((i % 16) + Math.floor(i / 16)) % 2 === 0 ? hi : lo) })
  it('keeps light text light on busy footage and answers with the band (not a dark colour)', () => {
    const s = patch(settings(), 'headline', { color: '#ffffff' })
    const inp = input(s, { samples: [busy(0.9, 0.05)] })
    // the sampled detector looks at the mean; the correction looks at the worst cell, so ask it directly
    const issue = { code: 'low-contrast', severity: 'adjust', layerId: 'headline', message: '', fixable: true } as never
    const fix = correctionFor(issue, inp)
    expect(fix?.patch.color).toBeUndefined()
    expect(fix?.patch.scrimStrength).toBeGreaterThan(0.3)
    // applying it clears the issue (worst cell now clears the bar with the band as drawn)
    const after = evaluateLayoutQuality(input(patch(s, 'headline', fix!.patch), { samples: [busy(0.9, 0.05)] }))
    expect(after.issues.some((i) => i.code === 'low-contrast' && i.layerId === 'headline')).toBe(false)
  })
  it('does not pick near-black text when one dark cell would swallow it (mean luminance misleads)', () => {
    const s = patch(settings(), 'headline', { color: '#ffffff' })
    const inp = input(s, { samples: [busy(1, 0.02)] })
    const issue = evaluateLayoutQuality(inp).issues.find((i) => i.code === 'low-contrast' && i.layerId === 'headline')
    if (issue) {
      const fix = correctionFor(issue, inp)
      expect(fix?.patch.color === '#111111').toBe(false)
    }
  })
  it('a correction never lowers the worst measured contrast', () => {
    for (const luma of [0.1, 0.4, 0.7, 0.95]) {
      for (const color of ['#ffffff', '#111111']) {
        const s = patch(settings(), 'headline', { color })
        const inp = input(s, { samples: [busy(Math.min(1, luma + 0.3), Math.max(0, luma - 0.3))] })
        const issue = evaluateLayoutQuality(inp).issues.find((i) => i.code === 'low-contrast' && i.layerId === 'headline')
        if (!issue) continue
        const fix = correctionFor(issue, inp)
        if (!fix) continue
        const layer = inp.layers.find((l) => l.layer.id === 'headline')!
        const before = worstCellContrast(layer, inp, color, layer.layer.scrimStrength)!
        const nextColor = (fix.patch.color as string | undefined) ?? color
        const after = worstCellContrast(layer, inp, nextColor, (fix.patch.scrimStrength as number | undefined) ?? layer.layer.scrimStrength)!
        expect(after).toBeGreaterThan(before)
      }
    }
  })
  it('light text on uniformly dark footage is already readable: no issue, no correction', () => {
    const s = patch(settings(), 'headline', { color: '#ffffff' })
    const inp = input(s, { samples: [flat(0.04)] })
    expect(evaluateLayoutQuality(inp).issues.some((i) => i.code === 'low-contrast')).toBe(false)
  })
})

describe('platform safe area', () => {
  const zone = { id: 'tiktok', label: 'TikTok', top: 0.08, bottom: 0.2, left: 0.05, right: 0.14 }
  it('flags text in the platform bottom UI band and moves it inside, but not a locked layer', () => {
    const s = patch(settings('9:16'), 'headline', { x: 0.5, y: 0.93 })
    const inp = input(s)
    const issue = detectLayoutIssues(inp, { platformZone: zone }).find((i) => i.code === 'platform-safe-area' && i.layerId === 'headline')
    expect(issue).toBeTruthy()
    expect(issue!.severity).toBe('review')
    const fix = correctionFor(issue!, inp, zone)
    expect(fix!.patch.y!).toBeLessThan(0.93)
    const moved = input(patch(s, 'headline', fix!.patch))
    expect(detectLayoutIssues(moved, { platformZone: zone }).some((i) => i.code === 'platform-safe-area' && i.layerId === 'headline')).toBe(false)
    const locked = input(patch(s, 'headline', { locked: true }))
    expect(correctionFor(issue!, locked, zone)).toBeNull()
  })
  it('no platform selected, no check', () => {
    expect(detectLayoutIssues(input(patch(settings('9:16'), 'headline', { y: 0.95 }))).some((i) => i.code === 'platform-safe-area')).toBe(false)
  })
})

describe('export warning', () => {
  it('lists severe problems (critical, unreadable, cut off) and ignores review notes', () => {
    const r = { status: 'needs-adjustment', blocksExport: false, notes: [], analysis: {} as never, issues: [
      { code: 'low-contrast', severity: 'adjust', message: 'a', fixable: false },
      { code: 'overlay-collision', severity: 'adjust', message: 'b', fixable: true },
      { code: 'reading-speed', severity: 'review', message: 'c', fixable: false },
      { code: 'missing-media', severity: 'critical', message: 'd', fixable: false },
    ] } as never
    expect(severeBeforeExport(r).map((i) => i.message)).toEqual(['a', 'd'])
  })
})
