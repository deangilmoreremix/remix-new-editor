import { describe, expect, it } from 'vitest'
import { isMotionBlurActive, motionBlurProps, normalizeMotionBlur } from '../motionBlur'
import { normalizeShapes } from '../shapes'
import { normalizeLayerEffects } from '../effects'

describe('motion blur settings', () => {
  it('drops anything that is not a positive intensity (back-compat: old projects have none)', () => {
    expect(normalizeMotionBlur(undefined)).toBeUndefined()
    expect(normalizeMotionBlur(null)).toBeUndefined()
    expect(normalizeMotionBlur([])).toBeUndefined()
    expect(normalizeMotionBlur({ intensity: 0 })).toBeUndefined()
    expect(normalizeMotionBlur({ intensity: 'x' })).toBeUndefined()
  })
  it('clamps intensity and defaults the mode to blur', () => {
    expect(normalizeMotionBlur({ intensity: 5 })).toEqual({ intensity: 1, mode: 'blur' })
    expect(normalizeMotionBlur({ intensity: 0.5, mode: 'trail' })).toEqual({ intensity: 0.5, mode: 'trail' })
    expect(normalizeMotionBlur({ intensity: 0.5, mode: 'weird' })?.mode).toBe('blur')
  })
  it('maps intensity to library props', () => {
    const p = motionBlurProps({ intensity: 0.5, mode: 'blur' })
    expect(p.shutterAngle).toBe(180)
    expect(p.samples).toBe(8)
    expect(motionBlurProps({ intensity: 1, mode: 'trail' }).mode).toBe('trail')
    expect(isMotionBlurActive(undefined)).toBe(false)
    expect(isMotionBlurActive({ intensity: 0.2 })).toBe(true)
  })
  it('is carried by shapes and layer effects only when set', () => {
    const base = { id: 's', kind: 'rect' }
    expect(normalizeShapes([base])?.[0]?.motionBlur).toBeUndefined()
    expect(normalizeShapes([{ ...base, motionBlur: { intensity: 0.4 } }])?.[0]?.motionBlur).toEqual({ intensity: 0.4, mode: 'blur' })
    expect(normalizeLayerEffects({ motionBlur: { intensity: 0.4, mode: 'trail' } })?.motionBlur).toEqual({ intensity: 0.4, mode: 'trail' })
    expect(normalizeLayerEffects(undefined)).toBeUndefined()
  })
})
