import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { actorVerifyConfigFromEnv, bearerOf, createActorTokenMinter, handleAgentEntitlement, hostUserFromProviderId, verifyActorToken, type ActorVerifyConfig } from '../src/actorToken'
import { signBridgeToken } from '../../bridge/src/token'
import { BRIDGE_AUDIENCE } from '../../bridge/src/protocol'

const keys = () => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, pub: k.publicKey.export({ type: 'spki', format: 'pem' }) as string } }
const ORIGIN = 'https://social.example.com'
const T = Date.parse('2026-12-26T10:00:00Z')

function setup(over: { appId?: 'smartvid' | 'go'; confirm?: (a: { orgId: string; hostUserId: string }) => Promise<boolean>; user?: ActorVerifyConfig['checkUser'] } = {}) {
  const k = keys()
  let now = T
  const mint = createActorTokenMinter({ privateKeyPem: k.priv, appId: over.appId ?? 'smartvid', origin: ORIGIN, confirmCustomer: over.confirm ?? (async () => true), now: () => now })
  const cfg: ActorVerifyConfig = { publicKeyPem: k.pub, appId: 'smartvid', origins: [ORIGIN], now: () => now, checkUser: over.user ?? (async () => ({ ok: true })) }
  return { k, mint, cfg, advance: (ms: number) => { now += ms } }
}

describe('actor token: mint (Postmill side)', () => {
  it('mints a short-lived agent-scope token for exactly one customer, which the host verifies', async () => {
    const s = setup()
    const token = (await s.mint({ orgId: 'org1', userId: 'user_abc' }))!
    expect(token.split('.')).toHaveLength(3)
    expect(await verifyActorToken(token, s.cfg)).toEqual({ ok: true, userId: 'user_abc' })
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
    expect(claims).toMatchObject({ iss: 'smartvid', aud: BRIDGE_AUDIENCE, sub: 'user_abc', scope: ['agent'], origin: ORIGIN })
    expect(claims.exp - claims.iat).toBe(60)
    expect(token).not.toContain(s.k.priv.slice(40, 80))
  })
  it('signs nothing for a customer Postmill does not know under this app, an unusable id or a failing lookup', async () => {
    expect(await setup({ confirm: async () => false }).mint({ orgId: 'o', userId: 'user_abc' })).toBeNull()
    expect(await setup({ confirm: async () => { throw new Error('db down') } }).mint({ orgId: 'o', userId: 'user_abc' })).toBeNull()
    const s = setup()
    for (const a of [{ orgId: '', userId: 'user_abc' }, { orgId: 'o', userId: '' }, { orgId: 'o', userId: 'x y' }, null as never]) expect(await s.mint(a)).toBeNull()
  })
  it('refuses a bad configuration up front', () => {
    const k = keys()
    expect(() => createActorTokenMinter({ privateKeyPem: k.priv, appId: 'smartvid', origin: 'http://social.example.com', confirmCustomer: async () => true })).toThrow()
    expect(() => createActorTokenMinter({ privateKeyPem: '', appId: 'smartvid', origin: ORIGIN, confirmCustomer: async () => true })).toThrow()
    expect(() => createActorTokenMinter({ privateKeyPem: k.priv, appId: 'smartvid', origin: ORIGIN, confirmCustomer: async () => true, ttlSec: 600 })).toThrow()
  })
  it('maps a Postmill identity to a customer of THIS app only', () => {
    expect(hostUserFromProviderId('smartvid:user_abc', 'smartvid')).toBe('user_abc')
    expect(hostUserFromProviderId('go:user_abc', 'smartvid')).toBeNull()
    expect(hostUserFromProviderId('user_abc', 'smartvid')).toBeNull()
    expect(hostUserFromProviderId('smartvid:', 'smartvid')).toBeNull()
    expect(hostUserFromProviderId('smartvid:a b', 'smartvid')).toBeNull()
    expect(hostUserFromProviderId(undefined, 'smartvid')).toBeNull()
  })
})

describe('actor token: verify (host side)', () => {
  it('rejects expiry, a token from the future, another key, another app, another origin, tampering, garbage and a missing token', async () => {
    const s = setup()
    const token = (await s.mint({ orgId: 'o', userId: 'user_abc' }))!
    s.advance(61_000)
    expect(await verifyActorToken(token, s.cfg)).toMatchObject({ ok: false, status: 401 })
    const s2 = setup()
    const t2 = (await s2.mint({ orgId: 'o', userId: 'user_abc' }))!
    expect(await verifyActorToken(t2, { ...s2.cfg, publicKeyPem: keys().pub })).toMatchObject({ ok: false, code: 'bad_token' })
    expect(await verifyActorToken(t2, { ...s2.cfg, appId: 'go' })).toMatchObject({ ok: false })
    expect(await verifyActorToken(t2, { ...s2.cfg, origins: ['https://evil.example.com'] })).toMatchObject({ ok: false })
    const [h, b, sig] = t2.split('.')
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, 'base64url').toString()), sub: 'user_victim' })).toString('base64url')
    expect(await verifyActorToken(`${h}.${forged}.${sig}`, s2.cfg)).toMatchObject({ ok: false })
    for (const bad of ['', 'a.b', 'a.b.c', undefined, 42, null]) expect(await verifyActorToken(bad, s2.cfg)).toMatchObject({ ok: false, status: 401 })
    const fut = setup(); fut.advance(0)
    expect(await verifyActorToken(t2, { ...s2.cfg, now: () => T - 120_000 })).toMatchObject({ ok: false })
  })
  it('a browser bridge token (render or generate scope, even signed by the same key) is not an actor token, and an actor token is not a bridge token', async () => {
    const s = setup()
    const base = { iss: 'smartvid' as const, aud: BRIDGE_AUDIENCE as typeof BRIDGE_AUDIENCE, iat: Math.floor(T / 1000), exp: Math.floor(T / 1000) + 60, jti: 'abcdefgh12345678', batchId: 'agent-actor-token', origin: ORIGIN, sub: 'user_abc' }
    const key = { alg: 'EdDSA' as const, privateKey: s.k.priv }
    for (const scope of [['render'], ['generate'], ['render', 'generate'], ['agent', 'generate'], ['agent', 'render']] as const) {
      const t = await signBridgeToken(key, { ...base, scope: [...scope] })
      expect(await verifyActorToken(t, s.cfg), scope.join()).toMatchObject({ ok: false })
    }
    // a different batch id (a real bridge dialog) fails too
    expect(await verifyActorToken(await signBridgeToken(key, { ...base, batchId: 'dialog-batch-1', scope: ['agent'] }), s.cfg)).toMatchObject({ ok: false })
    // a token with a long lifetime is refused even though the bridge itself would allow 15 minutes
    expect(await verifyActorToken(await signBridgeToken(key, { ...base, exp: base.iat + 600, scope: ['agent'] }), s.cfg)).toMatchObject({ ok: false, code: 'ttl_too_long' })
    const actor = (await s.mint({ orgId: 'o', userId: 'user_abc' }))!
    const { verifyBridgeToken } = await import('../../bridge/src/token')
    expect(await verifyBridgeToken(actor, { alg: 'EdDSA', publicKey: s.k.pub }, { appId: 'smartvid', origin: ORIGIN, batchId: 'agent-actor-token', scope: 'render', now: Math.floor(T / 1000) })).toMatchObject({ ok: false, code: 'token-scope' })
  })
  it('Clerk check: an unpaid, unknown or unverifiable customer is refused even with a good signature', async () => {
    const t = async (user: ActorVerifyConfig['checkUser']) => { const s = setup({ user }); return verifyActorToken((await s.mint({ orgId: 'o', userId: 'user_abc' }))!, s.cfg) }
    expect(await t(async () => ({ ok: false, code: 'not_entitled' }))).toEqual({ ok: false, status: 403, code: 'not_entitled' })
    expect(await t(async () => ({ ok: false, code: 'unknown_user' }))).toEqual({ ok: false, status: 403, code: 'unknown_user' })
    expect(await t(async () => ({ ok: false, code: 'check_failed' }))).toEqual({ ok: false, status: 502, code: 'check_failed' })
    expect(await t(async () => { throw new Error('clerk down') })).toEqual({ ok: false, status: 502, code: 'check_failed' })
  })
  it('the entitlement answer and the bearer parser', async () => {
    const s = setup()
    const token = (await s.mint({ orgId: 'o', userId: 'user_abc' }))!
    expect(await handleAgentEntitlement(`Bearer ${token}`, s.cfg)).toEqual({ status: 200, body: { ok: true, entitled: true } })
    expect((await handleAgentEntitlement(`Bearer ${token}`, null)).status).toBe(503)
    expect((await handleAgentEntitlement('Basic abc', s.cfg)).status).toBe(401)
    expect(bearerOf('Bearer short')).toBeNull()
    expect(bearerOf(undefined)).toBeNull()
  })
  it('host configuration is complete or absent (never partial), and plain http origins are dropped in production', () => {
    const k = keys()
    const ok = actorVerifyConfigFromEnv({ POSTMILL_AGENT_ACTOR_PUBLIC_KEY: k.pub.replace(/\n/g, '\\n'), POSTMILL_AGENT_ACTOR_ORIGINS: `${ORIGIN}, https://b.example.com/path` }, 'smartvid', async () => ({ ok: true }))
    expect(ok?.origins).toEqual([ORIGIN]) // an entry with a path is dropped, never widened
    expect(actorVerifyConfigFromEnv({ POSTMILL_AGENT_ACTOR_ORIGINS: ORIGIN }, 'smartvid', async () => ({ ok: true }))).toBeNull()
    expect(actorVerifyConfigFromEnv({ POSTMILL_AGENT_ACTOR_PUBLIC_KEY: k.pub }, 'smartvid', async () => ({ ok: true }))).toBeNull()
    expect(actorVerifyConfigFromEnv({ POSTMILL_AGENT_ACTOR_PUBLIC_KEY: k.pub, POSTMILL_AGENT_ACTOR_ORIGINS: 'http://localhost:3000', CONTEXT: 'production' }, 'smartvid', async () => ({ ok: true }))).toBeNull()
  })
})
