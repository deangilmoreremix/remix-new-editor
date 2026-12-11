import { describe, it, expect } from 'vitest'
import { hasVideoRetiming, maxOutputSeconds, trimBeforeFrames, videoPlaybackRate } from '../videoTiming'

describe('video trim and speed', () => {
  it('defaults to the whole clip at normal speed', () => {
    expect(trimBeforeFrames({ fps: 30 })).toBe(0)
    expect(videoPlaybackRate({})).toBe(1)
  })
  it('converts the trim to frames and clamps the speed', () => {
    expect(trimBeforeFrames({ fps: 30, videoTrimStart: 2.5 })).toBe(75)
    expect(videoPlaybackRate({ videoRate: 10 })).toBe(4)
    expect(videoPlaybackRate({ videoRate: 0.01 })).toBe(0.25)
    expect(trimBeforeFrames({ fps: 30, videoTrimStart: -3 })).toBe(0)
  })
  it('never lets the output run past the end of the source', () => {
    expect(maxOutputSeconds(15, 5, 1)).toBe(10)
    expect(maxOutputSeconds(15, 5, 2)).toBe(5)
    expect(maxOutputSeconds(15, 5, 0.5)).toBe(20)
    expect(maxOutputSeconds(10, 12, 1)).toBe(0)
  })
})

describe('hasVideoRetiming', () => {
  it('is false for the whole clip at normal speed, however the settings are left blank or zero', () => {
    expect(hasVideoRetiming({})).toBe(false)
    expect(hasVideoRetiming({ videoTrimStart: 0, videoRate: 1 })).toBe(false)
    expect(hasVideoRetiming({ videoTrimStart: -3, videoRate: Number.NaN })).toBe(false)
  })
  it('is true for a trimmed start or any other speed', () => {
    expect(hasVideoRetiming({ videoTrimStart: 0.5 })).toBe(true)
    expect(hasVideoRetiming({ videoRate: 1.5 })).toBe(true)
    expect(hasVideoRetiming({ videoRate: 0.5 })).toBe(true)
  })
})
