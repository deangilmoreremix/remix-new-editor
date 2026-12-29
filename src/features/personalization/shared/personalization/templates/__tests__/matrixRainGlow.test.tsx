// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('remotion', async (orig) => ({ ...(await orig<typeof import('remotion')>()), useCurrentFrame: () => 12, useVideoConfig: () => ({ width: 200, height: 100, fps: 30, durationInFrames: 60 }) }))

import { MatrixRain, shiftTextShadowX } from '../_upstream/rve-matrix-rain/MatrixRain'

describe('shiftTextShadowX', () => {
  it('moves the x offset of a text-shadow', () => {
    expect(shiftTextShadowX('0px 0px 8px rgba(217, 255, 0, 0.9)', 3000)).toBe('3000px 0px 8px rgba(217, 255, 0, 0.9)')
    expect(shiftTextShadowX('0 0 8px rgba(59, 130, 246, 0.9)', 100)).toBe('100px 0px 8px rgba(59, 130, 246, 0.9)')
    expect(shiftTextShadowX('2px -3px 4px red', -10)).toBe('-8px -3px 4px red')
  })
  it('returns null for a value it does not understand', () => {
    expect(shiftTextShadowX('rgba(0,0,0,.5) 0 0 8px', 10)).toBeNull()
    expect(shiftTextShadowX('', 10)).toBeNull()
  })
})

// Slice final35: Chromium paints a text-shadow at its own alpha whatever the glyph colour's alpha; the web renderer multiplies them (alpha 0.4 glyph, 0.9 glow
// came out as 0.36 glow: rve-matrix-rain 16:9 0.96 % -> 0 %). The export draws the glow from an opaque, far-left glyph and the glyph without a shadow.
describe('MatrixRain exportGlowCopy', () => {
  it('default markup: one element per drop with the shadow on the semi-transparent glyph (the upstream markup)', () => {
    const { container } = render(<MatrixRain background="transparent" columnWidth={20} />)
    const drops = container.firstElementChild!.children
    expect(drops.length).toBe(10)
    const first = drops[0] as HTMLElement
    expect(first.style.textShadow).toContain('rgba(59, 130, 246, 0.9)')
    expect(first.style.color).toMatch(/^rgba\(255, 255, 255, /)
  })
  it('export markup: an opaque glow glyph far left with the shifted shadow, then the glyph with no shadow', () => {
    const { container } = render(<MatrixRain background="transparent" columnWidth={20} exportGlowCopy />)
    const els = Array.from(container.firstElementChild!.children) as HTMLElement[]
    expect(els.length).toBe(20)
    const [glow, glyph] = els
    expect(parseFloat(glow.style.left)).toBe(-3000)
    expect(glow.style.color).toBe('rgb(255, 255, 255)')
    expect(glow.style.textShadow).toContain('3000px')
    expect(glow.textContent).toBe(glyph.textContent)
    expect(glyph.style.textShadow).toBe('')
    expect(glyph.style.color).toMatch(/^rgba\(255, 255, 255, 0\./)
    expect(glyph.style.top).toBe(glow.style.top)
  })
  it('keeps the upstream markup when the glow cannot be shifted', () => {
    const { container } = render(<MatrixRain background="transparent" columnWidth={20} exportGlowCopy glow="rgba(0,0,0,.5) 0 0 8px" />)
    expect(container.firstElementChild!.children.length).toBe(10)
  })
})
