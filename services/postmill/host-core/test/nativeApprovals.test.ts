import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildNativePublishContent, NATIVE_APPROVAL_MAX_TTL_MS } from '../../muapi/src/publish/nativeContent'
import { loadNativeApprovalKeys, loadNativeApprovalKeyLists, nativeApprovalId, verifyNativeApproval, verifyNativeSignature, isCanonicalEd25519Signature, nativeSigningMessage, NativeApprovalConfigError, MAX_KEYS_PER_APP, type NativeApprovalExpectation } from '../../muapi/src/publish/nativeApproval'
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
    expect((await issue(h, { provider: 'peertube' })).status).toBe(422)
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
    expect(code(verifyNativeApproval(a, expectation(h, { provider: 'peertube' })))).toBe('approval_wrong_provider')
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

// ---- Security review of the approval path (docs/postmill/BLUESKY_SECURITY_REVIEW.md, slice B2b) -------------------------------------
describe('approval hardening: canonical signature, replay by re-encoding, malleability, key rotation', () => {
  const code = (v: ReturnType<typeof verifyNativeApproval>) => (v.ok ? 'ok' : v.code)
  const L = (1n << 252n) + 27742317777372353535851937790883648493n

  it('an approval is unique per issuance (millisecond timestamps + the host refuses to issue an identical document twice) and has exactly the signed fields', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    // the same document in the same millisecond is refused by the host, so two redeemable approvals never share an id
    const again = await issue(h)
    expect(again.status).toBe(409)
    expect((again.body as any).code ?? (again.body as any).error?.code).toBe('approval_already_issued')
    h.clock.advance?.(1)
    const b = ((await issue(h)).body as any).approval
    expect(a.signature).not.toBe(b.signature)
    expect(nativeApprovalId(a)).not.toBe(nativeApprovalId(b))
    expect(Object.keys(a).sort()).toEqual(['action', 'approvedAt', 'approvedBy', 'contentHash', 'expiresAt', 'integrationId', 'organizationId', 'platforms', 'postId', 'provider', 'signature'])
  })
  it('any extra field is refused (it would be signed but ignored by every other check)', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    expect(code(verifyNativeApproval({ ...a, extra: 'x' }, expectation(h)))).toBe('approval_malformed')
    expect(code(verifyNativeApproval({ ...a, media: ['https://x'] }, expectation(h)))).toBe('approval_malformed')
    expect(code(verifyNativeApproval({ ...a, nonce: '0'.repeat(32) }, expectation(h)))).toBe('approval_malformed')
  })
  it('REPLAY by re-encoding the signature: the spare bits of base64url give other strings for the same 64 bytes; they are refused, and the single-use id does not depend on the signature string', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    const last = a.signature[85]
    const variants = [...alphabet].filter((c) => c !== last && (alphabet.indexOf(c) >> 4) === (alphabet.indexOf(last) >> 4)).map((c) => a.signature.slice(0, 85) + c)
    expect(variants.length).toBe(15)
    for (const v of variants) {
      // precondition of the attack: Node decodes the variant to the very same signature bytes
      expect(Buffer.from(v, 'base64url').equals(Buffer.from(a.signature, 'base64url'))).toBe(true)
      expect(isCanonicalEd25519Signature(v)).toBe(false)
      expect(code(verifyNativeApproval({ ...a, signature: v }, expectation(h)))).toBe('approval_signature_invalid')
      expect(nativeApprovalId({ ...a, signature: v })).toBe(nativeApprovalId(a))
    }
    expect(code(verifyNativeApproval(a, expectation(h)))).toBe('ok')
    // padding, whitespace, standard-alphabet characters
    for (const v of [a.signature + '==', a.signature + '=', ` ${a.signature}`, a.signature.replace(/-/g, '+').replace(/_/g, '/') + '=', a.signature.slice(0, 85)]) {
      expect(code(verifyNativeApproval({ ...a, signature: v }, expectation(h))), v).toBe('approval_signature_invalid')
    }
  })
  it('MALLEABILITY: S + L (the other encoding of the same signature in a verifier without the S < L check) is refused', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    const sig = Buffer.from(a.signature, 'base64url')
    const S = BigInt('0x' + Buffer.from(sig.subarray(32)).reverse().toString('hex'))
    expect(S < L).toBe(true)
    const S2 = S + L
    const s2 = Buffer.from(S2.toString(16).padStart(64, '0'), 'hex').reverse()
    const mall = Buffer.concat([sig.subarray(0, 32), s2]).toString('base64url')
    expect(isCanonicalEd25519Signature(mall)).toBe(true) // well-formed, so only the curve check can stop it
    expect(code(verifyNativeApproval({ ...a, signature: mall }, expectation(h)))).toBe('approval_signature_invalid')
    expect(verifyNativeSignature(a, mall, loadApprovalPublicKey(h.env))).toBe(false)
    expect(verifyNativeSignature(a, a.signature, loadApprovalPublicKey(h.env))).toBe(true)
  })
  it('the signed bytes are domain separated and bound to kind `publish` (a signature for other bytes never verifies)', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    expect(nativeSigningMessage(a).toString('utf8').startsWith('postmill-approval/v1\npublish\n')).toBe(true)
    expect(code(verifyNativeApproval({ ...a, approvedBy: 'user_bob' }, expectation(h, { signedInUser: 'user_bob' })))).toBe('approval_signature_invalid')
  })
  it('KEY ROTATION: an app may list up to 4 keys; the old and the new signer are accepted, an unlisted one is not', async () => {
    const oldHost = makeHost()
    const newHost = makeHost()
    const strangerHost = makeHost()
    const oldKey = loadApprovalPublicKey(oldHost.env)
    const newKey = loadApprovalPublicKey(newHost.env)
    const list = loadNativeApprovalKeyLists({ SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: [oldKey.export({ type: 'spki', format: 'pem' }), newKey.export({ type: 'spki', format: 'pem' })] }) }).get('smartvid')!
    expect(list).toHaveLength(2)
    const a = ((await issue(oldHost)).body as any).approval
    const b = ((await issue(newHost)).body as any).approval
    const c = ((await issue(strangerHost)).body as any).approval
    expect(code(verifyNativeApproval(a, expectation(oldHost, { publicKey: list })))).toBe('ok')
    expect(code(verifyNativeApproval(b, expectation(newHost, { publicKey: list })))).toBe('ok')
    expect(code(verifyNativeApproval(c, expectation(strangerHost, { publicKey: list })))).toBe('approval_signature_invalid')
    expect(code(verifyNativeApproval(a, expectation(oldHost, { publicKey: [] })))).toBe('approval_key_missing')
    // after the old key is removed from the list, its approvals stop verifying
    expect(code(verifyNativeApproval(a, expectation(oldHost, { publicKey: [newKey] })))).toBe('approval_signature_invalid')
  })
  it('the key list is bounded, typed, and Ed25519 only (algorithm pinning)', () => {
    const ed = () => generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }) as string
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ type: 'spki', format: 'pem' }) as string
    const x25519 = generateKeyPairSync('x25519').publicKey.export({ type: 'spki', format: 'pem' }) as string
    const env = (v: unknown) => ({ SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify(v) })
    expect(loadNativeApprovalKeyLists(env({ a: Array.from({ length: MAX_KEYS_PER_APP }, ed) })).get('a')).toHaveLength(MAX_KEYS_PER_APP)
    for (const v of [{ a: Array.from({ length: MAX_KEYS_PER_APP + 1 }, ed) }, { a: [] }, { a: [ed(), 1] }, { a: [ec] }, { a: [x25519] }, { a: [ed(), ec] }, { a: { k: ed() } }]) {
      expect(() => loadNativeApprovalKeyLists(env(v)), JSON.stringify(v).slice(0, 60)).toThrow(NativeApprovalConfigError)
    }
  })
  it('expiry and clock skew: a window is at most 15 minutes, 60 s of skew is tolerated only for approvedAt, never for expiresAt', async () => {
    const h = makeHost()
    const a = ((await issue(h)).body as any).approval
    const approvedAt = Date.parse(a.approvedAt)
    const expiresAt = Date.parse(a.expiresAt)
    expect(code(verifyNativeApproval(a, expectation(h, { nowMs: approvedAt - 59_000 })))).toBe('ok')
    expect(code(verifyNativeApproval(a, expectation(h, { nowMs: approvedAt - 61_000 })))).toBe('approval_invalid_window')
    expect(code(verifyNativeApproval(a, expectation(h, { nowMs: expiresAt - 1 })))).toBe('ok')
    expect(code(verifyNativeApproval(a, expectation(h, { nowMs: expiresAt })))).toBe('approval_expired')
    expect(code(verifyNativeApproval(a, expectation(h, { nowMs: expiresAt + 30_000 })))).toBe('approval_expired')
  })
})

// ---- Telegram (patch 0021): the same signer and verifier, a second provider, a reply bound to its target -----------------------------
describe('Telegram: the host signs the same document for a second provider', () => {
  const CHAT = '-1001234567890'
  const tg = (over: Record<string, unknown> = {}) => ({
    provider: 'telegram', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hello channel</p>', media: [], settings: `{"__type":"telegram","_target":{"chat":"${CHAT}"}}`, ...over,
  })
  const issueTg = (h: ReturnType<typeof makeHost>, over: Record<string, unknown> = {}, user = USER) =>
    h.service.handle(user, { action: 'approve_native_publish', content: tg(over), display: { accountName: 'My channel', accountHandle: 'my_channel' } })
  const expectTg = (h: ReturnType<typeof makeHost>, over: Record<string, unknown> = {}, rawOver: Record<string, unknown> = {}): NativeApprovalExpectation => {
    const built = buildNativePublishContent(tg(rawOver), USER)
    if (!built.ok) throw new Error('x')
    return { signedInUser: USER, organizationId: 'org_1', provider: 'telegram', postId: String(tg(rawOver).postId), integrationId: 'int_1', contentHash: built.contentHash, nowMs: h.clock.now(), publicKey: loadApprovalPublicKey(h.env), ...over }
  }

  it('signs a telegram approval (single provider) and the carried verifier accepts it', async () => {
    const h = makeHost()
    const r = await issueTg(h)
    expect(r.status).toBe(200)
    const a = (r.body as any).approval
    expect(a).toMatchObject({ provider: 'telegram', platforms: ['telegram'], action: 'publish_now_native', approvedBy: USER })
    expect((r.body as any).summary).toMatchObject({ providerLabel: 'Telegram', text: 'Hello channel' })
    expect(verifyNativeApproval(a, expectTg(h)).ok).toBe(true)
  })

  it('a telegram approval is bound to the target chat and the text: another chat or another text is another hash', async () => {
    const h = makeHost()
    const a = ((await issueTg(h)).body as any).approval
    const other = (over: Record<string, unknown>) => verifyNativeApproval(a, expectTg(h, {}, over))
    expect(other({ settings: '{"__type":"telegram","_target":{"chat":"-1009999999999"}}' })).toMatchObject({ ok: false, code: 'approval_content_mismatch' })
    expect(other({ content: '<p>Hello channel and more</p>' })).toMatchObject({ ok: false, code: 'approval_content_mismatch' })
    expect(other({ media: [{ path: 'https://cdn.example.com/a.png', alt: '' }] })).toMatchObject({ ok: false, code: 'approval_content_mismatch' })
  })

  it('a telegram approval is not a bluesky approval and the reverse', async () => {
    const h = makeHost()
    const a = ((await issueTg(h)).body as any).approval
    expect(verifyNativeApproval(a, expectation(h))).toMatchObject({ ok: false, code: 'approval_wrong_provider' })
    const b = ((await issue(h)).body as any).approval
    expect(verifyNativeApproval(b, expectTg(h))).toMatchObject({ ok: false })
  })

  it('up to 10 media for Telegram, 4 for Bluesky, 11 for neither', async () => {
    const h = makeHost()
    const media = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `https://cdn.example.com/${i}.png`, alt: '' }))
    expect((await issueTg(h, { media: media(10) })).status).toBe(200)
    expect((await issueTg(h, { media: media(11), postId: 'post_2' })).status).toBe(422)
    expect((await issue(h, { media: media(5), postId: 'post_3' })).status).toBe(422)
  })

  it('a reply is the same document with postId `reply:<comment id>`, bound to the exact reply text and the target message', async () => {
    const h = makeHost()
    const reply = (over: Record<string, unknown> = {}) => tg({ postId: 'reply:11111111-1111-4111-8111-111111111111', content: 'Thanks for asking!', settings: `{"kind":"reply","post":"post_1","target":"501","_target":{"chat":"${CHAT}"}}`, ...over })
    const r = await h.service.handle(USER, { action: 'approve_native_publish', content: reply(), display: { accountName: 'My channel' } })
    expect(r.status).toBe(200)
    const a = (r.body as any).approval
    expect(a.postId).toBe('reply:11111111-1111-4111-8111-111111111111')
    const built = (over: Record<string, unknown> = {}) => { const b = buildNativePublishContent(reply(over), USER); if (!b.ok) throw new Error('x'); return b.contentHash }
    const ex = (over: Record<string, unknown> = {}): NativeApprovalExpectation => ({ signedInUser: USER, organizationId: 'org_1', provider: 'telegram', postId: String(reply(over).postId), integrationId: 'int_1', contentHash: built(over), nowMs: h.clock.now(), publicKey: loadApprovalPublicKey(h.env) })
    expect(verifyNativeApproval(a, ex()).ok).toBe(true)
    expect(verifyNativeApproval(a, ex({ content: 'Thanks for asking! Buy now' }))).toMatchObject({ ok: false, code: 'approval_content_mismatch' })
    expect(verifyNativeApproval(a, ex({ settings: `{"kind":"reply","post":"post_1","target":"502","_target":{"chat":"${CHAT}"}}` }))).toMatchObject({ ok: false, code: 'approval_content_mismatch' })
    // a post approval can never stand in for a reply (the postId is part of what is verified), and the reverse
    const postApproval = ((await issueTg(h)).body as any).approval
    expect(verifyNativeApproval(postApproval, ex())).toMatchObject({ ok: false })
    expect(verifyNativeApproval(a, expectTg(h))).toMatchObject({ ok: false })
  })

  it('wording: "Publish now to Telegram", and "Send reply on Telegram" with the action and the comment for a reply', async () => {
    const h = makeHost()
    const post = (await issueTg(h)).body as any
    expect(nativePublishButtonLabel(post.summary)).toBe('Publish now to Telegram')
    expect(nativePublishFacts(post.summary).map((f) => f.label)).toEqual(['Where', 'Text', 'Post', 'Fingerprint'])
    const r = (await h.service.handle(USER, { action: 'approve_native_publish', content: tg({ postId: 'reply:c-1', content: 'Hi', settings: '{"kind":"reply"}' }) })).body as any
    expect(nativePublishButtonLabel(r.summary)).toBe('Send reply on Telegram')
    const facts = nativePublishFacts(r.summary)
    expect(facts.map((f) => f.label)).toEqual(['Where', 'Action', 'Reply text', 'Comment', 'Fingerprint'])
    expect(facts.find((f) => f.label === 'Comment')?.value).toBe('c-1')
  })

  it('schedule fields and automated approvers are refused for Telegram exactly as for Bluesky', async () => {
    const h = makeHost()
    expect((await issueTg(h, { scheduledAt: '2030-01-01' })).status).toBe(422)
    expect((await issueTg(h, {}, 'agent:planner')).status).toBeGreaterThanOrEqual(400)
    expect(h.rows.rows.size).toBe(0)
  })
})
