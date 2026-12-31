// Patch 0021: a reply on a native provider is an outward message. The comments service refuses it unless it runs inside the approved
// reply context that SmartVideoNativePublishService opens; the agent tools, the comments controller and the auto-reply path all land
// here, so they are all refused for Telegram. The service is built by prototype with stubs: nothing here touches a network or a database.
import { describe, it, expect, vi } from 'vitest';
vi.mock('bcrypt', () => ({ hashSync: vi.fn(), compareSync: vi.fn() }));
import { runWithApprovedNativePublish } from '@postmill-ai/provider-kernel';
import { SocialCommentsService } from './social.comments.service';

const SENTINEL = new Error('past-the-guard');
const build = (providerIdentifier: string) => {
  const provider: any = { identifier: providerIdentifier, replyToComment: vi.fn(), commentsCapabilities: { reply: true } };
  const svc = Object.create(SocialCommentsService.prototype) as any;
  svc._socialCommentsRepository = { getCommentById: async () => ({ id: 'c1', postId: 'p1', platformCommentId: '501' }) };
  svc._postsService = {
    getPostById: async () => ({ id: 'p1', releaseId: '900', integration: { id: 'int-1', providerIdentifier, providerVersion: 'v1', organizationId: 'org-1', commentsRefreshNeeded: false } }),
  };
  svc._integrationManager = { getSocialIntegrationUnchecked: () => provider, requireClientInformation: async () => undefined };
  svc.refreshTokenIfExpired = async () => { throw SENTINEL; };
  return { svc, provider };
};
const status = (p: Promise<unknown>) => p.then(() => 200, (e: any) => (e === SENTINEL ? 'passed-guard' : e?.getStatus?.() ?? e?.message));
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: any) => e?.getResponse?.()?.code ?? e?.message);
const approvedReply = { operation: 'reply' as const, provider: 'telegram', postId: 'reply:c1', integrationId: 'int-1', approvalId: 'a1', progress: { stage: 'prepare' as const } };

describe('native providers: replies need the approved context', () => {
  it('replyToComment on Telegram is refused (403 native_reply_needs_approval) before any token refresh or provider call', async () => {
    const { svc, provider } = build('telegram');
    const call = svc.replyToComment('org-1', 'u1', 'p1', 'c1', 'hello');
    expect(await status(call)).toBe(403);
    expect(await code(svc.replyToComment('org-1', 'u1', 'p1', 'c1', 'hello'))).toBe('native_reply_needs_approval');
    expect(provider.replyToComment).not.toHaveBeenCalled();
  });

  it('inside the approved reply context the guard lets replyToComment through (the next step, token refresh, is reached)', async () => {
    const { svc } = build('telegram');
    expect(await runWithApprovedNativePublish(approvedReply as any, () => status(svc.replyToComment('org-1', 'u1', 'p1', 'c1', 'hello')))).toBe('passed-guard');
  });

  it('a POST approval context does not open a reply', async () => {
    const { svc } = build('telegram');
    expect(await runWithApprovedNativePublish({ ...approvedReply, operation: 'post' } as any, () => status(svc.replyToComment('org-1', 'u1', 'p1', 'c1', 'x')))).toBe(403);
  });

  it('replyToPost (a root comment / the auto-reply path) is always refused for Telegram, even inside an approved reply context', async () => {
    const { svc, provider } = build('telegram');
    expect(await status(svc.replyToPost('org-1', 'u1', 'p1', 'hello'))).toBe(403);
    expect(await runWithApprovedNativePublish(approvedReply as any, () => status(svc.replyToPost('org-1', 'u1', 'p1', 'hello')))).toBe(403);
    expect(provider.replyToComment).not.toHaveBeenCalled();
  });

  it('the agent-facing reply capability says no for Telegram (the agent can never reply); other providers keep theirs', async () => {
    const tg = build('telegram');
    tg.svc._integrationManager.getSocialProviderName = () => 'Telegram';
    expect(await tg.svc.getCommentReplyCapability('org-1', 'p1')).toMatchObject({ canReply: false });
    const other = build('mastodon');
    other.svc._integrationManager.getSocialProviderName = () => 'Mastodon';
    expect(await other.svc.getCommentReplyCapability('org-1', 'p1')).toMatchObject({ canReply: true });
  });

  it('a non-native provider is not affected by the guard', async () => {
    const { svc } = build('mastodon');
    expect(await status(svc.replyToComment('org-1', 'u1', 'p1', 'c1', 'hello'))).toBe('passed-guard');
  });
});
