// PORT-FIX-02 phase 2c: wording of the approved remote delete dialog. The facts list is what the person reads before approving.
import { describe, expect, it } from 'vitest'
import { buildNativeActionContent } from '../../muapi/src/publish/nativeActionContent'
import { nativeActionButtonLabel, nativeActionFacts, nativeActionReleaseUrl } from '../src/dialogModel'

const URI = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3kpublishedaa'
const build = (over: Record<string, unknown> = {}, display: Record<string, unknown> = { accountName: 'Alice', accountHandle: 'alice.bsky.social' }) => {
  const r = buildNativeActionContent('delete', { provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: URI, settings: { releaseURL: 'https://bsky.app/profile/alice/post/3kpublishedaa' }, ...over }, 'user_alice', display as never)
  if (r.ok === false) throw new Error(r.message)
  return r
}

describe('delete dialog wording', () => {
  it('the button names the platform, never a bare "Delete"', () => {
    expect(nativeActionButtonLabel(build().summary)).toBe('Delete from Bluesky')
    expect(nativeActionButtonLabel({ kind: 'delete', providerLabel: 'Telegram' })).toBe('Delete from Telegram')
  })
  it('lists the account, the remote post id, the link, the SmartSocial post and the fingerprint, in that order', () => {
    const b = build()
    const facts = nativeActionFacts(b.summary, b.content.kind === 'delete' ? b.content.settings : undefined)
    expect(facts.map((f) => f.label)).toEqual(['Where', 'Action', 'Bluesky post', 'Link', 'SmartSocial post', 'Fingerprint'])
    expect(facts[0].value).toBe('Bluesky - Alice (alice.bsky.social)')
    expect(facts[1].value).toMatch(/Permanently delete this one post from Bluesky \(once\)/)
    expect(facts[2].value).toBe(URI)
    expect(facts[3].value).toBe('https://bsky.app/profile/alice/post/3kpublishedaa')
    expect(facts[4].value).toBe('post_1')
    expect(facts[5].value).toMatch(/^[0-9a-f]{8}\.\.\.[0-9a-f]{6}$/)
  })
  it('omits the link when the server stored none, and falls back to the account id without a name', () => {
    const b = build({ settings: {} }, {})
    const facts = nativeActionFacts(b.summary, b.content.kind === 'delete' ? b.content.settings : undefined)
    expect(facts.map((f) => f.label)).not.toContain('Link')
    expect(facts[0].value).toBe('Bluesky - account int_1')
  })
  it('only ever shows an https link without credentials', () => {
    for (const bad of ['http://x.example/p', 'javascript:alert(1)', 'ftp://x.example', 'https://u:p@x.example/p', '', 'not a url', 5, null, undefined]) {
      expect(nativeActionReleaseUrl(JSON.stringify({ releaseURL: bad }))).toBeNull()
    }
    expect(nativeActionReleaseUrl('not json')).toBeNull()
    expect(nativeActionReleaseUrl(undefined)).toBeNull()
    expect(nativeActionReleaseUrl(JSON.stringify({ releaseURL: `https://x.example/${'a'.repeat(2000)}` }))).toBeNull()
    expect(nativeActionReleaseUrl('{"releaseURL":"https://x.example/p"}')).toBe('https://x.example/p')
  })
})
