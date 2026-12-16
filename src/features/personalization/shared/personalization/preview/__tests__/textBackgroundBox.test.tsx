// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TextBackgroundBox } from '../TextBackgroundBox'

afterEach(cleanup)
const bg = { color: '#0000ff', opacity: 0.8, padding: 0.4, radius: 0.3 }
const metrics = { leftPx: 100, topPx: 200, widthPx: 900, heightPx: 216, fontSizePx: 100, lineWidthsPx: [500, 300], lineHeightPx: 108, inkLeftPx: 300, inkWidthPx: 500 }

describe('TextBackgroundBox', () => {
  it('draws one SVG outline from the rounded-text-box path at the measured position', () => {
    render(<TextBackgroundBox background={bg} metrics={metrics} align="center" />)
    const svg = screen.getByTestId('text-background-svg')
    const path = svg.querySelector('path')!
    expect(path.getAttribute('d')).toMatch(/^M/)
    expect(path.getAttribute('fill')).toBe('#0000ff')
    expect(path.getAttribute('fill-opacity')).toBe('0.8')
    // width = widest line + 2 x 40px padding; left = ink left - padding
    expect(svg.getAttribute('width')).toBe('580')
    expect((svg as unknown as HTMLElement).style.left).toBe('260px')
  })
  it('scales to the editor stage and draws relative to the layer box', () => {
    render(<TextBackgroundBox background={bg} metrics={metrics} align="left" factor={0.5} origin={{ leftPx: 100, topPx: 200 }} />)
    const svg = screen.getByTestId('text-background-svg') as unknown as HTMLElement
    expect(svg.getAttribute('width')).toBe('290')
    expect(svg.style.left).toBe('80px')
  })
  it('draws nothing without a background', () => {
    render(<TextBackgroundBox background={undefined} metrics={metrics} align="center" />)
    expect(screen.queryByTestId('text-background')).toBeNull()
  })
})
