import { describe, it, expect } from 'vitest'
import { createDefaultPreviewSettings, normalizePreviewSettings } from '../presets'
import { clampVideoRate, hasVideoRetiming, maxOutputSeconds, trimBeforeFrames, videoPlaybackRate } from '../videoTiming'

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
  it.each([0, -2, NaN, Infinity, -Infinity])('plays at normal speed for the unusable rate %s, in every helper', (rate) => {
    expect(clampVideoRate(rate)).toBe(1)
    expect(videoPlaybackRate({ videoRate: rate })).toBe(1)
    expect(maxOutputSeconds(10, 0, rate)).toBe(10)
  })
  it('never returns a non-finite or negative length or frame count', () => {
    expect(maxOutputSeconds(NaN, 2, 1)).toBe(0)
    expect(maxOutputSeconds(10, NaN, 1)).toBe(10)
    expect(maxOutputSeconds(-5, 0, 1)).toBe(0)
    expect(maxOutputSeconds(Infinity, 0, 1)).toBe(0)
    for (const fps of [0, NaN, Infinity, -30]) expect(trimBeforeFrames({ fps, videoTrimStart: 2 })).toBe(60)
    expect(trimBeforeFrames({ fps: 30, videoTrimStart: Infinity })).toBe(0)
    expect(trimBeforeFrames({ fps: 30, videoTrimStart: 1e308 })).toBe(0)
  })
  it('keeps the trim and speed through save and reload', () => {
    const saved = JSON.parse(JSON.stringify({ ...createDefaultPreviewSettings(), videoTrimStart: 2.5, videoRate: 2 }))
    const back = normalizePreviewSettings(saved)
    expect(back.videoTrimStart).toBe(2.5)
    expect(back.videoRate).toBe(2)
    const plain = normalizePreviewSettings(JSON.parse(JSON.stringify({ ...createDefaultPreviewSettings(), videoTrimStart: -1, videoRate: 1 })))
    expect(plain.videoTrimStart).toBeUndefined()
    expect(plain.videoRate).toBeUndefined()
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
