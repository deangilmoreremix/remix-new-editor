// PORT-FIX-03 (patch 0080): the import capability table, checked against the VENDORED upstream adapters, and the pure window / hashtag helpers.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  IMPORT_MAX_LIMIT, IMPORT_MAX_WINDOW_DAYS, IMPORT_ON_CONNECT_ENABLED, PROVIDER_IMPORT_CAPABILITIES, hashtagsOf, providerSupportsImport, providersSupportingImport, resolveImportWindow,
} from '../src/providerImport'
import { PROVIDER_ACTION_CAPABILITIES } from '../src/providerActions'
import { enabledNativeProviderIds } from '../src/providerClassification'
import { isMuapiChannelIdentifier } from '../src/publish/muapiPublish'
import { CHANNEL_PLATFORMS } from '../src/publish/channelRows'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const providers = join(repo, 'vendor/postmill/libraries/providers')
const adapter = (id: string) => readFileSync(join(providers, id, 'src/v1/social.adapter.ts'), 'utf8')
const KERNEL = join(providers, 'kernel/src/domains')
const BASE_OF: Record<string, string> = {
  mastodon: 'social-families/mastodon-base.ts', gotosocial: 'social-families/mastodon-base.ts', akkoma: 'social-families/mastodon-base.ts', friendica: 'social-families/mastodon-base.ts',
  misskey: 'social-families/misskey-base.ts', sharkey: 'social-families/misskey-base.ts',
}
const sourceOf = (id: string) => adapter(id) + (BASE_OF[id] ? '\n' + readFileSync(join(KERNEL, BASE_OF[id]), 'utf8') : '')
const defines = (src: string, name: string) => new RegExp(`^\\s+(?:async\\s+)?${name}\\s*\\(`, 'm').test(src)
const ENABLED = [...enabledNativeProviderIds()]

describe('import capability table versus the upstream adapters', () => {
  it('the vendored upstream sources are present (pristine v2.0.0)', () => {
    expect(existsSync(join(providers, 'bluesky/src/v1/social.adapter.ts'))).toBe(true)
  })

  it('has exactly one row for every enabled native provider (16)', () => {
    expect(Object.keys(PROVIDER_IMPORT_CAPABILITIES).sort()).toEqual([...ENABLED].sort())
    expect(Object.keys(PROVIDER_IMPORT_CAPABILITIES).sort()).toEqual(Object.keys(PROVIDER_ACTION_CAPABILITIES).sort())
    expect(ENABLED).toHaveLength(16)
  })

  it.each(ENABLED)('%s: the flag is true exactly where the adapter (or its family base) implements listPublishedPosts', (id) => {
    expect(PROVIDER_IMPORT_CAPABILITIES[id]).toBe(defines(sourceOf(id), 'listPublishedPosts'))
  })

  it('the documented matrix: Bluesky and the Mastodon family only', () => {
    expect(providersSupportingImport()).toEqual(['bluesky', 'mastodon', 'gotosocial', 'akkoma', 'friendica'])
  })

  it('Threads and X implement it upstream but are not enabled, so they get no import; MuAPI platforms never do', () => {
    expect(defines(adapter('threads'), 'listPublishedPosts')).toBe(true)
    expect(defines(adapter('x'), 'listPublishedPosts')).toBe(true)
    for (const id of ['threads', 'x', ...Object.keys(CHANNEL_PLATFORMS).map((p) => `muapi-${p}`)]) {
      expect(providerSupportsImport(id)).toBe(false)
    }
    expect(isMuapiChannelIdentifier('muapi-threads')).toBe(true)
  })

  it('never answers yes for prototype keys or non-strings, and is frozen', () => {
    for (const id of ['__proto__', 'constructor', 'hasOwnProperty', '', undefined, null, 5, {}]) expect(providerSupportsImport(id)).toBe(false)
    expect(Object.isFrozen(PROVIDER_IMPORT_CAPABILITIES)).toBe(true)
  })

  it('the upstream on-connect import stays closed', () => {
    expect(IMPORT_ON_CONNECT_ENABLED).toBe(false)
  })
})

describe('request limits', () => {
  const NOW = new Date('2026-12-28T12:00:00.000Z')
  it('default 30 days / 50, max 365 days / 50', () => {
    expect(IMPORT_MAX_WINDOW_DAYS).toBe(365)
    expect(IMPORT_MAX_LIMIT).toBe(50)
    const r = resolveImportWindow({}, NOW)
    expect(r.ok && r.window.limit).toBe(50)
    expect(r.ok && NOW.getTime() - r.window.from.getTime()).toBe(30 * 24 * 3600 * 1000)
    expect(resolveImportWindow({ from: '2025-01-01T00:00:00Z', to: '2026-12-01T00:00:00Z' }, NOW)).toMatchObject({ ok: false, code: 'window_too_long' })
    expect(resolveImportWindow({ limit: 51 }, NOW)).toMatchObject({ ok: false, code: 'limit_invalid' })
    expect(resolveImportWindow({ to: '2027-06-01T00:00:00Z' }, NOW)).toMatchObject({ ok: false, code: 'window_future' })
  })
  it('hashtags', () => {
    expect(hashtagsOf('a #One #one #Two https://x.test/#frag')).toEqual(['one', 'two'])
  })
})
