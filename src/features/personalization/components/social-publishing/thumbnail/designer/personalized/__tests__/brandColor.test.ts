import { describe, expect, it } from 'vitest'
import { dominantColor } from '../brandColor'

const fill = (px: number[][]) => Uint8ClampedArray.from(px.flat())
const many = (c: number[], n: number) => Array.from({ length: n }, () => c)

describe('dominantColor', () => {
  it('prefers the logo colour over a big white background', () => {
    const hex = dominantColor(fill([...many([255, 255, 255, 255], 800), ...many([20, 90, 200, 255], 200)]))
    expect(hex).toBe('#145ac8')
  })
  it('ignores transparent pixels and near-black outlines', () => {
    const hex = dominantColor(fill([...many([200, 30, 30, 0], 900), ...many([0, 0, 0, 255], 400), ...many([220, 40, 40, 255], 100)]))
    expect(hex).toBe('#dc2828')
  })
  it('favours a vivid colour over a larger grey area', () => {
    const hex = dominantColor(fill([...many([128, 128, 128, 255], 300), ...many([230, 120, 0, 255], 250)]))
    expect(hex).toBe('#e67800')
  })
  it('gives nothing for an all-white or empty picture', () => {
    expect(dominantColor(fill(many([255, 255, 255, 255], 50)))).toBeNull()
    expect(dominantColor(new Uint8ClampedArray(0))).toBeNull()
  })
})
