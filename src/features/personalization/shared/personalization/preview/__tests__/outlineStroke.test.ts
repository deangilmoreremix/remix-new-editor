import { describe, expect, it } from 'vitest'
import { strokeUnderlayEligible } from '../OutlineStrokeUnderlay'
import { strokeUnderlayShadowFilter, typographyCss } from '../textTypography'

const ok = { typography: { outline: { color: '#ff0000', width: 0.08 } }, lines: ['A line'], align: 'center', rtl: false, mixed: false, wordMode: false, unitMode: false }

describe('true-stroke outline: when it is used', () => {
  it('is used for plain left-to-right rows with an outline', () => {
    expect(strokeUnderlayEligible(ok)).toBe(true)
  })
  it.each([
    ['no outline', { typography: { shadow: { color: '#000000', distance: 0.1, softness: 0 } } }],
    ['no measured rows', { lines: null }],
    ['justified text', { align: 'justify' }],
    ['right-to-left text', { rtl: true }],
    ['mixed direction text', { mixed: true }],
    ['word-by-word entrance', { wordMode: true }],
    ['per-character / word / line stagger', { unitMode: true }],
  ])('falls back to the ring of hard shadows for %s', (_name, over) => {
    expect(strokeUnderlayEligible({ ...ok, ...over } as never)).toBe(false)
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
