// PORT-FIX-02 (patch 0070): the per-provider action capability table, checked against the VENDORED upstream adapters, and the per-provider
// remote target id validators.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  ACTION_TARGET_KIND, NATIVE_ACTION_NAMES, PROVIDER_ACTION_CAPABILITIES, actionCapabilitiesOf, isValidTargetId, providerSupportsAction, providersSupporting, withActionCapabilities,
} from '../src/providerActions'
import { describeChannelCapability, listChannelCapabilities } from '../src/publish/channelCapabilities'
import { describeProviderCapability, enabledNativeProviderIds } from '../src/providerClassification'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const providers = join(repo, 'vendor/postmill/libraries/providers')
const adapter = (id: string) => readFileSync(join(providers, id, 'src/v1/social.adapter.ts'), 'utf8')
const KERNEL = join(providers, 'kernel/src/domains')
// The families share one base in the kernel; the per-provider files only configure it.
const BASE_OF: Record<string, string> = {
  mastodon: 'social-families/mastodon-base.ts', gotosocial: 'social-families/mastodon-base.ts', akkoma: 'social-families/mastodon-base.ts', friendica: 'social-families/mastodon-base.ts',
  misskey: 'social-families/misskey-base.ts', sharkey: 'social-families/misskey-base.ts',
}
const sourceOf = (id: string) => adapter(id) + (BASE_OF[id] ? '\n' + readFileSync(join(KERNEL, BASE_OF[id]), 'utf8') : '')
/** A class member defined in the source (a comment line does not count). */
const defines = (src: string, name: string) => new RegExp(`^\\s+(?:async\\s+)?${name}\\s*\\(`, 'm').test(src)

const ENABLED = [...enabledNativeProviderIds()]

describe('action capability table versus the upstream adapters', () => {
  it('the vendored upstream sources are present (pristine v2.0.0)', () => {
    expect(existsSync(join(providers, 'bluesky/src/v1/social.adapter.ts'))).toBe(true)
  })

  it('has exactly one row for every enabled native provider', () => {
    expect(Object.keys(PROVIDER_ACTION_CAPABILITIES).sort()).toEqual([...ENABLED].sort())
    expect(ENABLED).toHaveLength(16)
  })

  it.each(ENABLED)('%s: every flag is true exactly where the adapter implements the method', (id) => {
    const src = sourceOf(id)
    const got = PROVIDER_ACTION_CAPABILITIES[id]
    expect(got).toEqual({
      reply: defines(src, 'replyToComment'),
      like: defines(src, 'likeComment'),
      delete: defines(src, 'deletePost'),
      thread: defines(src, 'comment'),
      firstComment: defines(src, 'comment'),
    })
  })

  it.each(ENABLED)('%s: agrees with the kernel capability registry (firstComment, deletePost)', (id) => {
    const registry = readFileSync(join(KERNEL, 'social-capabilities.ts'), 'utf8')
    const block = new RegExp(`\\n\\s*'?${id}'?:\\s*\\{([\\s\\S]*?)\\n\\s*\\},`).exec(registry)?.[1] ?? ''
    expect(block, `${id} is in PROVIDER_CAPABILITIES`).not.toBe('')
    expect(PROVIDER_ACTION_CAPABILITIES[id].firstComment).toBe(/firstComment:\s*true/.test(block))
    expect(PROVIDER_ACTION_CAPABILITIES[id].delete).toBe(/deletePost:\s*true/.test(block))
  })

  it('the table never claims an action for a provider that is not enabled', () => {
    for (const id of ['youtube', 'x', 'peertube', 'lemmy', 'reddit', 'muapi-x', '__proto__', 'constructor', '', undefined, null, 5]) {
      expect(actionCapabilitiesOf(id)).toEqual({ reply: false, like: false, delete: false, thread: false, firstComment: false })
      for (const a of NATIVE_ACTION_NAMES) expect(providerSupportsAction(id, a)).toBe(false)
    }
  })

  it('the table is frozen', () => {
    expect(Object.isFrozen(PROVIDER_ACTION_CAPABILITIES)).toBe(true)
    for (const id of ENABLED) expect(Object.isFrozen(PROVIDER_ACTION_CAPABILITIES[id])).toBe(true)
  })

  it('the documented matrix (reply, like, delete, thread, firstComment)', () => {
    const row = (id: string) => NATIVE_ACTION_NAMES.map((a) => (providerSupportsAction(id, a) ? 'Y' : '-')).join('')
    expect(Object.fromEntries(ENABLED.map((id) => [id, row(id)]))).toEqual({
      bluesky: 'YYYYY', telegram: 'Y-YYY', mastodon: 'YYYYY', gotosocial: 'YYYYY', akkoma: 'YYYYY', friendica: 'YYYYY', misskey: 'Y-YYY', sharkey: 'Y-YYY',
      pixelfed: '--YYY', wordpress: 'Y-Y--', matrix: '-----', discourse: '---YY', devto: '-----', hashnode: 'Y----', medium: '-----', line: '-----',
    })
  })

  it('providersSupporting lists in table order', () => {
    expect(providersSupporting('like')).toEqual(['bluesky', 'mastodon', 'gotosocial', 'akkoma', 'friendica'])
    expect(providersSupporting('reply')).toEqual(['bluesky', 'telegram', 'mastodon', 'gotosocial', 'akkoma', 'friendica', 'misskey', 'sharkey', 'wordpress', 'hashnode'])
  })
})

describe('surfacing the flags', () => {
  it('withActionCapabilities adds actions to a view and keeps null', () => {
    const view = describeProviderCapability('bluesky')!
    expect(withActionCapabilities(view).actions).toEqual(PROVIDER_ACTION_CAPABILITIES.bluesky)
    expect(withActionCapabilities(view).id).toBe('bluesky')
    expect(withActionCapabilities(null)).toBeNull()
    expect(withActionCapabilities({ id: 'muapi-x' }).actions.reply).toBe(false)
  })

  it('every host channel description carries actions, and only enabled native providers have any', () => {
    for (const c of listChannelCapabilities()) {
      expect(c.actions).toBeDefined()
      if (c.publishRoute === 'native-approved') expect(c.actions).toEqual(PROVIDER_ACTION_CAPABILITIES[c.id])
      else expect(Object.values(c.actions).some(Boolean)).toBe(false)
    }
    expect(describeChannelCapability('telegram')?.actions).toMatchObject({ reply: true, like: false, delete: true })
  })
})

describe('remote target id validators', () => {
  const ok = (p: string, k: 'comment' | 'post', id: string) => expect(isValidTargetId(p, k, id), `${p} ${k} ${id}`).toBe(true)
  const bad = (p: string, k: 'comment' | 'post', id: unknown) => expect(isValidTargetId(p, k, id), `${p} ${k} ${String(id)}`).toBe(false)

  it('targets by action: reply and like name a comment, delete names a published post', () => {
    expect(ACTION_TARGET_KIND).toEqual({ reply: 'comment', like: 'comment', delete: 'post' })
  })

  it('bluesky: AT-URIs of posts only', () => {
    const did = 'did:plc:z72i7hdynmk6r22z27h6tvur'
    ok('bluesky', 'comment', `at://${did}/app.bsky.feed.post/3kabcdefghij2`)
    ok('bluesky', 'post', `at://${did}/app.bsky.feed.post/3kabcdefghij2`)
    ok('bluesky', 'post', 'at://did:web:example.com/app.bsky.feed.post/3kabcdefghij2')
    for (const v of [
      '3kabcdefghij2', `at://${did}`, `at://${did}/app.bsky.feed.like/3kabcdefghij2`, `at://${did}/app.bsky.feed.post/`, `at://${did}/app.bsky.feed.post/..`,
      `at://${did}/app.bsky.feed.post/a/b`, `at://${did}/app.bsky.feed.post/a?x=1`, `at://${did}/app.bsky.feed.post/a#x`, `at://${did}/app.bsky.feed.post/a b`, `at://${did}/app.bsky.feed.post/%2e`,
      'at://alice.bsky.social/app.bsky.feed.post/3kabcdefghij2', 'at://did:plc:short/app.bsky.feed.post/3k', `http://${did}/app.bsky.feed.post/3k`, 'at://did:web:/app.bsky.feed.post/3k',
      `at://${did}/app.bsky.feed.post/${'a'.repeat(600)}`, `at://${did}/app.bsky.feed.post/3k\n`, '',
    ]) bad('bluesky', 'comment', v)
  })

  it('telegram: positive message ids (a media group is a comma list, for delete only)', () => {
    ok('telegram', 'comment', '1')
    ok('telegram', 'comment', '123456789012345')
    ok('telegram', 'post', '12,13,14')
    for (const v of ['0', '01', '-5', '1.5', '1234567890123456', 'abc', '1,2', ' 1', '1 ', '1e3', '٣']) bad('telegram', 'comment', v)
    for (const v of ['1,', ',1', '1,,2', '1,2,3,4,5,6,7,8,9,10,11', '0,1']) bad('telegram', 'post', v)
  })

  it('mastodon: long numeric snowflakes', () => {
    ok('mastodon', 'comment', '109350883214752379')
    ok('mastodon', 'post', '1')
    for (const v of ['0', '012', '12a', 'abc', '1'.repeat(31), '-1', '1/2', '1?x', '../1', '01H8J2X3Y4Z5A6B7C8D9E0F1G2']) bad('mastodon', 'comment', v)
  })
  it('gotosocial: 26 character ULIDs', () => {
    ok('gotosocial', 'comment', '01F8MH17FWEB39HZJ76B6VXSKF')
    ok('gotosocial', 'post', '01F8MH17FWEB39HZJ76B6VXSKF')
    for (const v of ['109350883214752379', '01F8MH17FWEB39HZJ76B6VXSK', '01F8MH17FWEB39HZJ76B6VXSKFF', '01f8mh17fweb39hzj76b6vxskf', '01F8MH17FWEB39HZJ76B6VXSKI']) bad('gotosocial', 'comment', v)
  })
  it('akkoma: alphanumeric FlakeIds', () => {
    ok('akkoma', 'comment', 'AQ2a7xMZ3gu3wDSAMi')
    ok('akkoma', 'post', '12345')
    for (const v of ['', 'a-b', 'a/b', 'a.b', 'a b', '%41', 'a'.repeat(65)]) bad('akkoma', 'comment', v)
  })
  it('friendica and pixelfed: numeric ids; pixelfed has no comment target at all', () => {
    ok('friendica', 'comment', '987654')
    ok('pixelfed', 'post', '123456789')
    bad('friendica', 'comment', 'abc')
    bad('pixelfed', 'comment', '123')
    bad('pixelfed', 'post', '1'.repeat(21))
  })
  it('misskey and sharkey: 8 to 32 alphanumerics (aid, aidx, meid, ulid, objectid)', () => {
    for (const p of ['misskey', 'sharkey']) {
      ok(p, 'comment', '9abcdefghi'.slice(0, 10))
      ok(p, 'comment', 'a3b4c5d6e7f80000')
      ok(p, 'post', '5e4a1b2c3d4e5f6a7b8c9d0e')
      for (const v of ['abc', 'a'.repeat(33), 'a-b-c-d-e-f', 'a/b/c/d/e/f', 'a'.repeat(7) + '%', '12345678\n']) bad(p, 'comment', v)
    }
  })
  it('wordpress: positive integers up to 12 digits for posts and comments', () => {
    ok('wordpress', 'comment', '42')
    ok('wordpress', 'post', '123456789012')
    for (const v of ['0', '042', '1234567890123', 'x', '1/2', '1?force=true', '1&x=2']) bad('wordpress', 'post', v)
  })
  it('hashnode: 24 hex ObjectIds, comments only', () => {
    ok('hashnode', 'comment', '65f1c0a4b3e2d10012345678')
    bad('hashnode', 'comment', '65F1C0A4B3E2D10012345678')
    bad('hashnode', 'comment', '65f1c0a4b3e2d1001234567')
    bad('hashnode', 'post', '65f1c0a4b3e2d10012345678')
  })
  it('providers without a remote write action accept no target id at all', () => {
    for (const p of ['matrix', 'discourse', 'devto', 'medium', 'line', 'youtube', 'x', 'muapi-x', '__proto__', 'constructor', 'toString']) {
      bad(p, 'comment', '123')
      bad(p, 'post', '123')
    }
  })
  it('non-strings and absurd lengths are refused', () => {
    for (const v of [123, null, undefined, {}, [], true]) bad('mastodon', 'comment', v)
    bad('mastodon', 'comment', '1'.repeat(10_000))
    expect(isValidTargetId(5, 'comment', '1')).toBe(false)
    expect(isValidTargetId('mastodon', 'other' as never, '1')).toBe(false)
  })
})
