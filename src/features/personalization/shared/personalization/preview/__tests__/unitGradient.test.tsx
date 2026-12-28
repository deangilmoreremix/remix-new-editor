import { describe, expect, it, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// A fixed width per character so the unit positions are exact (the browser measures; the test pins the arithmetic).
vi.mock('../textLayout', async (orig) => ({ ...(await orig<typeof import('../textLayout')>()), remotionMeasurer: (text: string, _f: unknown, size: number) => [...text].length * size * 0.5 }))

import { makeUnitGradient } from '../unitGradient'
import { MotionText } from '../MotionText'

const base = { image: 'linear-gradient(90deg, #fff, #ff0)', host: { fontFamily: 'sans-serif' } as React.CSSProperties, fontSizePx: 10, lineHeightPx: 12, blockWidthPx: 200, rowCount: 2, align: 'left' as const, rtl: false }

describe('per-unit gradient slices', () => {
  it('shifts each unit by its measured offset in the row and row index', () => {
    const f = makeUnitGradient(base)
    // 5 px per character: "ab" before -> 10 px; second row -> 12 px down
    expect(f(0, 'c', 'ab', 'abcd').backgroundPosition).toBe('-10.00px 0.00px')
    expect(f(1, 'x', '', 'xy').backgroundPosition).toBe('0.00px -12.00px')
    expect(f(0, 'c', 'ab', 'abcd').backgroundSize).toBe('200.00px 24.00px')
  })
  it('centres and right-aligns the row start, and counts from the right for right-to-left rows', () => {
    // row "abcd" = 20 px wide in a 200 px block
    expect(makeUnitGradient({ ...base, align: 'center' })(0, 'a', '', 'abcd').backgroundPosition).toBe('-90.00px 0.00px')
    expect(makeUnitGradient({ ...base, align: 'right' })(0, 'a', '', 'abcd').backgroundPosition).toBe('-180.00px 0.00px')
    expect(makeUnitGradient({ ...base, align: 'right', rtl: true })(0, 'a', '', 'abcd').backgroundPosition).toBe('-195.00px 0.00px')
  })
  it('uses the ink box when the block is wider than its glyphs', () => {
    const f = makeUnitGradient({ ...base, ink: { offsetLeftPx: 30, widthPx: 120, heightPx: 20 } })
    expect(f(0, 'b', 'a', 'abc').backgroundSize).toBe('120.00px 20.00px')
    expect(f(0, 'b', 'a', 'abc').backgroundPosition).toBe('25.00px 0.00px')
  })
})

describe('MotionText with a gradient', () => {
  const props = { lines: ['ab cd'], rows: true, mode: 'char' as const, frame: 100, startFrame: 0, fps: 30, motion: undefined, animation: 'fade', fontSizePx: 10 }
  it('keeps the fade on the outer span and puts the gradient on an inner span', () => {
    const html = renderToStaticMarkup(React.createElement(MotionText, { ...props, unitGradient: makeUnitGradient(base) }))
    expect(html.match(/data-testid="motion-unit"/g)?.length).toBe(4)
    expect(html.match(/[^-]background-clip:text/g)?.length).toBe(4)
    // every gradient span is INSIDE a motion-unit span: opacity never shares an element with the clip
    expect(html).toMatch(/<span data-testid="motion-unit"[^>]*opacity[^>]*><span style="[^"]*background-clip:text/)
  })
  it('draws plain units without a gradient and ignores it for decorative copies', () => {
    expect(renderToStaticMarkup(React.createElement(MotionText, props))).not.toContain('background-clip')
    expect(renderToStaticMarkup(React.createElement(MotionText, { ...props, decorative: true, unitGradient: makeUnitGradient(base) }))).not.toContain('background-clip')
  })
})
