import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setTextMeasurer, type TextMeasurer } from '../textLayout'
import { createLayer, layerTextLayout, normalizePreviewSettings, createDefaultPreviewSettings, toBox } from '../presets'
import { layerBoxMetrics } from '../../guided/overlayGeometry'
import { layerTextStyle, ctaPillStyle, textAlignFor, TEXT_SHADOW } from '../textStyle'
import {
  applyTextCase, backgroundPaddingPx, needsOutlineUnderlay, outlineUnderlayCss, textGroupOpacity, isNeutralTypography, normalizeTypography, patchTypography, textBackgroundShape, typographyCss, titleCase,
  type LayerTypography,
} from '../textTypography'
import { alignToComposition, alignToEachOther, distribute, fitScaleFor, fitSelectedText, matchTextSizes, resetAlignment, type ArrangeContext } from '../../guided/editor/arrange'
import type { PreviewLayer } from '../types'

/** Deterministic "real" font: letters 0.5em, capitals 0.7em, spaces 0.25em, plus the layer's tracking per character. */
const fixed: TextMeasurer = (text, font, size) => {
  let em = 0
  for (const ch of text) em += (ch === ' ' ? 0.25 : /[A-Z]/.test(ch) ? 0.7 : 0.5) + font.letterSpacingEm
  return em * size
}
let previous: TextMeasurer
beforeEach(() => { previous = setTextMeasurer(fixed) })
afterEach(() => { setTextMeasurer(previous) })

const W = 1920
const H = 1080
const headline = (extra: Partial<PreviewLayer> = {}): PreviewLayer => createLayer('headline', { x: 0.5, y: 0.4, scale: 0.08, ...extra })
const TEXT = 'Same day repairs you can trust'
const ctx = (over: Partial<ArrangeContext> = {}): ArrangeContext => ({ width: W, height: H, textOf: () => TEXT, ...over })

describe('normalizeTypography', () => {
  it('returns undefined for nothing, junk and neutral values so an untouched layer serializes as before', () => {
    expect(normalizeTypography(undefined)).toBeUndefined()
    expect(normalizeTypography(null)).toBeUndefined()
    expect(normalizeTypography('x')).toBeUndefined()
    expect(normalizeTypography({})).toBeUndefined()
    expect(normalizeTypography({ letterSpacing: 0, textOpacity: 1, fitText: true })).toBeUndefined()
    expect(normalizeTypography({ textCase: 'sideways', anchor: 'nowhere', outline: { color: 'red', width: 1 } })).toBeUndefined()
  })
  it('keeps valid fields and clamps numbers', () => {
    const t = normalizeTypography({ letterSpacing: 9, lineHeight: 0.1, textCase: 'upper', outline: { color: '#000', width: 0.05 }, anchor: 'bottom-right', fitText: false, fontSizePx: 99999 })!
    expect(t.letterSpacing).toBe(1)
    expect(t.lineHeight).toBe(0.6)
    expect(t.textCase).toBe('upper')
    expect(t.outline).toEqual({ color: '#000', width: 0.05 })
    expect(t.anchor).toBe('bottom-right')
    expect(t.fitText).toBe(false)
    expect(t.fontSizePx).toBe(600)
  })
  it('patchTypography removes a field with null and the whole object when it empties', () => {
    const a = patchTypography(undefined, { textCase: 'upper', letterSpacing: 0.1 })!
    expect(a).toEqual({ textCase: 'upper', letterSpacing: 0.1 })
    expect(patchTypography(a, { textCase: null })).toEqual({ letterSpacing: 0.1 })
    expect(patchTypography({ letterSpacing: 0.1 }, { letterSpacing: null })).toBeUndefined()
    expect(isNeutralTypography(undefined)).toBe(true)
  })
})

describe('saved projects (back-compat)', () => {
  it('a saved layer without typography loads with no typography key and the same values', () => {
    const saved = { kind: 'headline', id: 'headline', visible: true, x: 0.3, y: 0.2, scale: 0.07, opacity: 0.9, animation: 'fade', animationDelay: 3, startFrame: 0, text: 'Hello', textAlign: 'left' }
    const settings = normalizePreviewSettings({ ...createDefaultPreviewSettings({ aspectRatio: '16:9' }), layers: [saved] })
    const layer = settings.layers.find((l) => l.id === 'headline')!
    expect('typography' in layer).toBe(false)
    expect(layer).toMatchObject({ x: 0.3, y: 0.2, scale: 0.07, opacity: 0.9, text: 'Hello', textAlign: 'left' })
    // Saving and loading again changes nothing.
    expect(JSON.stringify(normalizePreviewSettings(JSON.parse(JSON.stringify(settings))).layers)).toBe(JSON.stringify(settings.layers))
  })
  it('a layer with typography survives a save/load round trip', () => {
    const t: LayerTypography = { letterSpacing: 0.08, textCase: 'upper', outline: { color: '#112233', width: 0.04 }, background: { color: '#000000', opacity: 0.6, padding: 0.3, radius: 0.4 }, anchor: 'top-left' }
    const settings = normalizePreviewSettings({ ...createDefaultPreviewSettings({ aspectRatio: '16:9' }), layers: [{ ...headline(), typography: t }] })
    const again = normalizePreviewSettings(JSON.parse(JSON.stringify(settings)))
    expect(again.layers.find((l) => l.id === 'headline')!.typography).toEqual(t)
  })
  it('geometry and style of an old layer are identical with, without and with empty typography', () => {
    const old = headline()
    const withEmpty = headline({ typography: normalizeTypography({}) })
    expect(toBox(withEmpty, W, H, TEXT)).toEqual(toBox(old, W, H, TEXT))
    expect(layerBoxMetrics(withEmpty, W, H, TEXT)).toEqual(layerBoxMetrics(old, W, H, TEXT))
    const base = { fontSizePx: 60, color: '#fff' }
    expect(layerTextStyle('headline', { ...base, typography: undefined })).toEqual(layerTextStyle('headline', base))
    // The role's own tracking, line height and shadow are still what an untouched layer draws.
    const s = layerTextStyle('headline', base)
    expect(s.letterSpacing).toBe('-0.02em')
    expect(s.lineHeight).toBe(1.08)
    expect(s.textShadow).toBe(TEXT_SHADOW)
    expect(ctaPillStyle({ fontSizePx: 30, background: '#28c98b', color: '#000' }).borderRadius).toBe('0.975em')
    expect(ctaPillStyle({ fontSizePx: 30, background: '#28c98b', color: '#000' }).letterSpacing).toBe('0.01em')
  })
  it('drawing-only fields (opacity, outline, shadow, gradient) never change geometry', () => {
    const plain = headline()
    const styled = headline({ typography: { textOpacity: 0.5, outline: { color: '#000000', width: 0.05 }, shadow: { color: '#000000', distance: 0.1, softness: 0.2 }, gradient: { from: '#ff0000', to: '#0000ff', angle: 45 } } })
    expect(toBox(styled, W, H, TEXT)).toEqual(toBox(plain, W, H, TEXT))
  })
})

describe('letter spacing and line spacing feed the layout engine', () => {
  it('tracking widens the measured text, the box and the selection metrics', () => {
    const plain = headline()
    const tracked = headline({ typography: { letterSpacing: 0.2 } })
    const a = layerTextLayout(plain, W, H, TEXT)
    const b = layerTextLayout(tracked, W, H, TEXT)
    expect(a.source).toBe('measured')
    // 30 characters x 0.2em x 86px = 518px wider.
    expect(b.widthPx - a.widthPx).toBeCloseTo(TEXT.length * 0.2 * a.fontSizePx, 0)
    const boxA = toBox(plain, W, H, TEXT)
    const boxB = toBox(tracked, W, H, TEXT)
    expect(boxB.inkWidthPx! - boxA.inkWidthPx!).toBeGreaterThan(400)
    expect(layerBoxMetrics(tracked, W, H, TEXT).inkWidthPx).toBe(boxB.inkWidthPx)
  })
  it('tracking can force an extra line, and the box height follows', () => {
    const long = 'Reliable comfort for every home and every season of the year, installed by certified technicians'
    const a = layerTextLayout(headline({ scale: 0.05 }), W, H, long)
    const b = layerTextLayout(headline({ scale: 0.05, typography: { letterSpacing: 0.4, fitText: false } }), W, H, long)
    expect(b.lineCount).toBeGreaterThan(a.lineCount)
    expect(b.heightPx).toBeGreaterThan(a.heightPx)
  })
  it('line spacing sets the line pitch used for the box height', () => {
    const text = 'one\ntwo\nthree'
    const a = layerTextLayout(headline(), W, H, text)
    const b = layerTextLayout(headline({ typography: { lineHeight: 1.6 } }), W, H, text)
    expect(a.lineCount).toBe(3)
    expect(b.lineHeightPx).toBeCloseTo(b.fontSizePx * 1.6)
    expect(b.heightPx).toBeCloseTo(3 * b.fontSizePx * 1.6)
    expect(toBox(headline({ typography: { lineHeight: 1.6 } }), W, H, text).heightPx).toBe(Math.round(b.heightPx))
    // The drawn CSS uses the same numbers.
    expect(layerTextStyle('headline', { fontSizePx: 60, color: '#fff', typography: { lineHeight: 1.6, letterSpacing: 0.2 } })).toMatchObject({ lineHeight: 1.6, letterSpacing: `${-0.02 + 0.2}em` })
  })
})

describe('case, manual size and fit', () => {
  it('title case capitalizes words and leaves acronyms alone', () => {
    expect(titleCase('same-day HVAC repairs for iPhone users')).toBe('Same-Day HVAC Repairs For IPhone Users')
    expect(applyTextCase('Hello World', 'upper')).toBe('HELLO WORLD')
    expect(applyTextCase('Hello World', 'lower')).toBe('hello world')
    expect(applyTextCase('Hello', undefined)).toBe('Hello')
  })
  it('upper case is measured as upper case (capitals are wider)', () => {
    const a = layerTextLayout(headline(), W, H, TEXT)
    const b = layerTextLayout(headline({ typography: { textCase: 'upper' } }), W, H, TEXT)
    expect(b.lines.join(' ')).toBe(TEXT.toUpperCase())
    expect(b.widthPx).toBeGreaterThan(a.widthPx)
  })
  it('a manual font size replaces the scale, scaled to the frame height', () => {
    expect(toBox(headline({ typography: { fontSizePx: 108 } }), W, H, 'Hi').fontSizePx).toBe(108)
    expect(toBox(headline({ typography: { fontSizePx: 108 } }), 1080, 1920, 'Hi').fontSizePx).toBe(192)
  })
  it('fit off keeps an oversize word at its size; fit on (default) shrinks it', () => {
    const word = 'Extraordinarilylongwordthatcannotfit'
    const layer = headline({ scale: 0.3 })
    const fitted = layerTextLayout(layer, W, H, word)
    const kept = layerTextLayout({ ...layer, typography: { fitText: false } }, W, H, word)
    expect(fitted.shrunk).toBe(true)
    expect(kept.shrunk).toBe(false)
    expect(kept.fontSizePx).toBeGreaterThan(fitted.fontSizePx)
  })
})

describe('nine-point anchor', () => {
  it('pins the left, centre or right edge of the box to x, and top/middle/bottom to y', () => {
    const base = headline({ x: 0.5, y: 0.5 })
    const c = toBox(base, W, H, 'Hello')
    const l = toBox({ ...base, typography: { anchor: 'top-left' } }, W, H, 'Hello')
    const r = toBox({ ...base, typography: { anchor: 'bottom-right' } }, W, H, 'Hello')
    expect(c.leftPx + c.widthPx / 2).toBeCloseTo(W / 2, 0)
    expect(l.leftPx).toBe(W / 2)
    expect(r.leftPx + r.widthPx).toBe(W / 2)
    const heightOf = (b: ReturnType<typeof toBox>) => b.heightPx ?? 0
    expect(r.topPx + heightOf(r)).toBeCloseTo(H / 2, 0)
    const m = toBox({ ...base, typography: { anchor: 'middle-left' } }, W, H, 'Hello')
    expect(Math.abs(m.topPx + heightOf(m) / 2 - H / 2)).toBeLessThanOrEqual(1)
  })
  it('a left/right anchor reads from that edge unless the customer chose an alignment', () => {
    const box = { leftPx: 0, widthPx: 400 }
    expect(textAlignFor({ x: 0.5, typography: { anchor: 'top-right' } }, box, W, 'x')).toBe('right')
    expect(textAlignFor({ x: 0.5, typography: { anchor: 'top-left' } }, box, W, 'x')).toBe('left')
    expect(textAlignFor({ x: 0.5, textAlign: 'center', typography: { anchor: 'top-left' } }, box, W, 'x')).toBe('center')
    expect(textAlignFor({ x: 0.5 }, box, W, 'x')).toBe('center')
  })
})

describe('drawing CSS', () => {
  it('outline is a ring of round hard shadows (no stroke miters); a custom shadow replaces the default; opacity is a group fade done by TextOpacityGroup, never a css opacity', () => {
    const css = typographyCss({ outline: { color: '#ff0000', width: 0.05 }, shadow: { color: '#00ff00', distance: 0.1, softness: 0.2 } }, 100, TEXT_SHADOW)
    expect(css.opacity).toBeUndefined()
    expect(css.WebkitTextStroke).toBeUndefined()
    const parts = String(css.textShadow).split(/, (?=-?\d)/)
    // 16 ring shadows of 5px (0.05em x 100px), then the drop shadow, and not the default one.
    expect(parts).toHaveLength(17)
    expect(parts[0]).toBe('5.00px 0.00px 0px #ff0000')
    expect(parts[16]).toBe('7.07px 7.07px 20.00px #00ff00')
    expect(String(css.textShadow)).not.toContain('rgba(0,0,0,.55)')
    expect(typographyCss({ letterSpacing: 0.1 }, 100, TEXT_SHADOW).textShadow).toBe(TEXT_SHADOW)
    expect(typographyCss({ shadow: { color: '#000000', distance: 0, softness: 0 } }, 100, TEXT_SHADOW).textShadow).toBe('none')
  })
  it('translucent text draws the same ring and shadow as opaque text (the group fade is done by TextOpacityGroup) and exposes its group opacity', () => {
    const t = { textOpacity: 0.5, outline: { color: '#ff0000', width: 0.05 }, shadow: { color: '#00ff00', distance: 0.1, softness: 0.2 } }
    const css = typographyCss(t, 100, TEXT_SHADOW)
    expect(css.opacity).toBeUndefined()
    expect(css.filter).toBeUndefined()
    expect(String(css.textShadow).split(/, (?=-?\d)/)).toHaveLength(17)
    expect(typographyCss({ outline: t.outline, shadow: t.shadow }, 100, TEXT_SHADOW).textShadow).toBe(css.textShadow)
    expect(textGroupOpacity(t)).toBe(0.5)
    expect(textGroupOpacity({ textOpacity: 1 })).toBeUndefined()
    expect(textGroupOpacity(undefined)).toBeUndefined()
  })
  it('gradient text carries its shadow as a filter (a text-shadow would paint over the gradient); its outline comes from the underlay copy', () => {
    const css = typographyCss({ gradient: { from: '#ff0000', to: '#0000ff', angle: 0 }, outline: { color: '#000000', width: 0.03 }, shadow: { color: '#000000', distance: 0.05, softness: 0.1 } }, 100, TEXT_SHADOW)
    expect(css.textShadow).toBe('none')
    expect(css.WebkitTextStroke).toBeUndefined()
    expect(css.filter).toBe('drop-shadow(3.54px 3.54px 10.00px #000000)')
  })
  it('gradient clips to the text and sits on the glyph extent when the element is wider than the text', () => {
    const css = typographyCss({ gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } }, 100, TEXT_SHADOW, { offsetLeftPx: 40, widthPx: 500, heightPx: 120 })
    expect(css.backgroundImage).toBe('linear-gradient(90deg, #ff0000, #0000ff)')
    expect(css.backgroundClip).toBe('text')
    expect(css.WebkitTextFillColor).toBe('transparent')
    expect(css.backgroundSize).toBe('500.00px 155.00px')
    expect(css.backgroundPosition).toBe('40.00px 0px')
  })
})

describe('text background box (@remotion/rounded-text-box)', () => {
  const bg = { color: '#000000', opacity: 0.6, padding: 0.5, radius: 0.3 }
  it('hugs the measured lines: width = widest line + padding, height = lines + vertical padding', () => {
    const font = 100
    const shape = textBackgroundShape({ background: bg, lineWidthsPx: [600, 400, 500], lineHeightPx: 108, fontSizePx: font, blockTopPx: 300, inkLeftPx: 700, inkWidthPx: 600, align: 'center' })!
    const pad = backgroundPaddingPx(bg, font)
    expect(shape.widthPx).toBeCloseTo(600 + 2 * pad.x)
    expect(shape.heightPx).toBeCloseTo(3 * 108 + 2 * pad.y)
    expect(shape.leftPx).toBeCloseTo(700 - pad.x)
    expect(shape.topPx).toBeCloseTo(300 - pad.y)
    expect(shape.d.startsWith('M')).toBe(true)
    expect(shape.opacity).toBe(0.6)
  })
  it('layout metrics expose per-line widths and the padding bleed for collision checks', () => {
    const layer = headline({ typography: { background: bg } })
    const m = layerBoxMetrics(layer, W, H, TEXT)
    expect(m.lineWidthsPx!.length).toBe(m.lines!.length)
    expect(m.bleedXPx).toBeCloseTo(0.5 * m.fontSizePx)
    expect(layerBoxMetrics(headline(), W, H, TEXT).bleedXPx).toBeUndefined()
  })
  it('a justified block gets one box over its whole width', () => {
    const shape = textBackgroundShape({ background: bg, lineWidthsPx: [300, 200], lineHeightPx: 100, fontSizePx: 100, blockTopPx: 0, inkLeftPx: 0, inkWidthPx: 800, align: 'justify' })!
    expect(shape.widthPx).toBeCloseTo(800 + 2 * 50)
  })
})

describe('arrange actions', () => {
  const a = createLayer('headline', { id: 'a', x: 0.3, y: 0.2, scale: 0.06 })
  const b = createLayer('offer', { id: 'b', x: 0.55, y: 0.5, scale: 0.05 })
  const c = createLayer('tagline', { id: 'c', x: 0.8, y: 0.8, scale: 0.04 })
  const apply = (layers: PreviewLayer[], patches: { id: string; patch: Partial<PreviewLayer> }[]) => layers.map((l) => ({ ...l, ...(patches.find((p) => p.id === l.id)?.patch ?? {}) }))
  const boxes = (layers: PreviewLayer[]) => layers.map((l) => { const m = layerBoxMetrics(l, W, H, TEXT); return { l: m.inkLeftPx ?? m.leftPx, r: (m.inkLeftPx ?? m.leftPx) + (m.inkWidthPx ?? m.widthPx), t: m.topPx, bt: m.topPx + m.heightPx } })

  it('aligns to the composition: left edge at the safe margin, centre at the middle', () => {
    const moved = apply([a, b, c], alignToComposition([a, b, c], 'left', ctx()))
    for (const bx of boxes(moved)) expect(Math.abs(bx.l - W * 0.02)).toBeLessThanOrEqual(1.5)
    const centered = apply([a, b, c], alignToComposition([a, b, c], 'hcenter', ctx()))
    for (const bx of boxes(centered)) expect(Math.abs((bx.l + bx.r) / 2 - W / 2)).toBeLessThanOrEqual(1.5)
    const bottom = apply([a, b, c], alignToComposition([a, b, c], 'bottom', ctx()))
    for (const bx of boxes(bottom)) expect(Math.abs(bx.bt - H * 0.98)).toBeLessThanOrEqual(1.5)
  })
  it('aligns to each other: all share the left-most left edge', () => {
    const before = boxes([a, b, c])
    const left = Math.min(...before.map((x) => x.l))
    const moved = apply([a, b, c], alignToEachOther([a, b, c], 'left', ctx()))
    for (const bx of boxes(moved)) expect(Math.abs(bx.l - left)).toBeLessThanOrEqual(1.5)
    expect(alignToEachOther([a], 'left', ctx())).toEqual([])
  })
  it('distributes with equal gaps and leaves the outermost layers where they are', () => {
    const l1 = createLayer('headline', { id: 'l1', x: 0.2, y: 0.3, scale: 0.04, text: 'aaa' })
    const l2 = createLayer('headline', { id: 'l2', x: 0.35, y: 0.3, scale: 0.04, text: 'bbbbbbbb' })
    const l3 = createLayer('headline', { id: 'l3', x: 0.9, y: 0.3, scale: 0.04, text: 'cc' })
    const textOf = (l: PreviewLayer) => l.text
    const c2 = ctx({ textOf })
    const moved = apply([l1, l2, l3], distribute([l1, l2, l3], 'horizontal', c2))
    const bx = moved.map((l) => { const m = layerBoxMetrics(l, W, H, l.text); return { l: m.inkLeftPx ?? m.leftPx, r: (m.inkLeftPx ?? m.leftPx) + (m.inkWidthPx ?? m.widthPx) } }).sort((p, q) => p.l - q.l)
    expect(Math.abs((bx[1]!.l - bx[0]!.r) - (bx[2]!.l - bx[1]!.r))).toBeLessThanOrEqual(2)
    expect(distribute([l1, l2], 'horizontal', c2)).toEqual([])
  })
  it('never moves locked layers', () => {
    expect(alignToComposition([{ ...a, locked: true }], 'left', ctx())).toEqual([])
  })
  it('matches text sizes to the reference layer', () => {
    const patches = matchTextSizes([a, b, c], a)
    expect(patches.map((p) => p.id)).toEqual(['b', 'c'])
    expect(patches.every((p) => p.patch.scale === a.scale)).toBe(true)
    expect(matchTextSizes([a, createLayer('logo', { id: 'logo' })], createLayer('logo', { id: 'logo' }))).toEqual([])
  })
  it('resets alignment choices and keeps position', () => {
    const custom = { ...a, textAlign: 'left' as const, verticalAlign: 'bottom' as const, typography: { anchor: 'top-left' as const, letterSpacing: 0.1 } }
    const [p] = resetAlignment([custom])
    expect(p!.patch).toMatchObject({ textAlign: undefined, verticalAlign: undefined, typography: { letterSpacing: 0.1 } })
    expect(resetAlignment([a])).toEqual([])
  })
  it('fit text grows short text to the widest size that keeps its lines inside the frame, and shrinks text that overflows', () => {
    const small = createLayer('headline', { id: 's', x: 0.5, y: 0.3, scale: 0.03 })
    const grown = fitScaleFor(small, ctx({ textOf: () => 'Hi there' }))!
    expect(grown).toBeGreaterThan(0.03)
    expect(grown).toBeLessThanOrEqual(0.2)
    const huge = createLayer('headline', { id: 'h', x: 0.5, y: 0.3, scale: 0.2 })
    const longText = 'Reliable comfort for every home and every season'
    const shrunk = fitScaleFor({ ...huge, maxLines: 1 }, ctx({ textOf: () => longText }))!
    // One line of this text at the fitted size is no wider than the safe width.
    const m = layerBoxMetrics({ ...huge, scale: shrunk, maxLines: 1 }, W, H, longText)
    expect((m.inkWidthPx ?? m.widthPx)).toBeLessThanOrEqual(W * 0.9 + 1)
    expect(fitSelectedText([{ ...small, locked: true }], ctx())).toEqual([])
    expect(fitScaleFor(createLayer('logo', { id: 'logo' }), ctx())).toBeNull()
  })
})

describe('outline underlay for opaque gradient text', () => {
  const g = { from: '#ff0000', to: '#0000ff', angle: 90 }
  it('is needed for an outline on gradient text (opaque or not: the group fade covers the underlay)', () => {
    expect(needsOutlineUnderlay({ gradient: g, outline: { color: '#000000', width: 0.05 } })).toBe(true)
    expect(needsOutlineUnderlay({ gradient: g })).toBe(false)
    expect(needsOutlineUnderlay({ outline: { color: '#000000', width: 0.05 } })).toBe(false)
    expect(needsOutlineUnderlay({ gradient: g, outline: { color: '#000000', width: 0.05 }, textOpacity: 0.5 })).toBe(true)
    expect(needsOutlineUnderlay(undefined)).toBe(false)
  })
  it('the ring copy is plain text in the outline color with a ring of hard shadows of the outline width', () => {
    const css = outlineUnderlayCss({ gradient: g, outline: { color: '#00ff00', width: 0.05 } }, 100)
    expect(css.backgroundImage).toBe('none')
    expect(css.WebkitTextFillColor).toBe('#00ff00')
    const shadows = String(css.textShadow).split('), ').length
    expect(shadows === 1 ? String(css.textShadow).split(' 0px #00ff00').length - 1 : shadows).toBeGreaterThanOrEqual(16)
    expect(String(css.textShadow)).toContain('5.00px 0.00px 0px #00ff00')
  })
  it('the main gradient copy still draws no text-shadow ring (its shadow stays a filter)', () => {
    const css = typographyCss({ gradient: g, outline: { color: '#00ff00', width: 0.05 } }, 100, TEXT_SHADOW)
    expect(css.textShadow).toBe('none')
  })
})

describe('call-to-action pill typography', () => {
  const pill = (typography?: LayerTypography) => ctaPillStyle({ fontSizePx: 60, background: '#22c55e', color: '#000000', typography })
  it('gets the outline ring and custom shadow as a label text-shadow (the pill itself keeps its own box shadow)', () => {
    const plain = pill()
    expect(plain.textShadow).toBeUndefined()
    const s = pill({ outline: { color: '#ff0000', width: 0.05 }, shadow: { color: '#0000ff', distance: 0.1, softness: 0.2 } })
    expect(String(s.textShadow).split(/, (?=-?\d)/)).toHaveLength(17)
    expect(String(s.textShadow)).toContain('#ff0000')
    expect(s.boxShadow).toBe(plain.boxShadow)
  })
  it('an outline alone (no custom shadow, no role default shadow) is a valid ring without a stray "none"', () => {
    const s = String(pill({ outline: { color: '#ff0000', width: 0.04 } }).textShadow)
    expect(s).not.toContain('none')
    expect(s.split(/, (?=-?\d)/)).toHaveLength(16)
  })
  it('letter spacing and line spacing still apply; typography without outline or shadow changes no shadow', () => {
    expect(pill({ letterSpacing: 0.1 }).letterSpacing).not.toBe(pill().letterSpacing)
    expect(pill({ letterSpacing: 0.1 }).textShadow).toBeUndefined()
  })
})

describe('gradient text overflow below the line box', () => {
  it('pads the gradient box for descenders without moving the text (equal negative margin) and stretches the gradient image by the same amount', async () => {
    const { typographyCss, gradientOverflowPx } = await import('../textTypography')
    const t = { gradient: { from: '#ffffff', to: '#ffff00', angle: 90 }, outline: { color: '#ff0000', width: 0.06 } }
    for (const under of [true, false]) {
      const css = typographyCss(t as never, 100, 'none', { offsetLeftPx: 0, widthPx: 500, heightPx: 120 }, under) as Record<string, string>
      expect(css.paddingBottom).toBe('35px')
      expect(css.marginBottom).toBe('-35px')
      expect(css.backgroundSize).toBe('500.00px 155.00px')
    }
    expect(gradientOverflowPx(100)).toBe(35)
    expect((typographyCss({ outline: { color: '#f00', width: 0.05 } } as never, 100, 'none') as Record<string, string>).paddingBottom).toBeUndefined()
  })
})
