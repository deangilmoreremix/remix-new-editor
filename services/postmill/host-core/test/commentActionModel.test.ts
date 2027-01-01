import { describe, expect, it } from 'vitest'
import { buildNativeActionContent } from '../../muapi/src/publish/nativeActionContent'
import { commentActionButtonLabel, commentActionFacts, commentActionIntro, commentActionTitle } from '../src/commentActionModel'

const base = { provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3kabcdefghij2', settings: '{}' }
const built = (kind: 'reply' | 'like', extra: Record<string, unknown>) => {
  const b = buildNativeActionContent(kind, { ...base, ...extra }, 'user_a', { accountName: 'Alice', accountHandle: 'alice.bsky.social' })
  if (!b.ok) throw new Error(b.message)
  return b.summary
}

describe('comment action dialog model', () => {
  it('reply: button, title, intro and facts name the account, the comment and the exact text', () => {
    const s = built('reply', { text: 'Thank you!\nSee you soon.' })
    expect(commentActionButtonLabel(s)).toBe('Send reply on Bluesky')
    expect(commentActionTitle(s)).toBe('Send reply on Bluesky?')
    expect(commentActionIntro(s)).toMatch(/this one reply/)
    const facts = commentActionFacts(s)
    expect(facts.find((f) => f.label === 'Where')?.value).toBe('Bluesky - Alice (alice.bsky.social)')
    expect(facts.find((f) => f.label === 'Your reply')?.value).toBe('Thank you!\nSee you soon.')
    expect(facts.find((f) => f.label === 'Bluesky comment')?.value).toBe(base.targetId)
    expect(facts.find((f) => f.label === 'Fingerprint')?.value).toContain('...')
  })
  it('like and unlike have their own wording and no reply row', () => {
    expect(commentActionButtonLabel(built('like', { like: true }))).toBe('Like on Bluesky')
    expect(commentActionButtonLabel(built('like', { like: false }))).toBe('Remove like on Bluesky')
    expect(commentActionFacts(built('like', { like: true })).some((f) => f.label === 'Your reply')).toBe(false)
    expect(commentActionIntro(built('like', { like: false }))).toMatch(/removes your like/)
  })
})
