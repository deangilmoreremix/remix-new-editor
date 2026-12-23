import { describe, expect, it } from 'vitest'
import { ALL_PREVIEW_ASPECT_RATIOS, PREVIEW_ASPECT_RATIOS } from '../types'
import { closestAspectRatio, createDefaultPreviewSettings, getCompositionDimensions, normalizePreviewSettings } from '../presets'
import { designSupportsAspect } from '../../templates/aspectSupport'
import { exportScaleForResolution } from '../../webExport'

describe('4:3 and 21:9 (additive aspect ratios)', () => {
  it('keeps the four standard shapes as the default list and adds the two wide shapes to the full list', () => {
    expect([...PREVIEW_ASPECT_RATIOS]).toEqual(['16:9', '9:16', '1:1', '4:5'])
    expect([...ALL_PREVIEW_ASPECT_RATIOS]).toEqual(expect.arrayContaining(['16:9', '9:16', '1:1', '4:5', '4:3', '21:9']))
  })

  it('has real composition sizes: 1440x1080 and 2520x1080', () => {
    expect(getCompositionDimensions('4:3')).toEqual({ width: 1440, height: 1080 })
    expect(getCompositionDimensions('21:9')).toEqual({ width: 2520, height: 1080 })
    const s = createDefaultPreviewSettings({ aspectRatio: '21:9' })
    expect([s.width, s.height]).toEqual([2520, 1080])
    expect(s.layers.length).toBeGreaterThan(0)
  })

  it('leaves the existing shapes alone', () => {
    expect(getCompositionDimensions('16:9')).toEqual({ width: 1920, height: 1080 })
    expect(getCompositionDimensions('4:5')).toEqual({ width: 1080, height: 1350 })
    expect(createDefaultPreviewSettings({ aspectRatio: '9:16' }).height).toBe(1920)
  })

  it('maps clips to the nearest shape, now including the wide ones', () => {
    expect(closestAspectRatio(1920, 1080)).toBe('16:9')
    expect(closestAspectRatio(1080, 1920)).toBe('9:16')
    expect(closestAspectRatio(1024, 768)).toBe('4:3')
    expect(closestAspectRatio(2560, 1080)).toBe('21:9')
  })

  it('reloads a saved project in a standard shape unchanged and accepts a saved wide one', () => {
    const saved = createDefaultPreviewSettings({ aspectRatio: '1:1' })
    expect(normalizePreviewSettings(JSON.parse(JSON.stringify(saved))).aspectRatio).toBe('1:1')
    const wide = createDefaultPreviewSettings({ aspectRatio: '4:3' })
    const back = normalizePreviewSettings(JSON.parse(JSON.stringify(wide)))
    expect(back.aspectRatio).toBe('4:3')
    expect([back.width, back.height]).toEqual([1440, 1080])
  })

  it('infers design support for the wide shapes from the neighbours, and takes an explicit list at its word', () => {
    expect(designSupportsAspect(undefined, '21:9')).toBe(true)
    expect(designSupportsAspect(['16:9', '9:16', '1:1', '4:5'], '4:3')).toBe(true)
    expect(designSupportsAspect(['16:9', '9:16', '1:1', '4:5'], '21:9')).toBe(true)
    expect(designSupportsAspect(['16:9'], '21:9')).toBe(true)
    expect(designSupportsAspect(['16:9'], '4:3')).toBe(false)
    expect(designSupportsAspect(['9:16'], '21:9')).toBe(false)
    expect(designSupportsAspect(['16:9', '4:3'], '4:3')).toBe(true)
    expect(designSupportsAspect(['16:9'], '9:16')).toBe(false)
  })

  it('exports at 720p / 1080p by the shorter side without enlarging', () => {
    const s43 = getCompositionDimensions('4:3'), s219 = getCompositionDimensions('21:9')
    expect(Math.round(s43.width * exportScaleForResolution(s43, '720p'))).toBe(960)
    expect(Math.round(s219.width * exportScaleForResolution(s219, '720p'))).toBe(1680)
    expect(exportScaleForResolution(s219, '1080p')).toBe(1)
  })
})
