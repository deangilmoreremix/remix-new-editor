import { describe, it, expect } from 'vitest'
import { buildBridgeVerifierConfig, bridgeConfigFromEnv, POSTMILL_BRIDGE_APP_ID } from '../postmillBridgeConfig'

const PEM = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAabc=\n-----END PUBLIC KEY-----'

describe('buildBridgeVerifierConfig', () => {
  it('builds an EdDSA verifier for the exact origins given', () => {
    const c = buildBridgeVerifierConfig('smartvid', PEM.replace(/\n/g, '\\n'), 'https://social.smartvid.app, https://other.example')!
    expect(c.apps.smartvid).toEqual({ origins: ['https://social.smartvid.app', 'https://other.example'], key: { alg: 'EdDSA', publicKey: PEM } })
    expect(c.apps.go).toBeUndefined()
  })
  it('fails closed: no key, a non-public key, or no valid origin means no bridge', () => {
    expect(buildBridgeVerifierConfig('smartvid', undefined, 'https://a.example')).toBeNull()
    expect(buildBridgeVerifierConfig('smartvid', '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----', 'https://a.example')).toBeNull()
    expect(buildBridgeVerifierConfig('smartvid', PEM, undefined)).toBeNull()
    expect(buildBridgeVerifierConfig('smartvid', PEM, '*, null, https://a.example/path, ftp://a.example, https://*.example')).toBeNull()
  })
  it('http is accepted for loopback only when explicitly allowed (never in a production build)', () => {
    expect(buildBridgeVerifierConfig('smartvid', PEM, 'http://localhost:4200')).toBeNull()
    expect(buildBridgeVerifierConfig('smartvid', PEM, 'http://localhost:4200', { allowLoopbackHttp: true })?.apps.smartvid?.origins).toEqual(['http://localhost:4200'])
    expect(buildBridgeVerifierConfig('smartvid', PEM, 'http://evil.example', { allowLoopbackHttp: true })).toBeNull()
  })
  it('this build is not configured by default, and is the smartvid app', () => {
    expect(POSTMILL_BRIDGE_APP_ID).toBe('smartvid')
    expect(bridgeConfigFromEnv()).toBeNull()
  })
})
