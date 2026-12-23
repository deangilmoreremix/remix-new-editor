import { describe, expect, it } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { OutlineStrokeUnderlay, StrokedCtaLabel, strokeUnderlayEligible, strokeUnitEligible } from '../OutlineStrokeUnderlay'
import { strokeUnderlayShadowFilter, typographyCss } from '../textTypography'

const ok = { typography: { outline: { color: '#ff0000', width: 0.08 } }, lines: ['A line'], align: 'center', rtl: false, mixed: false, wordMode: false, unitMode: false }

describe('true-stroke outline: when it is used', () => {
  it('is used for plain left-to-right rows with an outline', () => {
    expect(strokeUnderlayEligible(ok)).toBe(true)
  })
  it('is used for static right-to-left rows too (Arabic, Hebrew)', () => {
    expect(strokeUnderlayEligible({ ...ok, rtl: true })).toBe(true)
  })
  it.each([
    ['no outline', { typography: { shadow: { color: '#000000', distance: 0.1, softness: 0 } } }],
    ['no measured rows', { lines: null }],
    ['justified text (stroked per word instead)', { align: 'justify' }],
    ['word-by-word entrance (stroked per word instead)', { wordMode: true }],
    ['per-character / word / line stagger (stroked per unit instead)', { unitMode: true }],
  ])('single-SVG rows are not used for %s', (_name, over) => {
    expect(strokeUnderlayEligible({ ...ok, ...over } as never)).toBe(false)
  })
})

describe('true-stroke outline: mixed-direction text', () => {
  it('is stroked as ONE svg text per row (one bidi run), static or with a word entrance', () => {
    expect(strokeUnderlayEligible({ ...ok, mixed: true, rtl: true })).toBe(true)
    expect(strokeUnderlayEligible({ ...ok, mixed: true, rtl: false, wordMode: true })).toBe(true)
  })
  it('strokes character / word / line stagger as one svg text with per-unit tspans; justified stays on the ring, and mixed text is never stroked per word box', () => {
    expect(strokeUnderlayEligible({ ...ok, mixed: true, unitMode: true })).toBe(true)
    expect(strokeUnderlayEligible({ ...ok, mixed: false, unitMode: true })).toBe(false)
    expect(strokeUnderlayEligible({ ...ok, mixed: true, unitMode: true, align: 'justify' })).toBe(false)
    expect(strokeUnderlayEligible({ ...ok, mixed: true, align: 'justify' })).toBe(false)
    expect(strokeUnitEligible({ ...ok, mixed: true, wordMode: true })).toBe(false)
  })
  it('fades each stagger unit of a mixed row with its own tspan opacity, spaces included, in one text element', () => {
    const typography = { outline: { color: '#ff0000', width: 0.06 } }
    const host: React.CSSProperties = { fontFamily: 'sans-serif', fontWeight: 700, lineHeight: 1.1, textAlign: 'right' }
    const html = renderToStaticMarkup(React.createElement(OutlineStrokeUnderlay, { typography, fontSizePx: 40, widthPx: 400, hostStyle: host, lines: ['ab ج'], rtl: true, defaultShadow: 'none', rowUnits: () => [{ text: 'a', opacity: 1 }, { text: 'b', opacity: 0.5 }, { text: ' ', opacity: 1 }, { text: 'ج', opacity: 0 }], children: 'x' }))
    expect((html.match(/<text /g) ?? []).length).toBe(1)
    expect((html.match(/<tspan/g) ?? []).length).toBe(4)
    expect(html).toContain('fill-opacity="0.5"')
    expect(html).toContain('fill-opacity="0"')
  })
  it('draws a row with both scripts as a single text element in the paragraph direction', () => {
    const typography = { outline: { color: '#ff0000', width: 0.06 } }
    const host: React.CSSProperties = { fontFamily: 'sans-serif', fontWeight: 700, lineHeight: 1.1, textAlign: 'right' }
    const html = renderToStaticMarkup(React.createElement(OutlineStrokeUnderlay, { typography, fontSizePx: 40, widthPx: 400, hostStyle: host, lines: ['خدمات HVAC الموثوقة'], rtl: true, defaultShadow: 'none', children: 'x' }))
    expect(html.match(/<text /g)?.length).toBe(1)
    expect(html).toContain('direction="rtl"')
    expect(html).toContain('خدمات HVAC الموثوقة')
  })
  it('fades the words of a mixed row with per-word tspans (rowWords)', () => {
    const typography = { outline: { color: '#ff0000', width: 0.06 } }
    const html = renderToStaticMarkup(React.createElement(OutlineStrokeUnderlay, { typography, fontSizePx: 40, widthPx: 400, hostStyle: { fontFamily: 'sans-serif' }, lines: ['a b'], rowWords: (line: string) => line.split(' ').map((t, i) => ({ text: t, opacity: i === 0 ? 1 : 0.25 })), defaultShadow: 'none', children: 'x' }))
    expect(html.match(/<tspan /g)?.length).toBe(2)
    expect(html).toContain('stroke-opacity="0.25"')
  })
})

describe('true-stroke outline: per-unit mode (entrance, stagger, justified, right-to-left)', () => {
  it.each([
    ['word entrance', { wordMode: true }],
    ['stagger', { unitMode: true }],
    ['justified', { align: 'justify', lines: null }],
    ['word entrance in Arabic', { wordMode: true, rtl: true }],
  ])('is used for %s', (_name, over) => {
    expect(strokeUnitEligible({ ...ok, ...over } as never)).toBe(true)
  })
  it.each([
    ['plain static rows', {}],
    ['no outline', { typography: {}, wordMode: true }],
    ['mixed direction (one bidi run: stroked as rows instead)', { wordMode: true, mixed: true }],
  ])('is not used for %s', (_name, over) => {
    expect(strokeUnitEligible({ ...ok, ...over } as never)).toBe(false)
  })
  const host: React.CSSProperties = { fontFamily: 'sans-serif', fontSize: 40, fontWeight: 700, lineHeight: 1.1, letterSpacing: '0.02em', textAlign: 'center' }
  const typography = { outline: { color: '#ff0000', width: 0.08 } }
  it('puts one stroke svg inside every unit span, in the underlay only', () => {
    const html = renderToStaticMarkup(
      React.createElement(OutlineStrokeUnderlay, { units: true, typography, fontSizePx: 40, widthPx: 400, hostStyle: host, defaultShadow: 'none', children: (stroke: (t: string) => React.ReactNode) => ['one', 'two', 'three'].map((w) => React.createElement('span', { key: w, style: { display: 'inline-block', position: 'relative' } }, stroke(w), w)) }),
    )
    expect(html.match(/data-testid="unit-stroke"/g)?.length).toBe(3)
    expect(html).toContain('data-outline-kind="svg-stroke-units"')
    expect(html).toContain('stroke-linejoin="round"')
  })
  it('a right-to-left unit is stroked with direction rtl', () => {
    const html = renderToStaticMarkup(
      React.createElement(OutlineStrokeUnderlay, { units: true, rtl: true, typography, fontSizePx: 40, widthPx: 400, hostStyle: host, defaultShadow: 'none', children: (stroke: (t: string) => React.ReactNode) => stroke('مرحبا') }),
    )
    expect(html).toContain('direction="rtl"')
  })
  it('the CTA label is stroked as centred rows under the label', () => {
    const html = renderToStaticMarkup(
      React.createElement(StrokedCtaLabel, { typography, fontSizePx: 40, pillStyle: host, lines: ['Book now', 'today'], defaultShadow: 'none', rows: (d: boolean) => ['Book now', 'today'].map((l) => React.createElement('div', { key: l, 'data-testid': d ? undefined : 'text-line' }, l)) }),
    )
    expect(html.match(/<text /g)?.length).toBe(2)
    expect(html.match(/data-testid="text-line"/g)?.length).toBe(2)
  })
})

describe('true-stroke outline: CSS of the text itself', () => {
  const t = { outline: { color: '#ff0000', width: 0.08 }, shadow: { color: '#00ff00', distance: 0.1, softness: 0.2 } }
  it('with the stroke underlay the text carries neither the ring nor the shadow', () => {
    const css = typographyCss(t, 100, '0 2px 14px rgba(0,0,0,.55)', undefined, true)
    expect(css.textShadow).toBe('none')
    expect(css.filter).toBeUndefined()
  })
  it('without it nothing changes: a ring of text-shadows (solid) as before', () => {
    const css = typographyCss(t, 100, '0 2px 14px rgba(0,0,0,.55)')
    expect(String(css.textShadow)).toContain('#ff0000')
    expect(String(css.textShadow).split('0px #ff0000').length).toBeGreaterThan(8) // a ring of hard shadows
  })
  it('gradient text keeps its gradient clip under the stroke underlay', () => {
    const css = typographyCss({ ...t, gradient: { from: '#ffffff', to: '#ffff00', angle: 90 } }, 100, 'none', undefined, true)
    expect(css.WebkitBackgroundClip).toBe('text')
    expect(css.WebkitTextFillColor).toBe('transparent')
    expect(String(css.backgroundImage)).toContain('linear-gradient')
  })
  it('the shadow moves to the underlay as a drop-shadow filter (blur halved), or the role default, or none', () => {
    expect(strokeUnderlayShadowFilter(t, 100, 'x')).toBe('drop-shadow(7.07px 7.07px 10.00px #00ff00)')
    expect(strokeUnderlayShadowFilter({ outline: t.outline }, 100, '0 2px 14px rgba(0,0,0,.55)')).toContain('drop-shadow')
    expect(strokeUnderlayShadowFilter({ outline: t.outline }, 100, 'none')).toBeUndefined()
    expect(strokeUnderlayShadowFilter({ outline: t.outline, shadow: { color: '#000000', distance: 0, softness: 0 } }, 100, 'x')).toBeUndefined()
  })
})
