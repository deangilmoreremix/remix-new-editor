import { describe, expect, it } from 'vitest'
import { coverPlacement, imageMotionTransform, isAnimatedImageUrl, normalizeImageStyle, normalizeKenBurns, ROUNDED_RECT_DEFAULT } from '../imageStyle'
import { normalizeVideoFreeze, videoFreezeFrames, hasVideoRetiming } from '../videoTiming'
import { normalizePreviewSettings } from '../presets'
import { hasMixedDirection } from '../textLayout'

describe('image flip and Ken Burns', () => {
  it('keeps flips and a valid Ken Burns, clamps it, drops invalid ones', () => {
    const s = normalizeImageStyle({ ...ROUNDED_RECT_DEFAULT, flipX: true, flipY: false, kenBurns: { zoom: 9, direction: 'out', panX: -4, panY: 0.5 } })!
    expect(s.flipX).toBe(true)
    expect(s.flipY).toBeUndefined()
    expect(s.kenBurns).toEqual({ zoom: 0.6, direction: 'out', panX: -1, panY: 0.5 })
    expect(normalizeKenBurns({ zoom: 0 })).toBeUndefined()
    expect(normalizeImageStyle({ ...ROUNDED_RECT_DEFAULT })!.kenBurns).toBeUndefined()
  })
  it('is frame-driven: none without motion, flip scale, zoom grows from 1 to 1+zoom', () => {
    expect(imageMotionTransform({}, 10, 0, 100)).toBeUndefined()
    expect(imageMotionTransform({ flipX: true }, 0, 0, 1)).toBe('scale(-1, 1)')
    const kb = { zoom: 0.5, direction: 'in' as const, panX: 0, panY: 0 }
    expect(imageMotionTransform({ kenBurns: kb }, 0, 0, 100)).toContain('scale(1.00000)')
    expect(imageMotionTransform({ kenBurns: kb }, 100, 0, 100)).toContain('scale(1.50000)')
    expect(imageMotionTransform({ kenBurns: { ...kb, direction: 'out' } }, 0, 0, 100)).toContain('scale(1.50000)')
    expect(imageMotionTransform({ kenBurns: { ...kb, panX: 1 }, flipY: true }, 100, 0, 100)).toBe('translate(25.000%, 0.000%) scale(1.50000) scale(1, -1)')
  })
})

describe('cover placement (focal point that survives the export)', () => {
  it('positions a wide picture by cropX and a tall one by cropY', () => {
    expect(coverPlacement(1.5, 100, 100, 0, 0.5)).toEqual({ left: 0, top: 0, width: 150, height: 100 })
    expect(coverPlacement(1.5, 100, 100, 1, 0.5)).toEqual({ left: -50, top: 0, width: 150, height: 100 })
    expect(coverPlacement(0.5, 100, 100, 0.5, 1)).toEqual({ left: 0, top: -100, width: 100, height: 200 })
    expect(coverPlacement(undefined, 100, 100, 0.5, 0.5)).toBeNull()
  })
  it('recognises animated image sources', () => {
    expect(isAnimatedImageUrl('/a/b.GIF?x=1')).toBe(true)
    expect(isAnimatedImageUrl('data:image/webp;base64,AAA')).toBe(true)
    expect(isAnimatedImageUrl('/a/b.png')).toBe(false)
  })
})

describe('footage freeze frame', () => {
  it('normalizes and converts to frames', () => {
    expect(normalizeVideoFreeze({ at: 1, hold: 0 })).toBeUndefined()
    expect(normalizeVideoFreeze({ at: -3, hold: 99 })).toEqual({ at: 0, hold: 30 })
    expect(videoFreezeFrames({ fps: 30, videoFreeze: { at: 1, hold: 2 } })).toEqual({ start: 30, hold: 60 })
    expect(videoFreezeFrames({ fps: 30 })).toBeNull()
    expect(hasVideoRetiming({ videoFreeze: { at: 1, hold: 1 } })).toBe(true)
  })
  it('survives a save and load (trim, speed and freeze were dropped by normalizePreviewSettings before)', () => {
    const s = normalizePreviewSettings({ videoTrimStart: 2, videoRate: 1.5, videoFreeze: { at: 1, hold: 2 } })
    expect([s.videoTrimStart, s.videoRate, s.videoFreeze]).toEqual([2, 1.5, { at: 1, hold: 2 }])
    const plain = normalizePreviewSettings({})
    expect(plain.videoTrimStart).toBeUndefined()
    expect(plain.videoRate).toBeUndefined()
    expect(plain.videoFreeze).toBeUndefined()
  })
})

describe('mixed text direction', () => {
  it('detects strong letters of both directions only', () => {
    expect(hasMixedDirection('Open مفتوح')).toBe(true)
    expect(hasMixedDirection('مفتوح 24/7')).toBe(false)
    expect(hasMixedDirection('Open 24/7')).toBe(false)
  })
})
