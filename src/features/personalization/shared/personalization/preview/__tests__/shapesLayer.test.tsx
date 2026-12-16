// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { ShapesLayer } from '../ShapesLayer'
import { defaultShape } from '../shapes'

afterEach(cleanup)
const draw = (shapes: ReturnType<typeof defaultShape>[], frame: number, w = 1920, h = 1080) =>
  render(<div>{<ShapesLayer shapes={shapes} frame={frame} fps={30} compW={w} compH={h} />}</div>)

describe('ShapesLayer', () => {
  it('draws nothing without shapes (old projects are untouched)', () => {
    expect(draw([], 10).container.innerHTML).toBe('<div></div>')
    expect(render(<ShapesLayer shapes={undefined} frame={0} fps={30} compW={1920} compH={1080} />).container.innerHTML).toBe('')
  })
  it('draws one SVG path per vector shape, with its fill, outline and position', () => {
    const { container } = draw([defaultShape('star', 'a', { fill: '#ff0000', stroke: '#00ff00', strokeWidth: 10, x: 0.25, y: 0.75, animation: 'none' })], 30)
    const path = container.querySelector('[data-testid="shape-svg"] path')!
    expect(path.getAttribute('fill')).toBe('#ff0000')
    expect(path.getAttribute('stroke')).toBe('#00ff00')
    expect(path.getAttribute('stroke-width')).toBe('10')
    expect(path.getAttribute('d')).toMatch(/^M /)
    const box = container.querySelector('[data-shape-id="a"] > div') as HTMLElement
    expect(box.style.transform).toContain(`translate(${Math.round(0.25 * 1920 - 384 / 2)}px, ${Math.round(0.75 * 1080 - 384 / 2)}px)`)
  })
  it('applies rotation about the centre and opacity', () => {
    const { container } = draw([defaultShape('rect', 'a', { rotation: 30, opacity: 0.5, animation: 'none' })], 30)
    const box = container.querySelector('[data-shape-id="a"] > div') as HTMLElement
    expect(box.style.transform).toContain('rotate(30deg)')
    expect(box.style.opacity).toBe('0.5')
    expect(box.style.transformOrigin).toMatch(/px/)
  })
  it('hides outside the start/end window', () => {
    const s = defaultShape('rect', 'a', { startFrame: 10, endFrame: 20, animation: 'none' })
    expect(draw([s], 5).container.querySelector('[data-shape-id="a"]')).toBeNull()
    expect(draw([s], 15).container.querySelector('[data-shape-id="a"]')).not.toBeNull()
    expect(draw([s], 25).container.querySelector('[data-shape-id="a"]')).toBeNull()
  })
  it('draws the outline progressively with a dash offset (path draw), and the full outline once done', () => {
    const s = defaultShape('line', 'a', { drawIn: 30, animation: 'none' })
    const offset = (f: number) => Number(draw([s], f).container.querySelector('path')!.getAttribute('stroke-dashoffset'))
    expect(offset(0)).toBeGreaterThan(offset(10))
    expect(offset(10)).toBeGreaterThan(offset(20))
    expect(offset(60)).toBe(0)
  })
  it('fills a progress bar to its value and counts a counter up', () => {
    const bar = draw([defaultShape('progress-bar', 'b', { value: 50, drawIn: 10, animation: 'none' })], 100).container.querySelector('[data-testid="shape-progress-fill"]') as HTMLElement
    expect(bar.style.width).toBe('50%')
    const text = (f: number) => draw([defaultShape('counter', 'c', { from: 0, to: 1000, prefix: '$', drawIn: 30, animation: 'none' })], f).container.querySelector('[data-testid="shape-counter"]')!.textContent
    expect(text(0)).toBe('$0')
    expect(text(60)).toBe('$1,000')
    expect(Number((text(10) ?? '').replace(/[^0-9]/g, ''))).toBeGreaterThan(0)
  })
  it('stacks behind the text by default and in front when asked', () => {
    const z = (front: boolean) => Number((draw([defaultShape('rect', 'a', { front, animation: 'none' })], 5).container.querySelector('[data-shape-id="a"]') as HTMLElement).style.zIndex)
    expect(z(false)).toBeLessThan(z(true))
    expect(z(false)).toBeGreaterThan(4000) // above pictures (stack 40), below text (50+)
    expect(z(false)).toBeLessThan(5000)
  })
})
