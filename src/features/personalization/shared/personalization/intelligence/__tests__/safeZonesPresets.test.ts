import { describe, it, expect } from 'vitest'
import { PLATFORM_ZONES, zonesForAspect } from '../safeZones'

describe('social platform safe-area presets', () => {
  it('offers at least one preset for every export shape and unique ids', () => {
    for (const a of ['16:9', '9:16', '1:1', '4:5']) expect(zonesForAspect(a).length).toBeGreaterThan(0)
    expect(new Set(PLATFORM_ZONES.map((z) => z.id)).size).toBe(PLATFORM_ZONES.length)
  })
  it('covers the major vertical-video platforms (all marked as estimates)', () => {
    const ids = zonesForAspect('9:16').map((z) => z.id)
    for (const id of ['tiktok', 'reels', 'shorts', 'stories', 'facebook-reels', 'snapchat', 'pinterest']) expect(ids).toContain(id)
    expect(PLATFORM_ZONES.every((z) => z.estimate)).toBe(true)
  })
  it('keeps every margin a sane fraction of the frame', () => {
    for (const z of PLATFORM_ZONES) { for (const m of [z.top, z.bottom, z.left, z.right]) { expect(m).toBeGreaterThanOrEqual(0); expect(m).toBeLessThan(0.4) } expect(z.top + z.bottom).toBeLessThan(0.6) }
  })
})
