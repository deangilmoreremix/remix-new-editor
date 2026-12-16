// @vitest-environment node
/**
 * A demo-discovery result cached before the entity fix (entries live up to DEMO_CACHE_TTL_MS) can still hold a
 * title like "Beans &amp; Shops". Reading the cache goes through sanitizeDemoDiscoveryPayload, which must decode
 * it so the wizard never shows the raw entity.
 */

import { describe, it, expect } from 'vitest'
import { sanitizeDemoDiscoveryPayload } from '../demoDiscovery'

const base = { url: 'https://example.com/', logo: null, assets: [] }

describe('sanitizeDemoDiscoveryPayload entities', () => {
  it('decodes the title and description of a cached entry', () => {
    const payload = sanitizeDemoDiscoveryPayload({
      ...base,
      title: 'Craft Coffee Beans Online &amp; In Shops',
      description: 'Fresh beans &amp; cold brew',
    })
    expect(payload?.title).toBe('Craft Coffee Beans Online & In Shops')
    expect(payload?.description).toBe('Fresh beans & cold brew')
  })

  it('keeps a missing or blank title as null', () => {
    const payload = sanitizeDemoDiscoveryPayload({ ...base, title: '   ', description: null })
    expect(payload?.title).toBeNull()
    expect(payload?.description).toBeNull()
  })
})
