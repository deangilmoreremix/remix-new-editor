import { describe, expect, it } from 'vitest'
import { isHumanPrincipal } from '../src/spend'
import { PROVIDER_CLASSIFICATION, enabledNativeProviderIds } from '../src/providerClassification'
import {
  MAX_NATIVE_MEDIA, NATIVE_APPROVAL_ACTION, buildNativePublishContent, canonicalSettings, computeNativeContentHash, findNativeScheduleMarkers, isHumanApprover,
  isNativePublishProvider, plainTextOf,
} from '../src/publish/nativeContent'

const raw = (over: Record<string, unknown> = {}) => ({
  provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hello <b>world</b></p>', media: [], settings: '{"__type":"bluesky"}', ...over,
})
const build = (over: Record<string, unknown> = {}, user = 'user_alice') => buildNativePublishContent(raw(over), user, { accountName: 'Alice', accountHandle: 'alice.bsky.social' })

describe('native publish content', () => {
  it('the native publish providers are exactly the classification table\'s enabled native set (patch 0022)', () => {
    for (const id of enabledNativeProviderIds()) expect(isNativePublishProvider(id), id).toBe(true)
    expect(isNativePublishProvider('bluesky')).toBe(true)
    expect(isNativePublishProvider('telegram')).toBe(true)
    for (const e of PROVIDER_CLASSIFICATION.filter((x) => x.verdict !== 'enabled')) expect(isNativePublishProvider(e.id), e.id).toBe(false)
    for (const p of ['muapi-youtube', '', undefined, null, 'constructor', '__proto__', 'hasOwnProperty']) expect(isNativePublishProvider(p)).toBe(false)
    expect(NATIVE_APPROVAL_ACTION).not.toBe('publish_now')
  })

  it('same inputs give the same hash; every approved field changes it', () => {
    const a = build()
    const b = build()
    if (!a.ok || !b.ok) throw new Error('build failed')
    expect(a.contentHash).toBe(b.contentHash)
    expect(a.contentHash).toMatch(/^[0-9a-f]{64}$/)
    const changes: Array<Record<string, unknown>> = [
      { content: '<p>Hello world!</p>' }, { organizationId: 'org_2' }, { integrationId: 'int_2' }, { postId: 'post_2' },
      { media: [{ path: 'https://cdn.example.com/a.png', alt: '' }] }, { settings: '{"__type":"bluesky","x":1}' },
    ]
    for (const c of changes) {
      const r = build(c)
      if (!r.ok) throw new Error('build failed')
      expect(r.contentHash, JSON.stringify(c)).not.toBe(a.contentHash)
    }
    const other = build({}, 'user_bob')
    if (!other.ok) throw new Error('x')
    expect(other.contentHash).not.toBe(a.contentHash)
  })

  it('display names are not hashed, and the summary shows plain text', () => {
    const a = buildNativePublishContent(raw(), 'user_alice', { accountName: 'A' })
    const b = buildNativePublishContent(raw(), 'user_alice', { accountName: 'B', accountHandle: 'h' })
    if (!a.ok || !b.ok) throw new Error('x')
    expect(a.contentHash).toBe(b.contentHash)
    expect(a.summary.text).toBe('Hello world')
  })

  it('settings key order does not matter', () => {
    expect(canonicalSettings('{"b":1,"a":{"d":1,"c":2}}')).toBe(canonicalSettings({ a: { c: 2, d: 1 }, b: 1 }))
    expect(canonicalSettings('{not json')).toBeNull()
    expect(canonicalSettings('[1]')).toBeNull()
    expect(canonicalSettings('')).toBe('{}')
  })

  it('the tenant is always the authenticated user, never a field of the request', () => {
    const r = buildNativePublishContent({ ...raw(), tenantId: 'user_mallory' }, 'user_alice')
    if (!r.ok) throw new Error('x')
    expect(r.content.tenantId).toBe('user_alice')
  })

  it('refuses automated principals', () => {
    for (const u of ['agent:x', 'cron', 'scheduler:1', 'calendar', 'system', 'mcp:tool', '', '  ']) expect(build({}, u).ok, u).toBe(false)
  })

  it('isHumanApprover is the same rule as the MuAPI spend gate', () => {
    for (const v of ['user_1', 'agent:1', 'AGENT', 'cron-job', 'autopost', 'auto_x', 'botty', 'bot', 'service', 'anonymous', 'unknown:1', 'webhook', '', ' ', 1, null, undefined, 'postmill:x', 'automation', 'sdk', 'calendar-sync', 'u']) {
      expect(isHumanApprover(v), String(v)).toBe(isHumanPrincipal(v))
    }
  })

  it('refuses any schedule, calendar or automation field with a value', () => {
    for (const k of ['scheduledAt', 'publishAt', 'publishDate', 'calendar', 'autopost', 'recurring', 'cron', 'interval', 'postAt', 'scheduleDate']) {
      const r = build({ [k]: '2030-01-01T00:00:00Z' })
      expect(r.ok, k).toBe(false)
      if (!r.ok) expect(r.code).toBe('scheduled_publish_refused')
    }
    expect(findNativeScheduleMarkers({ a: { b: { runAt: 'x' } } })).toEqual(['$.a.b.runAt'])
    expect(findNativeScheduleMarkers({ schedule: '' })).toEqual([])
    expect(build({ settings: { __type: 'bluesky', scheduleAt: 'x' } }).ok).toBe(false)
    // settings as the JSON text Postmill stores
    for (const s of ['{"scheduledAt":"2030-01-01"}', '{"a":{"autopost":true}}', '{"cron":"* * * * *"}']) {
      const r = build({ settings: s })
      expect(r.ok, s).toBe(false)
      if (!r.ok) expect(r.code).toBe('scheduled_publish_refused')
    }
    expect(build({ settings: '{"__type":"bluesky","schedule":""}' }).ok).toBe(true)
  })

  it('validates the shape: provider, ids, media, size', () => {
    expect(build({ provider: 'peertube' }).ok).toBe(false)
    expect(build({ provider: 'muapi-bluesky' }).ok).toBe(false) // PORT-FIX-01: muapi-youtube (a planning channel the host publishes) is accepted by the builder; the server preview enforces media
    expect(build({ postId: '../x' }).ok).toBe(false)
    expect(build({ organizationId: '' }).ok).toBe(false)
    expect(build({ content: '' }).ok).toBe(false)
    expect(build({ content: 'x'.repeat(20_001) }).ok).toBe(false)
    expect(build({ media: [{ path: 'http://x.example/a.png' }] }).ok).toBe(false)
    expect(build({ media: [{ path: 'https://u:p@x.example/a.png' }] }).ok).toBe(false)
    expect(build({ media: [{ path: 'file:///etc/passwd' }] }).ok).toBe(false)
    // Telegram accepts one album of up to 10; Bluesky 4. Neither accepts one more than its own limit.
    const tgMedia = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `https://x.example/${i}.png` }))
    expect(build({ provider: 'telegram', media: tgMedia(10) }).ok).toBe(true)
    expect(build({ provider: 'telegram', media: tgMedia(11) }).ok).toBe(false)
    expect(build({ provider: 'bluesky', media: tgMedia(5) }).ok).toBe(false)
    expect(build({ media: Array.from({ length: MAX_NATIVE_MEDIA + 1 }, (_, i) => ({ path: `https://x.example/${i}.png` })) }).ok).toBe(false)
    expect(build({ content: '', media: [{ path: 'https://x.example/a.png', alt: 'a' }] }).ok).toBe(true)
    expect(buildNativePublishContent('nope', 'user_alice').ok).toBe(false)
  })

  it('plainTextOf strips tags and decodes entities', () => {
    expect(plainTextOf('<p>a &amp; b</p><p>c<br/>d</p>')).toBe('a & b\nc\nd')
  })

  it('computeNativeContentHash is stable for the same object', () => {
    const r = build()
    if (!r.ok) throw new Error('x')
    expect(computeNativeContentHash(r.content)).toBe(r.contentHash)
  })
})
