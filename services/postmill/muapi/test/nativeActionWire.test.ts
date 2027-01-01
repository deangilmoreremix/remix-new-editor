// PORT-FIX-02 phase 2a (patch 0071): the wire that carries a reply or a like over the UNCHANGED publish.request / publish.approval shapes.
import { describe, expect, it } from 'vitest'
import { validatePayload } from '../../bridge/src/protocol'
import { buildNativeActionContent } from '../src/publish/nativeActionContent'
import {
  isNativeActionWire, packNativeActionApproval, packNativeActionRequest, unpackNativeActionApproval, unpackNativeActionRequest,
} from '../src/publish/nativeActionWire'

const base = { provider: 'mastodon', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: '109876543210', settings: '{}' }
const reply = () => {
  const r = buildNativeActionContent('reply', { ...base, text: 'Thanks for the note!' }, 'user_alice', { accountName: 'Alice' })
  if (!r.ok) throw new Error(r.message)
  return r
}
const like = () => {
  const r = buildNativeActionContent('like', { ...base, like: true }, 'user_alice')
  if (!r.ok) throw new Error(r.message)
  return r
}
const SIGNED = {
  postId: 'post_1', provider: 'mastodon', integrationId: 'int_1', organizationId: 'org_1', contentHash: 'a'.repeat(64), approvedBy: 'user_alice',
  approvedAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T00:05:00.000Z', action: 'reply_native', signature: 'sig', targetId: '109876543210',
}

describe('native action wire (request)', () => {
  it.each([['reply', reply], ['like', like]] as const)('%s: the packed request passes the unchanged bridge validator and unpacks to the same content hash', (kind, mk) => {
    const built = mk()
    const packed = packNativeActionRequest(built.content)!
    expect(packed).toBeTruthy()
    expect(validatePayload('publish.request', { content: packed, contentHash: built.contentHash })).toBeNull()
    expect(isNativeActionWire(packed)).toBe(true)
    const un = unpackNativeActionRequest(packed)!
    expect(un.kind).toBe(kind)
    const again = buildNativeActionContent(kind, un.raw, 'user_alice')
    if (!again.ok) throw new Error(again.message)
    expect(again.contentHash).toBe(built.contentHash)
  })

  it('a post is never mistaken for an action, and an altered packed request is not an action', () => {
    expect(isNativeActionWire({ v: 1, tenantId: 't', organizationId: 'o', provider: 'bluesky', integrationId: 'i', postId: 'p', content: 'x', media: [], settings: '{"__type":"bluesky"}' })).toBe(false)
    const packed = packNativeActionRequest(reply().content)!
    expect(unpackNativeActionRequest({ ...packed, settings: '{"_nativeAction":{"kind":"delete","targetId":"1","settings":"{}"}}' })).toBeNull()
    expect(unpackNativeActionRequest({ ...packed, settings: JSON.stringify({ _nativeAction: { kind: 'reply', targetId: '1', settings: '{}' }, extra: 1 }) })).toBeNull()
    expect(unpackNativeActionRequest({ ...packed, content: 5 })).toBeNull()
    expect(unpackNativeActionRequest(null)).toBeNull()
    expect(unpackNativeActionRequest('x')).toBeNull()
  })

  it('kinds other than reply and like are not packed', () => {
    expect(packNativeActionRequest({ kind: 'delete', tenantId: 't', organizationId: 'o', provider: 'bluesky', integrationId: 'i', postId: 'p', targetId: 't', settings: '{}' })).toBeNull()
    expect(packNativeActionRequest({ kind: 'thread' })).toBeNull()
    expect(packNativeActionRequest({ kind: 'reply', tenantId: 't' })).toBeNull()
  })
})

describe('native action wire (approval)', () => {
  it('the packed approval passes the unchanged bridge validator and round-trips exactly', () => {
    const packed = packNativeActionApproval(SIGNED)!
    expect(validatePayload('publish.approval', { outcome: 'approved', approval: packed })).toBeNull()
    expect(unpackNativeActionApproval(packed)).toEqual(SIGNED)
  })

  it('refuses an incomplete or extended approval, and an unpacked document with a smuggled field', () => {
    expect(packNativeActionApproval({ ...SIGNED, targetId: undefined })).toBeNull()
    expect(packNativeActionApproval({ ...SIGNED, extra: 'x' })).toBeNull()
    expect(packNativeActionApproval({ ...SIGNED, signature: '' })).toBeNull()
    const packed = packNativeActionApproval(SIGNED)!
    expect(unpackNativeActionApproval({ ...packed, platforms: ['bluesky'] })).toBeNull()
    expect(unpackNativeActionApproval({ ...packed, extra: 'x' })).toBeNull()
    expect(unpackNativeActionApproval({ ...packed, platforms: ['native-action:{"targetId":5}'] })).toBeNull()
    expect(unpackNativeActionApproval({ ...packed, platforms: ['native-action:{broken'] })).toBeNull()
    expect(unpackNativeActionApproval(null)).toBeNull()
  })
})
