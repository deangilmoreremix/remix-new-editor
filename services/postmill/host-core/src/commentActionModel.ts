/**
 * What the approval dialog says for a REPLY or a LIKE on one comment of a native channel (PORT-FIX-02 phase 2a, patch 0071).
 * Pure text, no React, shared by both hosts so they cannot say different things. The summary comes from `buildNativeActionContent`
 * (the host rebuilds the content itself, never from the server's words), so everything shown here is what the approval signs.
 */
import { shortHash } from './dialogModel'
import type { NativeActionSummary } from '../../muapi/src/publish/nativeActionContent'

export type CommentActionSummary = Pick<NativeActionSummary, 'kind' | 'providerLabel' | 'integrationId' | 'accountName' | 'accountHandle' | 'postId' | 'targetId' | 'text' | 'like' | 'contentHash'>

/** "Reply on Mastodon", "Like on Bluesky" or "Remove like on Bluesky". */
export const commentActionButtonLabel = (s: Pick<CommentActionSummary, 'kind' | 'providerLabel' | 'like'>): string =>
  s.kind === 'reply' ? `Send reply on ${s.providerLabel}` : s.like === false ? `Remove like on ${s.providerLabel}` : `Like on ${s.providerLabel}`

/** The question the dialog asks. */
export const commentActionTitle = (s: Pick<CommentActionSummary, 'kind' | 'providerLabel' | 'like'>): string => `${commentActionButtonLabel(s)}?`

/** One short paragraph: what happens, once, and what does not. */
export const commentActionIntro = (s: Pick<CommentActionSummary, 'kind' | 'providerLabel' | 'like'>): string =>
  s.kind === 'reply'
    ? `This sends this one reply, as you, from your connected ${s.providerLabel} account right now. It cannot be unsent from here. Nothing else is posted or replied to.`
    : s.like === false
      ? `This removes your like from this one comment on ${s.providerLabel} right now. Nothing else changes.`
      : `This likes this one comment from your connected ${s.providerLabel} account right now. Nothing else changes.`

/** Rows for the "exactly what you are approving" list: the account, the comment, the exact text (reply) and the fingerprint. */
export function commentActionFacts(s: CommentActionSummary): Array<{ label: string; value: string }> {
  const account = s.accountName ? `${s.accountName}${s.accountHandle ? ` (${s.accountHandle})` : ''}` : s.accountHandle || `account ${s.integrationId}`
  return [
    { label: 'Where', value: `${s.providerLabel} - ${account}` },
    { label: 'Action', value: s.kind === 'reply' ? 'Send this one reply (once)' : s.like === false ? 'Remove your like from this one comment (once)' : 'Like this one comment (once)' },
    { label: `${s.providerLabel} comment`, value: s.targetId },
    ...(s.kind === 'reply' ? [{ label: 'Your reply', value: s.text || '(empty)' }] : []),
    { label: 'SmartSocial post', value: s.postId },
    { label: 'Fingerprint', value: shortHash(s.contentHash) },
  ]
}
