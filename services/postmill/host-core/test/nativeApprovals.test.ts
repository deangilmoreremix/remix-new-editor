import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildNativePublishContent, NATIVE_APPROVAL_MAX_TTL_MS } from '../../muapi/src/publish/nativeContent'
import { loadNativeApprovalKeys, nativeApprovalId, verifyNativeApproval, NativeApprovalConfigError, type NativeApprovalExpectation } from '../../muapi/src/publish/nativeApproval'
import { loadApprovalPublicKey } from '../src/signing'
import { nativePublishButtonLabel, nativePublishFacts } from '../src/dialogModel'
import { makeHost } from './helpers'

const USER = 'user_alice'
const raw = (over: Record<string, unknown> = {}) => ({
  provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hello</p>', media: [], settings: '{"__type":"bluesky"}', ...over,
})
const issue = async (h: ReturnType<typeof makeHost>, over: Record<string, unknown> = {}, user = USER, body: Record<string, unknown> = {}) =>
  h.service.handle(user, { action: 'approve_native_publish', content: raw(over), display: { accountName: 'Alice', accountHandle: 'alice.bsky.social' }, ...body })

function expectation(h: ReturnType<typeof makeHost>, over: Partial<NativeApprovalExpectation> = {}): NativeApprovalExpectation {
  const built = buildNativePublishContent(raw(), USER)
  if (!built.ok) throw new Error('x')
  return {
    signedInUser: USER, organizationId: 'org_1', provider: 'bluesky', postId: 'post_1', integrationId: 'int_1', contentHash: built.contentHash,
    nowMs: h.clock.now(), publicKey: loadApprovalPublicKey(h.env), ...over,
  }
}

describe('host approve_native_publish', () => {
  it('signs an approval for exactly this post, for the signed-in person only, single provider', async () => {
    const h = makeHost()
    const r = await issue(h)
    expect(r.status).toBe(200)
    const a = (r.body as any).approval
    expect(a).toMatchObject({ postId: 'post_1', provider: 'bluesky', platforms: ['bluesky'], approvedBy: USER, action: 'publish_now_native', organizationId: 'org_1', integrationId: 'int_1' })
    expect(Date.parse(a.expiresAt) - Date.parse(a.approvedAt)).toBeLessThanOrEqual(NATIVE_APPROVAL_MAX_TTL_MS)
    expect((r.body as any).summary).toMatchObject({ providerLabel: 'Bluesky', accountHandle: 'alice.bsky.social', text: 'Hello' })
    expect(h.rows.rows.size).toBe(1)
  })

  it('the carried verifier accepts what the HOST signer signed', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    const v = verifyNativeApproval(a, expectation(h))
    expect(v.ok).toBe(true)
    if (v.ok) expect(v.approvalId).toBe(nativeApprovalId(a))
  })

  it('refuses a client hash that is not the server hash, schedule fields, other providers, automated approvers', async () => {
    const h = makeHost()
    expect((await issue(h, {}, USER, { contentHash: 'a'.repeat(64) })).status).toBe(409)
    expect((await issue(h, { scheduledAt: '2030-01-01' })).status).toBe(422)
    expect((await issue(h, { provider: 'mastodon' })).status).toBe(422)
    expect((await issue(h, {}, 'agent:planner')).status).toBeGreaterThanOrEqual(400)
    expect(h.rows.rows.size).toBe(0)
  })

  it('never takes the approver or tenant from the request body', async () => {
    const h = makeHost()
    const r = await h.service.handle(USER, { action: 'approve_native_publish', content: { ...raw(), tenantId: 'user_mallory', approvedBy: 'user_mallory' } })
    expect((r.body as any).approval.approvedBy).toBe(USER)
  })

  it('a native approval is not a MuAPI approval and the reverse', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    expect(a.action).toBe('publish_now_native')
    const redeem = await h.service.handle(USER, { action: 'redeem', kind: 'publish', approval: a })
    expect(JSON.stringify(redeem.body)).not.toContain('"ok":true')
    const muapi = ((await h.service.handle(USER, { action: 'approve_publish', content: { postId: 'post_1', asset: { type: 'video', url: 'https://cdn.example.com/v.mp4' }, copy: { master: 'x', platforms: { youtube: { title: 't' } }, title: 't' }, destinations: [{ id: 'd1', platform: 'youtube', accountId: '1', enabled: true }] } })).body as any).approval
    expect(muapi?.action).toBe('publish_now')
    expect(verifyNativeApproval(muapi, expectation(h)).ok).toBe(false)
  })
})

describe('server-side verification refusals (first failing rule wins, each with a stable code)', () => {
  const code = (v: ReturnType<typeof verifyNativeApproval>) => (v.ok ? 'ok' : v.code)
  it('no approval', () => {
    const h = makeHost()
    expect(code(verifyNativeApproval(undefined, expectation(h)))).toBe('approval_missing')
    expect(code(verifyNativeApproval(null, expectation(h)))).toBe('approval_missing')
    expect(code(verifyNativeApproval('x', expectation(h)))).toBe('approval_malformed')
    expect(code(verifyNativeApproval({}, expectation(h)))).toBe('approval_malformed')
  })
  it('expired and not-yet-valid', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    expect(code(verifyNativeApproval(a, expectation(h, { nowMs: Date.parse(a.expiresAt) + 1 })))).toBe('approval_expired')
    expect(code(verifyNativeApproval(a, expectation(h, { nowMs: Date.parse(a.approvedAt) - 3_600_000 })))).toBe('approval_invalid_window')
  })
  it('over-long window even when signed correctly is refused by the verifier', async () => {
    const h = makeHost()
    const a = { ...((await issue(h)).body as any).approval, expiresAt: new Date(h.clock.now() + 3 * 3_600_000).toISOString() }
    expect(code(verifyNativeApproval(a, expectation(h)))).toBe('approval_invalid_window')
  })
  it('wrong content hash (edited post), org, user, provider, post, account', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    const edited = buildNativePublishContent(raw({ content: '<p>Edited</p>' }), USER)
    if (!edited.ok) throw new Error('x')
    expect(code(verifyNativeApproval(a, expectation(h, { contentHash: edited.contentHash })))).toBe('approval_content_mismatch')
    expect(code(verifyNativeApproval(a, expectation(h, { organizationId: 'org_2' })))).toBe('approval_wrong_organization')
    expect(code(verifyNativeApproval(a, expectation(h, { signedInUser: 'user_bob' })))).toBe('approval_wrong_user')
    expect(code(verifyNativeApproval(a, expectation(h, { provider: 'mastodon' })))).toBe('approval_wrong_provider')
    expect(code(verifyNativeApproval(a, expectation(h, { postId: 'post_2' })))).toBe('approval_wrong_post')
    expect(code(verifyNativeApproval(a, expectation(h, { integrationId: 'int_2' })))).toBe('approval_wrong_account')
  })
  it('tampering with any signed field breaks the signature', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    for (const [k, v] of [['approvedAt', new Date(Date.parse(a.approvedAt) + 1000).toISOString()], ['expiresAt', new Date(Date.parse(a.expiresAt) + 1000).toISOString()]] as const) {
      expect(code(verifyNativeApproval({ ...a, [k]: v }, expectation(h, { nowMs: Date.parse(a.approvedAt) + 2000 })))).toBe('approval_signature_invalid')
    }
    expect(code(verifyNativeApproval({ ...a, signature: 'A'.repeat(86) }, expectation(h)))).toBe('approval_signature_invalid')
    expect(code(verifyNativeApproval({ ...a, signature: 'short' }, expectation(h)))).toBe('approval_signature_invalid')
  })
  it('signed by another key, or no key configured', async () => {
    const h = makeHost()
    const other = makeHost()
    const a = ((await issue(other)).body as any).approval
    expect(code(verifyNativeApproval(a, expectation(h)))).toBe('approval_signature_invalid')
    expect(code(verifyNativeApproval(a, expectation(h, { publicKey: undefined })))).toBe('approval_key_missing')
  })
  it('automated approver / wrong action', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    expect(code(verifyNativeApproval({ ...a, action: 'publish_now' }, expectation(h)))).toBe('approval_wrong_action')
    expect(code(verifyNativeApproval({ ...a, approvedBy: 'cron:1' }, expectation(h, { signedInUser: 'cron:1' })))).toBe('approval_not_human')
    expect(code(verifyNativeApproval({ ...a, platforms: ['bluesky', 'x'] }, expectation(h)))).toBe('approval_malformed')
  })
  it('the same approval always has the same single-use id; a different approval has another', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    h.clock.advance?.(1000)
    const b = ((await issue(h)).body as any).approval
    expect(nativeApprovalId(a)).toBe(nativeApprovalId({ ...a }))
    expect(nativeApprovalId(a)).not.toBe(nativeApprovalId(b))
  })
})

describe('SMARTVIDEO_APPROVAL_PUBLIC_KEYS', () => {
  const pub = () => generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }) as string
  it('loads per-app Ed25519 keys; unset means none (fail closed)', () => {
    expect(loadNativeApprovalKeys({}).size).toBe(0)
    const keys = loadNativeApprovalKeys({ SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: pub(), go: pub().replace(/\n/g, '\\n') }) })
    expect([...keys.keys()].sort()).toEqual(['go', 'smartvid'])
  })
  it('rejects malformed JSON, non-objects, non-PEM and non-Ed25519 keys', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }) as string
    for (const v of ['{', '[]', '"x"', JSON.stringify({ a: 'nope' }), JSON.stringify({ a: 1 }), JSON.stringify({ a: rsa })]) {
      expect(() => loadNativeApprovalKeys({ SMARTVIDEO_APPROVAL_PUBLIC_KEYS: v }), v).toThrow(NativeApprovalConfigError)
    }
  })
})

describe('native dialog wording', () => {
  it('names the channel in the button and lists exactly what is approved', async () => {
    const h = makeHost()
    const s = (await issue(h, { media: [{ path: 'https://cdn.example.com/a.png', alt: 'x' }] })).body as any
    expect(nativePublishButtonLabel(s.summary)).toBe('Publish now to Bluesky')
    const facts = nativePublishFacts(s.summary)
    expect(facts.map((f) => f.label)).toEqual(['Where', 'Text', 'Media', 'Post', 'Fingerprint'])
    expect(facts[0].value).toBe('Bluesky - Alice (alice.bsky.social)')
  })
})
