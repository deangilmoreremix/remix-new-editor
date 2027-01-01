// PORT-FIX-01: the shared MuAPI-channel rules (carried into Postmill by patch 0060) match the host's capability table and the host
// signs/verifies approvals for them like for every native provider. Pure; no network.
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { PLATFORM_CAPABILITIES, PLATFORM_IDS } from '../src/publish/capabilities'
import { PROVIDER_CLASSIFICATION, classificationOf, enabledNativeProviderIds } from '../src/providerClassification'
import {
  MUAPI_PLATFORM_IDS, MUAPI_PLATFORM_RULES, MUAPI_UNAVAILABLE, MUAPI_NO_KNOWN_LIMIT, checkMuapiPost, describeMuapiChannel, muapiChannelIdentifier, muapiConnectionOf,
  muapiLabelOf, muapiPlatformOf,
} from '../src/publish/muapiPublish'
import { channelProviderIdentifier } from '../src/publish/channelRows'
import { NATIVE_APPROVAL_ACTION, buildNativePublishContent, isApprovablePublishProvider, isMuapiPublishProvider, isNativePublishProvider } from '../src/publish/nativeContent'
import { nativeSigningMessage, verifyNativeApproval } from '../src/publish/nativeApproval'

describe('the rules equal the host capability table', () => {
  it('same platforms, labels, media kinds and limits', () => {
    expect([...MUAPI_PLATFORM_IDS].sort()).toEqual([...PLATFORM_IDS].sort())
    for (const id of PLATFORM_IDS) {
      const h = PLATFORM_CAPABILITIES[id]
      const r = MUAPI_PLATFORM_RULES[id]
      expect({ label: r.label, media: [...r.media], titleMax: r.titleMax, captionMax: r.captionMax }, id).toEqual({ label: h.label, media: h.media, titleMax: h.titleMax, captionMax: h.captionMax })
      expect(muapiChannelIdentifier(id)).toBe(channelProviderIdentifier(id))
    }
    expect(MUAPI_NO_KNOWN_LIMIT).toBeGreaterThan(5000)
  })
  it('every platform is a MuAPI-route, non-native row of the classification table, and none is a native publish provider', () => {
    for (const id of PLATFORM_IDS) {
      expect(classificationOf(id)).toMatchObject({ route: 'muapi' })
      expect(enabledNativeProviderIds()).not.toContain(id)
      expect(isNativePublishProvider(muapiChannelIdentifier(id))).toBe(false)
      expect(isMuapiPublishProvider(muapiChannelIdentifier(id))).toBe(true)
      expect(isApprovablePublishProvider(muapiChannelIdentifier(id))).toBe(true)
    }
    expect(PROVIDER_CLASSIFICATION.some((e) => e.id.startsWith('muapi-'))).toBe(false)
    expect(isApprovablePublishProvider('x')).toBe(false)
    expect(isApprovablePublishProvider('muapi-bluesky')).toBe(false)
  })
})

describe('channel descriptions and statuses', () => {
  it('connection status', () => {
    expect(muapiConnectionOf({ disabled: false })).toBe('connected')
    expect(muapiConnectionOf({ disabled: true })).toBe('needs_reconnect')
    expect(muapiConnectionOf(null)).toBe('not_connected')
  })
  it('describeMuapiChannel: honest unavailable list, no analytics/comments, not connectable, MuAPI route', () => {
    for (const p of MUAPI_PLATFORM_IDS) {
      const v = describeMuapiChannel(`muapi-${p}`, { disabled: false })!
      expect(v).toMatchObject({ publishRoute: 'muapi', connectable: false, comments: false, replies: false, connection: 'connected', platform: p })
      expect(v.muapi.unavailable).toBe(MUAPI_UNAVAILABLE)
      expect(muapiLabelOf(`muapi-${p}`)).toBe(PLATFORM_CAPABILITIES[p].label)
    }
    expect(describeMuapiChannel('youtube')).toBeNull()
    expect(muapiPlatformOf('muapi-')).toBeNull()
  })
})

describe('checkMuapiPost', () => {
  const vid = [{ path: 'https://cdn.example.com/a.mp4' }]
  it('applies each platform rule', () => {
    expect(checkMuapiPost({ platform: 'youtube', text: 'x', media: vid, settings: { title: 'ok' } })).toEqual([])
    expect(checkMuapiPost({ platform: 'youtube', text: 'x', media: [{ path: 'https://cdn.example.com/a.png' }] })[0]).toMatch(/video only/)
    expect(checkMuapiPost({ platform: 'tiktok', text: 'x', media: vid, settings: { title: 't'.repeat(151) } })[0]).toMatch(/title/)
    expect(checkMuapiPost({ platform: 'x', text: 'a'.repeat(281), media: vid })[0]).toMatch(/280/)
    expect(checkMuapiPost({ platform: 'x', text: 'a'.repeat(280), media: vid })).toEqual([])
    expect(checkMuapiPost({ platform: 'instagram', text: 'x', media: [] })[0]).toMatch(/required/)
    expect(checkMuapiPost({ platform: 'instagram', text: 'x', media: [...vid, ...vid] })[0]).toMatch(/one media/)
    expect(checkMuapiPost({ platform: 'instagram', text: 'x', media: [{ path: 'http://cdn.example.com/a.mp4' }] })[0]).toMatch(/https/)
  })
})

describe('approvals for muapi-* channels (same host signer and gate as every native provider)', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const raw = { provider: 'muapi-youtube', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hi</p>', media: [{ path: 'https://cdn.example.com/a.mp4', alt: '' }], settings: '{"__type":"muapi-youtube","title":"T"}' }
  const built = buildNativePublishContent(raw, 'user_alice', {})
  it('the server-side builder accepts one video for YouTube and refuses schedule markers', () => {
    expect(built.ok).toBe(true)
    expect(buildNativePublishContent({ ...raw, settings: '{"__type":"muapi-youtube","postAt":"2026-01-01"}' }, 'user_alice', {})).toMatchObject({ ok: false, code: 'scheduled_publish_refused' })
    expect(buildNativePublishContent({ ...raw, media: [raw.media[0], raw.media[0]] }, 'user_alice', {}).ok).toBe(false)
    expect(buildNativePublishContent({ ...raw, provider: 'youtube' }, 'user_alice', {}).ok).toBe(false)
  })
  it('a signed approval verifies once for the exact content and not for another account or content', () => {
    if (!built.ok) throw new Error('fixture')
    const t = Date.now()
    const doc: Record<string, unknown> = { postId: 'post_1', provider: 'muapi-youtube', integrationId: 'int_1', organizationId: 'org_1', platforms: ['muapi-youtube'], contentHash: built.contentHash, approvedBy: 'user_alice', approvedAt: new Date(t).toISOString(), expiresAt: new Date(t + 600_000).toISOString(), action: NATIVE_APPROVAL_ACTION }
    doc.signature = sign(null, nativeSigningMessage(doc), createPrivateKey(privateKey.export({ type: 'pkcs8', format: 'pem' }))).toString('base64url')
    const key = createPublicKey(publicKey.export({ type: 'spki', format: 'pem' }))
    const expected = { signedInUser: 'user_alice', organizationId: 'org_1', provider: 'muapi-youtube', postId: 'post_1', integrationId: 'int_1', contentHash: built.contentHash, nowMs: t, publicKey: key }
    const ok = verifyNativeApproval(doc, expected)
    expect(ok.ok, JSON.stringify(ok)).toBe(true)
    expect(verifyNativeApproval({ ...doc, integrationId: 'int_2' }, expected).ok).toBe(false)
    expect(verifyNativeApproval(doc, { ...expected, provider: 'muapi-x' }).ok).toBe(false)
    expect(verifyNativeApproval({ ...doc, contentHash: 'f'.repeat(64) }, expected).ok).toBe(false)
  })
})
