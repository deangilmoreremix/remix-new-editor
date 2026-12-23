import { describe, expect, it } from 'vitest'
import { hasVideoRetiming, normalizeVideoSegments, planVideoSegments, sourceSecondsAtFrame, videoSegmentsTotalFrames } from '../videoTiming'
import { defaultVideoLayer, isSafeVideoSrc, normalizeVideoLayers, videoLayerBoxPx } from '../videoLayers'
import { findOverlayItem, listOverlayItems, moveOverlayItem, patchOverlayItem, removeOverlayItem } from '../overlayItems'
import { normalizePreviewSettings } from '../presets'
import { createDefaultPreviewSettings } from '../presets'

describe('video segments (cuts and order)', () => {
  const segs = [{ start: 6, end: 8 }, { start: 1, end: 3 }, { start: 9, end: 11, rate: 2 }]
  it('plans back-to-back output frames, honouring speed', () => {
    const plan = planVideoSegments({ videoSegments: segs, fps: 30 })
    expect(plan.map((p) => [p.from, p.length, p.trimBefore, p.rate])).toEqual([[0, 60, 180, 1], [60, 60, 30, 1], [120, 30, 270, 2]])
    expect(videoSegmentsTotalFrames({ videoSegments: segs, fps: 30 })).toBe(150)
  })
  it('maps an output frame back to the source second', () => {
    const s = { videoSegments: segs, fps: 30, videoTrimStart: undefined, videoRate: undefined, videoFreeze: undefined }
    expect(sourceSecondsAtFrame(s, 30)).toBeCloseTo(7, 5)
    expect(sourceSecondsAtFrame(s, 90)).toBeCloseTo(2, 5)
    expect(sourceSecondsAtFrame(s, 135)).toBeCloseTo(9 + 15 * 2 / 30, 5)
  })
  it('drops invalid pieces and is absent when empty', () => {
    expect(normalizeVideoSegments([{ start: 3, end: 3 }, { start: 'a' }, null])).toBeUndefined()
    expect(normalizeVideoSegments(undefined)).toBeUndefined()
    expect(normalizeVideoSegments([{ start: 1, end: 2, rate: 9 }])).toEqual([{ start: 1, end: 2, rate: 4 }])
  })
  it('counts as retiming (lip sync would not line up)', () => {
    expect(hasVideoRetiming({ videoTrimStart: undefined, videoRate: undefined, videoSegments: segs })).toBe(true)
  })
  it('survives load and stays absent for old projects', () => {
    const base = createDefaultPreviewSettings({ aspectRatio: '16:9' })
    expect(normalizePreviewSettings({ ...base, videoSegments: segs })?.videoSegments).toEqual(segs)
    expect(normalizePreviewSettings(base)?.videoSegments).toBeUndefined()
    expect(normalizePreviewSettings(base)?.videoLayers).toBeUndefined()
  })
})

describe('video layers (picture-in-picture)', () => {
  it('accepts only loadable addresses', () => {
    expect(isSafeVideoSrc('https://a.test/x.mp4')).toBe(true)
    expect(isSafeVideoSrc('/fixtures/x.mp4')).toBe(true)
    expect(isSafeVideoSrc('javascript:alert(1)')).toBe(false)
    expect(isSafeVideoSrc('data:video/mp4;base64,AAAA')).toBe(false)
    expect(isSafeVideoSrc('//evil.test/x.mp4')).toBe(false)
  })
  it('normalizes saved layers with defaults and clamps', () => {
    const l = normalizeVideoLayers([{ id: 'a', src: '/v.mp4', width: 9, muted: false, trimStart: -3 }, { id: 'b', src: 'javascript:x' }, { id: 'a', src: '/dup.mp4' }])!
    expect(l).toHaveLength(1)
    expect(l[0]).toMatchObject({ id: 'a', width: 2, muted: false, trimStart: 0, rate: 1, visible: true })
    expect(normalizeVideoLayers([])).toBeUndefined()
  })
  it('is an overlay item: listed, moved, resized, locked, reordered, removed', () => {
    const layer = defaultVideoLayer('videolayer-1', 'PiP', '/v.mp4')
    const s = { videoLayers: [layer], shapes: undefined, lotties: undefined, width: 1920, height: 1080 }
    const item = findOverlayItem(s, 'videolayer-1')!
    expect(item.source).toBe('video')
    expect(item.w).toBe(videoLayerBoxPx(layer, 1920).width)
    expect(listOverlayItems(s)).toHaveLength(1)
    const moved = patchOverlayItem(s, 'videolayer-1', { x: 0.2, y: 0.3, width: 0.5 })!
    expect(moved.videoLayers![0]).toMatchObject({ x: 0.2, y: 0.3, width: 0.5 })
    const locked = patchOverlayItem(s, 'videolayer-1', { locked: true })!
    const lockedS = { ...s, videoLayers: locked.videoLayers }
    expect(patchOverlayItem(lockedS, 'videolayer-1', { x: 0.9 })).toBeNull()
    expect(moveOverlayItem(s, 'videolayer-1', 'front')!.videoLayers![0].front).toBe(true)
    expect(removeOverlayItem(s, 'videolayer-1')).toEqual({ videoLayers: undefined })
  })
})
