// PORT-FIX-02 (patch 0070): host-signed single-use approvals for the native ACTIONS reply, like, delete and thread, verified with the carried
// verifier. Signed by the HOST signer (host-core), verified by muapi/src/publish/nativeActionApproval.ts: the two can never silently diverge.
import { createPrivateKey, createPublicKey, sign as edSign, generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildNativePublishContent } from '../../muapi/src/publish/nativeContent'
import { verifyNativeApproval, type NativeApprovalExpectation } from '../../muapi/src/publish/nativeApproval'
import {
  NATIVE_ACTION_APPROVAL_ACTIONS, NATIVE_ACTION_KINDS, MAX_THREAD_ITEMS, buildNativeActionContent, type NativeActionKind,
} from '../../muapi/src/publish/nativeActionContent'
import {
  NATIVE_ACTION_APPROVAL_KEY, nativeActionApprovalId, nativeActionSigningKind, nativeActionSigningMessage, verifyAndConsumeNativeActionApproval, verifyNativeActionApproval,
  type NativeActionExpectation, type NativeActionRefusalCode,
} from '../../muapi/src/publish/nativeActionApproval'
import { loadApprovalPublicKey, signingMessage } from '../src/signing'
import { makeHost } from './helpers'

const USER = 'user_alice'
const DID = 'did:plc:z72i7hdynmk6r22z27h6tvur'
const URI = (k: string) => `at://${DID}/app.bsky.feed.post/${k}`

const BODIES: Record<NativeActionKind, Record<string, unknown>> = {
  reply: { provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: URI('3kcommentaaaa'), text: 'Thanks for reading!', settings: '{}' },
  like: { provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: URI('3kcommentaaaa'), like: true, settings: '{}' },
  delete: { provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: URI('3kpublishedaa'), settings: '{}' },
  thread: {
    provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', settings: '{}',
    items: [
      { id: 'post_1', content: '<p>One</p>', media: [], settings: '{}' },
      { id: 'post_2', content: '<p>Two</p>', media: [{ path: 'https://cdn.example.com/a.png', alt: 'a' }], settings: '{}' },
      { id: 'post_3', content: '<p>Three</p>', media: [], settings: '{}' },
    ],
  },
}
const ACTION_NAME: Record<NativeActionKind, string> = { reply: 'approve_native_reply', like: 'approve_native_like', delete: 'approve_native_delete', thread: 'approve_native_thread' }
const body = (kind: NativeActionKind, over: Record<string, unknown> = {}) => ({ ...BODIES[kind], ...over })
const issue = (h: ReturnType<typeof makeHost>, kind: NativeActionKind, over: Record<string, unknown> = {}, user = USER, extra: Record<string, unknown> = {}) =>
  h.service.handle(user, { action: ACTION_NAME[kind], content: body(kind, over), display: { accountName: 'Alice', accountHandle: 'alice.bsky.social' }, ...extra })

function expectation(h: ReturnType<typeof makeHost>, kind: NativeActionKind, over: Partial<NativeActionExpectation> = {}, rawOver: Record<string, unknown> = {}): NativeActionExpectation {
  const built = buildNativeActionContent(kind, body(kind, rawOver), USER)
  if (!built.ok) throw new Error(built.message)
  return {
    signedInUser: USER, organizationId: 'org_1', provider: 'bluesky', integrationId: 'int_1', postId: 'post_1', targetId: built.content.targetId, contentHash: built.contentHash,
    ...(kind === 'thread' ? { itemCount: 3 } : {}), nowMs: h.clock.now(), publicKey: loadApprovalPublicKey(h.env), ...over,
  }
}
const code = (v: ReturnType<typeof verifyNativeActionApproval>) => (v.ok ? 'ok' : v.code)

describe.each(NATIVE_ACTION_KINDS)('host %s approval', (kind) => {
  it('signs an approval bound to this user, org, provider, account, post, target and content, recorded once', async () => {
    const h = makeHost()
    const r = await issue(h, kind)
    expect(r.status).toBe(200)
    const a = (r.body as any).approval
    expect(a).toMatchObject({ action: NATIVE_ACTION_APPROVAL_ACTIONS[kind], provider: 'bluesky', integrationId: 'int_1', organizationId: 'org_1', postId: 'post_1', approvedBy: USER })
    expect(a.targetId).toBe(kind === 'thread' ? 'post_1' : (BODIES[kind].targetId as string))
    expect(a.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(Date.parse(a.expiresAt) - Date.parse(a.approvedAt)).toBeLessThanOrEqual(15 * 60_000)
    expect((r.body as any).summary).toMatchObject({ kind, providerLabel: 'Bluesky', accountHandle: 'alice.bsky.social', targetId: a.targetId })
    expect(h.rows.rows.size).toBe(1)
  })

  it('is ACCEPTED by the carried verifier, and only once (replay is refused)', async () => {
    const h = makeHost()
    const a = ((await issue(h, kind)).body as any).approval
    const v = verifyNativeActionApproval(kind, a, expectation(h, kind))
    expect(v.ok).toBe(true)
    if (v.ok) expect(v.approvalId).toBe(nativeActionApprovalId(kind, a))
    const used = new Set<string>()
    const store = { setIfAbsent: async (k: string) => (used.has(k) ? false : (used.add(k), true)) }
    expect((await verifyAndConsumeNativeActionApproval(kind, a, expectation(h, kind), store)).ok).toBe(true)
    expect([...used][0]).toBe(NATIVE_ACTION_APPROVAL_KEY(nativeActionApprovalId(kind, a)))
    expect(code(await verifyAndConsumeNativeActionApproval(kind, a, expectation(h, kind), store))).toBe('approval_replayed')
  })

  it('a refused approval consumes nothing, and a store failure is not "unused"', async () => {
    const h = makeHost()
    const a = ((await issue(h, kind)).body as any).approval
    let calls = 0
    const store = { setIfAbsent: async () => (calls++, true) }
    expect(code(await verifyAndConsumeNativeActionApproval(kind, a, expectation(h, kind, { signedInUser: 'user_bob' }), store))).toBe('approval_wrong_user')
    expect(calls).toBe(0)
    await expect(verifyAndConsumeNativeActionApproval(kind, a, expectation(h, kind), { setIfAbsent: async () => { throw new Error('redis down') } })).rejects.toThrow('redis down')
  })

  it('refuses wrong user, org, provider, account, post, target and content hash, each with its own code', async () => {
    const h = makeHost()
    const a = ((await issue(h, kind)).body as any).approval
    const cases: Array<[Partial<NativeActionExpectation>, NativeActionRefusalCode]> = [
      [{ signedInUser: 'user_bob' }, 'approval_wrong_user'],
      [{ organizationId: 'org_2' }, 'approval_wrong_organization'],
      [{ provider: 'mastodon' }, 'approval_wrong_provider'],
      [{ integrationId: 'int_2' }, 'approval_wrong_account'],
      [{ postId: 'post_2' }, 'approval_wrong_post'],
      [{ targetId: kind === 'thread' ? 'post_2' : '99' }, 'approval_wrong_target'],
      [{ contentHash: 'a'.repeat(64) }, 'approval_content_mismatch'],
      [{ publicKey: undefined }, 'approval_key_missing'],
    ]
    for (const [over, expected] of cases) expect(code(verifyNativeActionApproval(kind, a, expectation(h, kind, over)))).toBe(expected)
  })

  it('refuses an edited action: the server hash of different content never matches', async () => {
    const h = makeHost()
    const a = ((await issue(h, kind)).body as any).approval
    const edit: Record<string, unknown> = kind === 'reply' ? { text: 'A different reply' } : kind === 'like' ? { like: false } : kind === 'delete' ? { settings: '{"type":"pages"}' } : { items: [...(BODIES.thread.items as any[])].reverse().map((i, n) => ({ ...i, id: `post_${n + 1}` })) }
    expect(code(verifyNativeActionApproval(kind, a, expectation(h, kind, {}, edit)))).toBe('approval_content_mismatch')
  })

  it('expired, not yet valid and over-long windows', async () => {
    const h = makeHost()
    const a = ((await issue(h, kind)).body as any).approval
    expect(code(verifyNativeActionApproval(kind, a, expectation(h, kind, { nowMs: Date.parse(a.expiresAt) + 1 })))).toBe('approval_expired')
    expect(code(verifyNativeActionApproval(kind, a, expectation(h, kind, { nowMs: Date.parse(a.approvedAt) - 3_600_000 })))).toBe('approval_invalid_window')
    const long = { ...a, expiresAt: new Date(h.clock.now() + 3 * 3_600_000).toISOString() }
    expect(code(verifyNativeActionApproval(kind, long, expectation(h, kind)))).toBe('approval_invalid_window')
  })

  it('tampering with any signed field breaks the signature, and a foreign key or signature is refused', async () => {
    const h = makeHost()
    const a = ((await issue(h, kind)).body as any).approval
    const later = new Date(Date.parse(a.expiresAt) + 1000).toISOString()
    expect(code(verifyNativeActionApproval(kind, { ...a, expiresAt: later }, expectation(h, kind)))).toBe('approval_signature_invalid')
    expect(code(verifyNativeActionApproval(kind, { ...a, signature: 'A'.repeat(86) }, expectation(h, kind)))).toBe('approval_signature_invalid')
    expect(code(verifyNativeActionApproval(kind, { ...a, signature: 'short' }, expectation(h, kind)))).toBe('approval_signature_invalid')
    const other = makeHost()
    expect(code(verifyNativeActionApproval(kind, ((await issue(other, kind)).body as any).approval, expectation(h, kind)))).toBe('approval_signature_invalid')
  })

  it('malformed documents: missing, wrong type, extra field, missing field, automated approver', async () => {
    const h = makeHost()
    const a = ((await issue(h, kind)).body as any).approval
    expect(code(verifyNativeActionApproval(kind, undefined, expectation(h, kind)))).toBe('approval_missing')
    expect(code(verifyNativeActionApproval(kind, null, expectation(h, kind)))).toBe('approval_missing')
    expect(code(verifyNativeActionApproval(kind, 'x', expectation(h, kind)))).toBe('approval_malformed')
    expect(code(verifyNativeActionApproval(kind, [], expectation(h, kind)))).toBe('approval_malformed')
    expect(code(verifyNativeActionApproval(kind, { ...a, extra: 'x' }, expectation(h, kind)))).toBe('approval_malformed')
    const { targetId: _t, ...noTarget } = a
    expect(code(verifyNativeActionApproval(kind, noTarget, expectation(h, kind)))).toBe('approval_malformed')
    expect(code(verifyNativeActionApproval(kind, { ...a, approvedBy: 'agent:planner' }, expectation(h, kind)))).toBe('approval_not_human')
    expect(code(verifyNativeActionApproval('bogus' as never, a, expectation(h, kind)))).toBe('approval_wrong_action')
  })

  it('never takes the approver or tenant from the request body', async () => {
    const h = makeHost()
    const r = await h.service.handle(USER, { action: ACTION_NAME[kind], content: { ...body(kind), tenantId: 'user_mallory', approvedBy: 'user_mallory' } })
    expect((r.body as any).approval.approvedBy).toBe(USER)
  })

  it('refuses a client hash that is not the server hash, an automated approver, schedule fields and a MuAPI or unknown provider', async () => {
    const h = makeHost()
    expect((await issue(h, kind, {}, USER, { contentHash: 'a'.repeat(64) })).status).toBe(409)
    expect((await issue(h, kind, {}, 'agent:planner')).status).toBeGreaterThanOrEqual(400)
    expect((await issue(h, kind, { scheduledAt: '2030-01-01' })).status).toBe(422)
    expect((await issue(h, kind, { settings: '{"recurrence":"daily"}' })).status).toBe(422)
    for (const provider of ['muapi-x', 'youtube', 'peertube', '__proto__']) expect((await issue(h, kind, { provider })).status).toBe(422)
    expect(h.rows.rows.size).toBe(0)
  })

  it('accepts a client hash that equals the server hash', async () => {
    const h = makeHost()
    const built = buildNativeActionContent(kind, body(kind), USER)
    if (!built.ok) throw new Error('x')
    expect((await issue(h, kind, {}, USER, { contentHash: built.contentHash })).status).toBe(200)
  })

  it('an identical approval issued twice at the same instant is refused as already issued', async () => {
    const h = makeHost()
    expect((await issue(h, kind)).status).toBe(200)
    const again = await issue(h, kind)
    expect(again.status).toBe(409)
    expect((again.body as any).error.code).toBe('approval_already_issued')
  })
})

describe('cross-action reuse is refused (domain separation)', () => {
  it('no action approval verifies as another action, even with the same ids and a matching expectation', async () => {
    const h = makeHost()
    for (const from of NATIVE_ACTION_KINDS) {
      const a = ((await issue(h, from)).body as any).approval
      for (const to of NATIVE_ACTION_KINDS) {
        if (to === from) continue
        const v = verifyNativeActionApproval(to, a, expectation(h, to))
        expect(v.ok, `${from} approval used as ${to}`).toBe(false)
      }
    }
  })

  it('even when `action` is rewritten and the document re-labelled, the signature domain refuses it', async () => {
    const h = makeHost()
    const a = ((await issue(h, 'reply')).body as any).approval
    // the same document, claiming to be a like: the action word now matches, the hash and signature do not
    const relabelled = { ...a, action: NATIVE_ACTION_APPROVAL_ACTIONS.like }
    expect(code(verifyNativeActionApproval('like', relabelled, expectation(h, 'like', { targetId: a.targetId, contentHash: a.contentHash })))).toBe('approval_signature_invalid')
  })

  it('a signature made in another action domain over an otherwise perfect document does not verify (and the ids differ per domain)', async () => {
    const h = makeHost()
    const a = ((await issue(h, 'delete')).body as any).approval
    const { signature, ...doc } = a
    // sign the delete document in the REPLY domain with the SAME key
    const key = createPrivateKey(h.env.POSTMILL_APPROVAL_SIGNING_KEY.replace(/\\n/g, '\n'))
    const asReply = edSign(null, nativeActionSigningMessage('reply', doc), key).toString('base64url')
    expect(asReply).not.toBe(signature)
    expect(nativeActionApprovalId('reply', doc)).not.toBe(nativeActionApprovalId('delete', doc))
    expect(code(verifyNativeActionApproval('delete', { ...doc, signature: asReply }, expectation(h, 'delete')))).toBe('approval_signature_invalid')
  })

  it('a publish approval can never satisfy an action, and an action approval can never satisfy a publish or a redeem', async () => {
    const h = makeHost()
    const pub = ((await h.service.handle(USER, { action: 'approve_native_publish', content: { provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hello</p>', media: [], settings: '{}' } })).body as any).approval
    expect(pub.action).toBe('publish_now_native')
    for (const kind of NATIVE_ACTION_KINDS) expect(verifyNativeActionApproval(kind, pub, expectation(h, kind)).ok).toBe(false)
    for (const kind of NATIVE_ACTION_KINDS) expect(code(verifyNativeActionApproval(kind, pub, expectation(h, kind)))).toBe('approval_malformed') // publish docs carry platforms and no targetId
    // the publish document re-signed in a publish domain but relabelled as delete: still refused
    const publishDomainSig = edSign(null, signingMessage('publish', { ...pub, action: 'delete_native' }), createPrivateKey(h.env.POSTMILL_APPROVAL_SIGNING_KEY.replace(/\\n/g, '\n'))).toString('base64url')
    const forged = { action: 'delete_native', provider: 'bluesky', integrationId: 'int_1', organizationId: 'org_1', postId: 'post_1', targetId: BODIES.delete.targetId, contentHash: expectation(h, 'delete').contentHash, approvedBy: USER, approvedAt: pub.approvedAt, expiresAt: pub.expiresAt }
    const forgedSig = edSign(null, signingMessage('publish', forged), createPrivateKey(h.env.POSTMILL_APPROVAL_SIGNING_KEY.replace(/\\n/g, '\n'))).toString('base64url')
    expect(publishDomainSig).toBeTruthy()
    expect(code(verifyNativeActionApproval('delete', { ...forged, signature: forgedSig }, expectation(h, 'delete')))).toBe('approval_signature_invalid')

    for (const kind of NATIVE_ACTION_KINDS) {
      const a = ((await issue(h, kind)).body as any).approval
      // the native publish verifier (unchanged) refuses every action document
      const publishExp: NativeApprovalExpectation = { signedInUser: USER, organizationId: 'org_1', provider: 'bluesky', postId: 'post_1', integrationId: 'int_1', contentHash: a.contentHash, nowMs: h.clock.now(), publicKey: loadApprovalPublicKey(h.env) }
      expect(verifyNativeApproval(a, publishExp).ok).toBe(false)
      const redeem = await h.service.handle(USER, { action: 'redeem', kind: 'publish', document: a })
      expect(JSON.stringify(redeem.body)).not.toContain('"ok":true')
    }
    // the publish approval the host issued is still redeemable by the publish route's own rules (untouched)
    expect(buildNativePublishContent({ provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hello</p>', media: [], settings: '{}' }, USER).ok).toBe(true)
  })

  it('every action word and signing domain is distinct, and none equals a publish word', () => {
    const words = Object.values(NATIVE_ACTION_APPROVAL_ACTIONS)
    expect(new Set(words).size).toBe(4)
    for (const w of words) expect(['publish_now', 'publish_now_native']).not.toContain(w)
    expect(new Set(NATIVE_ACTION_KINDS.map(nativeActionSigningKind)).size).toBe(4)
    const m = nativeActionSigningMessage('reply', { a: 1 }).toString()
    expect(m.startsWith('postmill-approval/v1\nnative-action:reply\n')).toBe(true)
    expect(signingMessage('publish', { a: 1 }).toString().startsWith('postmill-approval/v1\npublish\n')).toBe(true)
  })

  it('an approval signed by a rotated key list verifies with either key', async () => {
    const h = makeHost()
    const a = ((await issue(h, 'like')).body as any).approval
    const old = createPublicKey(generateKeyPairSync('ed25519').privateKey)
    expect(verifyNativeActionApproval('like', a, expectation(h, 'like', { publicKey: [old, loadApprovalPublicKey(h.env)] })).ok).toBe(true)
    expect(code(verifyNativeActionApproval('like', a, expectation(h, 'like', { publicKey: [old] })))).toBe('approval_signature_invalid')
    expect(code(verifyNativeActionApproval('like', a, expectation(h, 'like', { publicKey: [] })))).toBe('approval_key_missing')
  })
})

describe('unsupported actions are never signed', () => {
  it.each([
    ['like', 'telegram', { targetId: '123' }],
    ['reply', 'pixelfed', { targetId: '123' }],
    ['delete', 'discourse', { targetId: '123' }],
    ['thread', 'wordpress', {}],
    ['reply', 'matrix', { targetId: '123' }],
    ['delete', 'hashnode', { targetId: '65f1c0a4b3e2d10012345678' }],
  ] as const)('%s on %s', async (kind, provider, over) => {
    const h = makeHost()
    const r = await issue(h, kind, { provider, ...over })
    expect(r.status).toBe(422)
    expect((r.body as any).error.code).toBe('action_unsupported')
    expect(h.rows.rows.size).toBe(0)
  })
})

describe('target id validation in the approval', () => {
  const t = (provider: string, kind: NativeActionKind, targetId: string) => issue(makeHost(), kind, { provider, targetId })
  it('refuses a target of the wrong shape for the provider (the old Telegram-only check is now per provider)', async () => {
    expect((await t('bluesky', 'reply', '12345')).status).toBe(422)
    expect((await t('mastodon', 'delete', 'at://x')).status).toBe(422)
    expect((await t('mastodon', 'like', '../../admin')).status).toBe(422)
    expect((await t('gotosocial', 'reply', '109350883214752379')).status).toBe(422)
    expect((await t('telegram', 'reply', '12abc')).status).toBe(422)
    expect((await t('wordpress', 'reply', '1?force=true')).status).toBe(422)
    expect((await t('misskey', 'delete', 'x')).status).toBe(422)
  })
  it('accepts the shapes each provider issues', async () => {
    expect((await t('mastodon', 'reply', '109350883214752379')).status).toBe(200)
    expect((await t('gotosocial', 'delete', '01F8MH17FWEB39HZJ76B6VXSKF')).status).toBe(200)
    expect((await t('telegram', 'reply', '4521')).status).toBe(200)
    expect((await t('telegram', 'delete', '4521,4522')).status).toBe(200)
    expect((await t('wordpress', 'reply', '42')).status).toBe(200)
    expect((await t('hashnode', 'reply', '65f1c0a4b3e2d10012345678')).status).toBe(200)
    expect((await t('misskey', 'delete', '9abcdefghi')).status).toBe(200)
  })
})

describe('reply and like content', () => {
  it('reply text: empty, control characters and over-long text are refused; the text is part of the hash', () => {
    const b = (text: unknown) => buildNativeActionContent('reply', body('reply', { text }), USER)
    expect(b('').ok).toBe(false)
    expect(b('   ').ok).toBe(false)
    expect(b(5).ok).toBe(false)
    expect(b('hi\u0000there').ok).toBe(false)
    expect(b('x'.repeat(301)).ok).toBe(false) // Bluesky's own 300 limit
    expect(b('x'.repeat(300)).ok).toBe(true)
    const h1 = (b('one') as any).contentHash
    expect((b('two') as any).contentHash).not.toBe(h1)
    expect((b('one') as any).contentHash).toBe(h1)
  })
  it('like must say like or unlike explicitly', () => {
    expect(buildNativeActionContent('like', body('like', { like: undefined }), USER).ok).toBe(false)
    expect(buildNativeActionContent('like', body('like', { like: 'yes' }), USER).ok).toBe(false)
    const on = buildNativeActionContent('like', body('like', { like: true }), USER)
    const off = buildNativeActionContent('like', body('like', { like: false }), USER)
    expect(on.ok && off.ok && on.contentHash !== off.contentHash).toBe(true)
  })
  it('the hash binds user, org, provider, account, post and target', () => {
    const h = (over: Record<string, unknown>, user = USER) => { const r = buildNativeActionContent('reply', body('reply', over), user); return r.ok ? r.contentHash : 'refused' }
    const base = h({})
    expect(new Set([base, h({}, 'user_bob'), h({ organizationId: 'org_2' }), h({ integrationId: 'int_2' }), h({ postId: 'post_2' }), h({ targetId: URI('3kotherxxxxx') })]).size).toBe(6)
    expect(h({ provider: 'mastodon', targetId: '12345' })).not.toBe(base)
  })
})

describe('thread approval shape', () => {
  const thread = (items: unknown, over: Record<string, unknown> = {}) => buildNativeActionContent('thread', body('thread', { items, ...over }), USER)
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `post_${i + 1}`, content: `<p>Item ${i + 1}</p>`, media: [], settings: '{}' }))

  it('the hash covers every child, in order', () => {
    const base = thread(items(3))
    if (!base.ok) throw new Error(base.message)
    expect(base.summary.itemCount).toBe(3)
    const swapped = items(3); [swapped[1], swapped[2]] = [{ ...swapped[2], id: 'post_2' }, { ...swapped[1], id: 'post_3' }]
    const editedChild = items(3); editedChild[2].content = '<p>Edited</p>'
    const mediaChild = items(3); (mediaChild[1] as any).media = [{ path: 'https://cdn.example.com/b.png', alt: '' }]
    const settingsChild = items(3); settingsChild[1].settings = '{"x":1}'
    const hashes = new Set([base.contentHash, ...[swapped, editedChild, mediaChild, settingsChild].map((i) => (thread(i) as any).contentHash)])
    expect(hashes.size).toBe(5)
  })

  it('refuses partial and extra children against the approval', async () => {
    const h = makeHost()
    const a = ((await issue(h, 'thread')).body as any).approval
    expect(a.itemCount).toBe(3)
    expect(verifyNativeActionApproval('thread', a, expectation(h, 'thread')).ok).toBe(true)
    // the server now has 2 items (a child was dropped) or 4 (one was added): count check first, then the hash
    expect(code(verifyNativeActionApproval('thread', a, expectation(h, 'thread', { itemCount: 2 })))).toBe('approval_wrong_items')
    expect(code(verifyNativeActionApproval('thread', a, expectation(h, 'thread', { itemCount: 4 })))).toBe('approval_wrong_items')
    expect(code(verifyNativeActionApproval('thread', a, expectation(h, 'thread', { itemCount: undefined })))).toBe('approval_wrong_items')
    // same count, different content: the hash refuses
    const swapped = (BODIES.thread.items as any[]).map((i, n) => (n === 2 ? { ...i, content: '<p>Other</p>' } : i))
    expect(code(verifyNativeActionApproval('thread', a, expectation(h, 'thread', {}, { items: swapped })))).toBe('approval_content_mismatch')
    const partial = (BODIES.thread.items as any[]).slice(0, 2)
    expect(code(verifyNativeActionApproval('thread', a, expectation(h, 'thread', { itemCount: 2 }, { items: partial })))).toBe('approval_wrong_items')
    const extra = [...(BODIES.thread.items as any[]), { id: 'post_4', content: '<p>Extra</p>', media: [], settings: '{}' }]
    expect(code(verifyNativeActionApproval('thread', a, expectation(h, 'thread', { itemCount: 4 }, { items: extra })))).toBe('approval_wrong_items')
  })

  it('itemCount is covered by the signature, and only a thread may carry it', async () => {
    const h = makeHost()
    const a = ((await issue(h, 'thread')).body as any).approval
    expect(code(verifyNativeActionApproval('thread', { ...a, itemCount: 2 }, expectation(h, 'thread', { itemCount: 2 })))).toBe('approval_signature_invalid')
    expect(code(verifyNativeActionApproval('thread', { ...a, itemCount: 'x' }, expectation(h, 'thread')))).toBe('approval_malformed')
    const { itemCount: _i, ...without } = a
    expect(code(verifyNativeActionApproval('thread', without, expectation(h, 'thread')))).toBe('approval_malformed')
    const reply = ((await issue(h, 'reply')).body as any).approval
    expect(code(verifyNativeActionApproval('reply', { ...reply, itemCount: 3 }, expectation(h, 'reply')))).toBe('approval_malformed')
  })

  it('shape rules: 2 to 25 items, head first, unique ids, no schedule, provider media limit, https media only', () => {
    expect(thread(items(1)).ok).toBe(false)
    expect(thread(items(MAX_THREAD_ITEMS + 1)).ok).toBe(false)
    expect(thread(items(MAX_THREAD_ITEMS)).ok).toBe(true)
    expect(thread('nope').ok).toBe(false)
    expect(thread(items(3).map((i, n) => (n === 0 ? { ...i, id: 'other' } : i))).ok).toBe(false) // head must be the post
    expect(thread(items(3).map((i) => ({ ...i, id: 'post_1' }))).ok).toBe(false) // repeated ids
    expect(thread(items(3).map((i, n) => (n === 1 ? { ...i, content: '' } : i))).ok).toBe(false)
    expect(thread([...items(2), { id: 'post_3', content: '<p>x</p>', media: [{ path: 'http://cdn.example.com/a.png' }], settings: '{}' }]).ok).toBe(false)
    expect(thread([...items(2), { id: 'post_3', content: '<p>x</p>', media: Array.from({ length: 5 }, () => ({ path: 'https://cdn.example.com/a.png' })), settings: '{}' }]).ok).toBe(false)
    const scheduled = thread(items(3).map((i, n) => (n === 2 ? { ...i, settings: '{"scheduledAt":"2030-01-01"}' } : i)))
    expect(scheduled.ok === false && scheduled.code).toBe('scheduled_publish_refused')
    expect(thread(items(3), { targetId: 'post_9' }).ok).toBe(false)
    expect(thread(items(3), { targetId: 'post_1' }).ok).toBe(true)
  })

  it('threads are only for providers that publish follow-up items', async () => {
    for (const provider of ['wordpress', 'matrix', 'devto', 'hashnode', 'medium', 'line']) {
      const r = buildNativeActionContent('thread', body('thread', { provider }), USER)
      expect(r.ok === false && r.code, provider).toBe('action_unsupported')
    }
    for (const provider of ['bluesky', 'telegram', 'mastodon', 'gotosocial', 'akkoma', 'friendica', 'misskey', 'sharkey', 'pixelfed', 'discourse']) {
      const r = buildNativeActionContent('thread', body('thread', { provider, items: (BODIES.thread.items as any[]).map((i) => ({ ...i, media: [] })) }), USER)
      expect(r.ok, provider).toBe(true)
    }
  })
})
