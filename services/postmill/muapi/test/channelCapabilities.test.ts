// Patch 0022: one description of every destination. MuAPI rows come from the existing registry, native rows from the classification table.
import { describe, expect, it } from 'vitest'
import { PLATFORM_CAPABILITIES, PLATFORM_IDS } from '../src/publish/capabilities'
import { describeChannelCapability, listChannelCapabilities, publishableChannels } from '../src/publish/channelCapabilities'
import { PROVIDER_CLASSIFICATION, enabledNativeProviderIds } from '../src/providerClassification'

describe('channel capabilities', () => {
  it('covers every classified provider exactly once and nothing else', () => {
    const ids = listChannelCapabilities().map((c) => c.id).sort()
    expect(ids).toEqual(PROVIDER_CLASSIFICATION.map((e) => e.id).sort())
    expect(ids).toHaveLength(45)
  })

  it('the MuAPI rows are exactly the capability registry platforms, with its media and limits, publishing through muapi', () => {
    const muapi = listChannelCapabilities().filter((c) => c.publishRoute === 'muapi')
    expect(muapi.map((c) => c.id).sort()).toEqual([...PLATFORM_IDS].sort())
    for (const c of muapi) {
      const reg = PLATFORM_CAPABILITIES[c.id as keyof typeof PLATFORM_CAPABILITIES]
      expect(c.label).toBe(reg.label)
      expect(c.supportsVideo).toBe(reg.media.includes('video'))
      expect(c.supportsImage).toBe(reg.media.includes('image'))
      expect(c.supportsText).toBe(false) // the registry requires media for every MuAPI platform
      expect(c.connectFromApp).toBe(reg.connectFromApp)
      expect(c.textLimit).toBe(reg.captionMax ?? reg.titleMax ?? null)
    }
  })

  it('the native publishable rows are exactly the table\'s enabled set, connectable, with text support and the approved route', () => {
    const native = publishableChannels().filter((c) => c.publishRoute === 'native-approved')
    expect(native.map((c) => c.id).sort()).toEqual([...enabledNativeProviderIds()].sort())
    for (const c of native) {
      expect(c).toMatchObject({ connectFromApp: true, supportsText: true, verdict: 'enabled', connection: 'not_connected' })
      expect(c.mediaTypes[0]).toBe('text')
    }
  })

  it('a blocked, pending or unsupported provider is described but never publishable or connectable', () => {
    for (const e of PROVIDER_CLASSIFICATION.filter((x) => x.route === 'native' && x.verdict !== 'enabled')) {
      expect(describeChannelCapability(e.id)).toMatchObject({ publishRoute: 'none', connectFromApp: false })
    }
    expect(publishableChannels().length).toBe(8 + enabledNativeProviderIds().length)
  })

  it('reports connection status from the channel row and null for an unknown id', () => {
    expect(describeChannelCapability('bluesky', { refreshNeeded: true })!.connection).toBe('needs_reconnect')
    expect(describeChannelCapability('bluesky', { disabled: true })!.connection).toBe('disabled')
    expect(describeChannelCapability('bluesky', {})!.connection).toBe('connected')
    expect(describeChannelCapability('nope')).toBeNull()
    expect(describeChannelCapability(undefined)).toBeNull()
  })
})
