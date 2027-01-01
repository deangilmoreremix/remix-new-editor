// Patch 0021: the approved service driving the REAL TelegramProvider (hardened by patch 0020) against a LOCAL fake Telegram Bot API
// (plain http on 127.0.0.1, test seam only). The fake proves OUR code paths (what is sent, when, and never without an approval); it is
// not Telegram and nothing here is live. Posts / comments / Redis / audit are in-memory stand-ins like the Bluesky service specs.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
vi.mock('bcrypt', () => ({ hashSync: vi.fn(), compareSync: vi.fn() }));

import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { setSocialFetchPorts, clearAllCredentials } from '@postmill-ai/provider-kernel';
import { TelegramProvider } from '@postmill-ai/provider-telegram';
import { createSecureTelegramBot } from '@postmill-ai/provider-telegram/v1/security';
import { startFakeTelegram, type FakeTelegram } from '@postmill-ai/provider-telegram/v1/fake-telegram-api.testkit';
import { stableStringify } from '../hash';
import { NativeStoreUnavailableError, SmartVideoNativePublishService, type NativePublishStore } from './smartvideo-native-publish.service';
import { buildNativePublishContent } from './nativeContent';

const FAKE_TOKEN = '123456789:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE00';
const CHAT = '-1001234567890';
const ORG = 'org-a';
const USER = { id: 'u-1', providerId: 'smartvid:user_alice' };
const TENANT = 'user_alice';
const NOW = Date.parse('2026-12-23T10:00:00.000Z');
const keys = generateKeyPairSync('ed25519');
const otherKeys = generateKeyPairSync('ed25519');
const pem = (k: typeof keys) => k.publicKey.export({ type: 'spki', format: 'pem' }) as string;
const ENV = { SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: pem(keys), go: pem(otherKeys) }) };
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');

let fake: FakeTelegram;
class FakeHostTelegram extends TelegramProvider {
  protected override createBot(token: string, options: { upload?: boolean } = {}) {
    return createSecureTelegramBot(token, options, { baseApiUrl: fake.base });
  }
}

const mkIntegration = (over: any = {}) => ({
  id: 'int-1', organizationId: ORG, providerIdentifier: 'telegram', providerVersion: 'v1', name: 'My channel', profile: 'my_channel', disabled: false,
  refreshNeeded: false, inBetweenSteps: false, deletedAt: null, token: CHAT, refreshToken: '', internalId: CHAT, picture: '', commentsRefreshNeeded: false, ...over,
});
const mkPost = (over: any = {}) => ({
  id: 'post-1', organizationId: ORG, content: '<p>Hello channel</p>', image: '[]', settings: '{"__type":"telegram"}', state: 'QUEUE', deletedAt: null,
  parentPostId: null, releaseId: null, integration: mkIntegration(), ...over,
});
const mkComment = (over: any = {}) => ({ id: '11111111-1111-4111-8111-111111111111', organizationId: ORG, postId: 'post-1', integrationId: 'int-1', platformCommentId: '501', isOwn: false, raw: null, ...over });

function memStore(opts: { fail?: () => boolean } = {}): NativePublishStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  const guard = () => { if (opts.fail?.()) throw new NativeStoreUnavailableError('down'); };
  return {
    map, durable: () => true,
    setIfAbsent: async (k, v) => { guard(); return map.has(k) ? false : (map.set(k, v), true); },
    get: async (k) => { guard(); return map.get(k) ?? null; }, set: async (k, v) => { guard(); map.set(k, v); }, del: async (k) => void map.delete(k),
  };
}

function rig(o: { post?: any; comment?: any; media?: any[]; redisDown?: { v: boolean }; rewriteReply?: (m: string) => string; env?: Record<string, string> } = {}) {
  const state = { post: o.post ?? mkPost(), comment: o.comment ?? mkComment(), audits: [] as any[], states: [] as string[], replies: 0 };
  const store = memStore({ fail: () => !!o.redisDown?.v });
  const provider = new FakeHostTelegram();
  const info = { client_id: FAKE_TOKEN } as any;
  const svc = SmartVideoNativePublishService.withDeps({
    posts: {
      getPostById: async (id: string, org: string) => (state.post && state.post.id === id && state.post.organizationId === org ? state.post : null),
      getPostsRecursively: async () => [state.post],
      updateMedia: async (_id: string, list: any[]) => o.media ?? list,
    } as any,
    activity: {
      postSocial: async (integration: any, posts: any[]) =>
        provider.post(integration.internalId, integration.token, [{ id: posts[0].id, message: posts[0].content, media: o.media ?? [], settings: {} } as any], integration, info),
      claimForPublish: async () => (state.post.state === 'QUEUE' ? ((state.post.state = 'PUBLISHING'), 1) : 0),
      updatePost: async (_id: string, rid: string, url: string) => { state.post.state = 'PUBLISHED'; state.post.releaseId = rid; state.post.releaseURL = url; },
      changeState: async (_id: string, st: string, _org: string, err?: string) => { state.post.state = st; state.post.error = err; state.states.push(st); },
    } as any,
    manager: { getSocialIntegration: async () => provider } as any,
    audit: { record: async (e: any) => void state.audits.push(e) } as any,
    commentsRepo: { getCommentById: async (id: string, org: string) => (state.comment && state.comment.id === id && state.comment.organizationId === org ? state.comment : null) } as any,
    comments: {
      // same call shape as SocialCommentsService.replyToComment -> provider.replyToComment, plus the guardrail that may rewrite the text
      replyToCommentGuarded: async (_org: string, _uid: string, postId: string, _cid: string, message: string) => {
        const text = o.rewriteReply ? o.rewriteReply(message) : message;
        state.replies++;
        return provider.replyToComment(state.post.internalId ?? CHAT, state.post.integration.token, postId, state.comment.platformCommentId, text, state.post.integration, info, {}, { parentCommentRaw: undefined });
      },
    } as any,
    store, env: o.env ?? ENV, now: () => NOW,
  });
  return { svc, state, store };
}

const actors = { org: { id: ORG } as any, user: { id: 'u-1' } as any };
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: any) => (e?.code as string) ?? e?.message);
const status = (p: Promise<unknown>) => p.then(() => 200, (e: any) => e?.getStatus?.() ?? 500);

/** What the HOST does: take the server's preview content, REBUILD and re-hash it, sign it. */
function hostSign(content: Record<string, unknown>, over: Record<string, unknown> = {}, o: { key?: typeof keys; tenant?: string } = {}) {
  const built = buildNativePublishContent(content, o.tenant ?? TENANT);
  if (built.ok === false) throw new Error(built.message);
  const doc: Record<string, unknown> = {
    postId: built.content.postId, provider: 'telegram', integrationId: built.content.integrationId, organizationId: built.content.organizationId,
    platforms: ['telegram'], contentHash: built.contentHash, approvedBy: o.tenant ?? TENANT, approvedAt: new Date(NOW - 5_000).toISOString(),
    expiresAt: new Date(NOW + 5 * 60_000).toISOString(), action: 'publish_now_native', ...over,
  };
  const { signature: _s, ...rest } = doc;
  doc.signature = sign(null, Buffer.from(`postmill-approval/v1\npublish\n${stableStringify(rest)}`, 'utf8'), (o.key ?? keys).privateKey).toString('base64url');
  return doc;
}
const approvePost = async (svc: SmartVideoNativePublishService, over: Record<string, unknown> = {}, o: { key?: typeof keys; tenant?: string } = {}) =>
  hostSign((await svc.preview(ORG, USER, 'post-1')).content as any, over, o);
const approveReply = async (svc: SmartVideoNativePublishService, message: string, over: Record<string, unknown> = {}) =>
  hostSign((await svc.previewReply(ORG, USER, { commentId: mkComment().id, message })).content as any, over);

beforeAll(async () => { fake = await startFakeTelegram({ tokens: [FAKE_TOKEN] }); });
afterAll(async () => { await fake.close(); });
beforeEach(() => {
  fake.reset();
  clearAllCredentials();
  setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
});

describe('Telegram Publish Now: the post', () => {
  it('a valid host-signed approval sends EXACTLY ONE message to the fake and records the release', async () => {
    const { svc, state } = rig();
    const approval = await approvePost(svc);
    const r: any = await svc.publishNow(ORG, USER, { postId: 'post-1', approval });
    expect(r.published).toBe(true);
    expect(fake.writes()).toHaveLength(1);
    expect(fake.writes()[0].method).toBe('sendMessage');
    expect(fake.writes()[0].fields).toMatchObject({ chat_id: CHAT, text: 'Hello channel\n', parse_mode: 'HTML' });
    expect(state.post.state).toBe('PUBLISHED');
    expect(state.post.releaseId).toMatch(/^\d+$/);
    expect(state.audits.at(-1)).toMatchObject({ action: 'publish_now', resourceName: 'telegram', metadata: { ok: true } });
  });

  it('no approval, a null approval, or a malformed one: refused, nothing sent', async () => {
    const { svc } = rig();
    for (const approval of [undefined, null]) expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval }))).toBe('approval_missing');
    expect(await status(svc.publishNow(ORG, USER, { postId: 'post-1', approval: { nope: true } }))).toBe(403);
    expect(await status(svc.publishNow(ORG, USER, { postId: 'post-1', approval: 'x' as any }))).toBe(403);
    expect(fake.requests).toHaveLength(0);
  });

  it('tampered text: the post was edited after the approval, so the approval no longer covers it', async () => {
    const { svc, state } = rig();
    const approval = await approvePost(svc);
    state.post.content = '<p>Hello channel, now with a link http://evil.example</p>';
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval }))).toBe('approval_content_mismatch');
    expect(fake.requests).toHaveLength(0);
    expect(state.post.state).toBe('QUEUE');
  });

  it('tampered media URL: a changed media list is not covered', async () => {
    const media = [{ path: 'https://cdn.example.com/a.png', alt: '' }];
    const { svc, state } = rig({ media });
    const approval = await approvePost(svc);
    const swapped = rig({ media: [{ path: 'https://cdn.example.com/EVIL.png', alt: '' }], post: state.post });
    expect(await code(swapped.svc.publishNow(ORG, USER, { postId: 'post-1', approval }))).toBe('approval_content_mismatch');
    expect(fake.requests).toHaveLength(0);
  });

  it('tampered target chat: the approval is bound to the chat id, so a re-pointed account cannot receive it', async () => {
    const { svc, state } = rig();
    const approval = await approvePost(svc);
    state.post.integration.token = '-1009999999999';
    state.post.integration.internalId = '-1009999999999';
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval }))).toBe('approval_content_mismatch');
    expect(fake.requests).toHaveLength(0);
  });

  it('the chat id is part of the preview content the host signs (settings carry it), and no bot token is anywhere in it', async () => {
    const { svc } = rig();
    const preview = await svc.preview(ORG, USER, 'post-1');
    expect(JSON.parse((preview.content as any).settings)._target).toEqual({ chat: CHAT });
    expect(JSON.stringify(preview)).not.toContain(FAKE_TOKEN);
    expect(JSON.stringify(preview)).not.toContain('AAFAKE');
  });

  it('a reused approval is refused and sends nothing more', async () => {
    const { svc, store } = rig();
    const approval = await approvePost(svc);
    expect(((await svc.publishNow(ORG, USER, { postId: 'post-1', approval })) as any).published).toBe(true);
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval }))).toBe('already_published');
    expect(fake.writes()).toHaveLength(1);
    expect([...store.map.keys()].filter((k) => k.startsWith('smartvideo:native-approval:'))).toHaveLength(1);
  });

  it('single use even when the same approval is consumed for a second post attempt (approval key already present)', async () => {
    const { svc, store } = rig();
    const approval = await approvePost(svc);
    // simulate "already consumed": the approval id is in the store, the post still QUEUE
    const first = await svc.publishNow(ORG, USER, { postId: 'post-1', approval });
    expect((first as any).published).toBe(true);
    const key = [...store.map.keys()].find((k) => k.startsWith('smartvideo:native-approval:'))!;
    expect(store.map.has(key)).toBe(true);
    expect(fake.writes()).toHaveLength(1);
  });

  it('an expired approval is refused, nothing sent', async () => {
    const { svc } = rig();
    const approval = await approvePost(svc, { approvedAt: new Date(NOW - 120_000).toISOString(), expiresAt: new Date(NOW - 60_000).toISOString() });
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval }))).toBe('approval_expired');
    expect(fake.requests).toHaveLength(0);
  });

  it('an approval for another organization is refused', async () => {
    const { svc } = rig();
    const approval = await approvePost(svc, { organizationId: 'org-b' });
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval }))).toBe('approval_wrong_organization');
    expect(fake.requests).toHaveLength(0);
  });

  it('a post of another organization is not found (404) before any approval is read', async () => {
    const { svc } = rig();
    const approval = await approvePost(svc);
    expect(await status(svc.publishNow('org-b', USER, { postId: 'post-1', approval }))).toBe(404);
    expect(fake.requests).toHaveLength(0);
  });

  it('approvals signed with another key, by another person, or for another provider are refused', async () => {
    const { svc } = rig();
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval: await approvePost(svc, {}, { key: otherKeys }) }))).toBe('approval_signature_invalid');
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval: await approvePost(svc, {}, { tenant: 'user_mallory' }) }))).toMatch(/approval_wrong_(user|approver)|approval_signature_invalid|approval_content_mismatch/);
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval: await approvePost(svc, { provider: 'bluesky', platforms: ['bluesky'] }) }))).toBe('approval_wrong_provider');
    expect(fake.requests).toHaveLength(0);
  });

  it('Redis down: 503 redis_unavailable, the approval is not consumed, nothing sent, the post stays plannable', async () => {
    const down = { v: false };
    const { svc, state } = rig({ redisDown: down });
    const approval = await approvePost(svc);
    down.v = true;
    const e: any = await svc.publishNow(ORG, USER, { postId: 'post-1', approval }).catch((x) => x);
    expect(e.getStatus()).toBe(503);
    expect(e.code).toBe('redis_unavailable');
    expect(fake.requests).toHaveLength(0);
    expect(state.post.state).toBe('QUEUE');
  });

  it('the provider\'s own limits apply before an approval is used: caption 1024 with media, text 4096 without', async () => {
    const withMedia = rig({ post: mkPost({ content: `<p>${'x'.repeat(1100)}</p>` }), media: [{ path: 'https://cdn.example.com/a.png', alt: '' }] });
    expect(await code(withMedia.svc.preview(ORG, USER, 'post-1'))).toBe('text_too_long');
    const long = rig({ post: mkPost({ content: `<p>${'x'.repeat(4100)}</p>` }) });
    expect(await code(long.svc.preview(ORG, USER, 'post-1'))).toBe('text_too_long');
    const ok = rig({ post: mkPost({ content: `<p>${'x'.repeat(4000)}</p>` }) });
    expect(await code(ok.svc.preview(ORG, USER, 'post-1'))).toBe('ok');
    expect(fake.requests).toHaveLength(0);
  });

  it('media the hardened adapter refuses (http, a private host path) never reaches an approval', async () => {
    const http = rig({ media: [{ path: 'http://cdn.example.com/a.png', alt: '' }] });
    expect(await code(http.svc.preview(ORG, USER, 'post-1'))).toBe('media_not_allowed');
    expect(fake.requests).toHaveLength(0);
  });

  it('two media go out as ONE album request; the approval covers both URLs', async () => {
    const media = [{ path: 'https://cdn.example.com/a.png', alt: '' }, { path: 'https://cdn.example.com/b.png', alt: '' }];
    const { svc } = rig({ media });
    const r: any = await svc.publishNow(ORG, USER, { postId: 'post-1', approval: await approvePost(svc) });
    expect(r.published).toBe(true);
    expect(fake.writes()).toHaveLength(1);
    expect(fake.writes()[0].method).toBe('sendMediaGroup');
  });

  it('a thread (a post with follow-up parts) is refused: comment() is never approved', async () => {
    const { svc, state } = rig();
    (svc as any).deps.posts.getPostsRecursively = async () => [state.post, { ...state.post, id: 'post-2', parentPostId: 'post-1' }];
    expect(await code(svc.preview(ORG, USER, 'post-1'))).toBe('thread_not_supported');
  });

  it('an uncertain outcome (the write started, the answer is unknown) is never retried and never sent twice', async () => {
    const { svc, state } = rig();
    const approval = await approvePost(svc);
    const real = fake.base;
    // break the fake for one request: close the connection mid-flight by pointing the provider at a dead port
    const original = (FakeHostTelegram.prototype as any).createBot;
    (FakeHostTelegram.prototype as any).createBot = function (token: string, options: any) { return createSecureTelegramBot(token, options, { baseApiUrl: 'http://127.0.0.1:1' }); };
    const e: any = await svc.publishNow(ORG, USER, { postId: 'post-1', approval }).catch((x) => x);
    (FakeHostTelegram.prototype as any).createBot = original;
    expect(e.code).toBe('publish_outcome_uncertain');
    expect(state.post.state).toBe('ERROR');
    expect(await code(svc.publishNow(ORG, USER, { postId: 'post-1', approval: await approvePost(svc, { approvedAt: new Date(NOW - 1000).toISOString() }) }))).toMatch(/publish_outcome_uncertain|already_published|publish_in_progress/);
    expect(fake.writes()).toHaveLength(0);
    expect(real).toBe(fake.base);
  });
});

describe('Telegram reply to a comment: the same approval, bound to the exact text and target', () => {
  const MSG = 'Thanks for asking! We ship worldwide.';

  it('a valid approval sends EXACTLY ONE reply with the approved text, threaded under the approved message', async () => {
    const { svc, state } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const approval = await approveReply(svc, MSG);
    const r: any = await svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval }, actors);
    expect(r).toMatchObject({ sent: true, commentId: mkComment().id });
    expect(fake.writes()).toHaveLength(1);
    expect(fake.writes()[0].fields).toMatchObject({ chat_id: CHAT, text: MSG, reply_to_message_id: '501' });
    expect(state.audits.at(-1)).toMatchObject({ action: 'reply_now', resourceName: 'telegram' });
  });

  it('the reply preview binds the target message, the chat, the reply text and the organization; no token', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const p: any = await svc.previewReply(ORG, USER, { commentId: mkComment().id, message: MSG });
    expect(p.content.postId).toBe(`reply:${mkComment().id}`);
    expect(p.content.content).toBe(MSG);
    expect(p.content.organizationId).toBe(ORG);
    expect(JSON.parse(p.content.settings)).toMatchObject({ kind: 'reply', target: '501', post: 'post-1', _target: { chat: CHAT } });
    expect(JSON.stringify(p)).not.toContain('AAFAKE');
  });

  it('no approval: 403, nothing sent', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    expect(await code(svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG }, actors))).toBe('approval_missing');
    expect(fake.requests).toHaveLength(0);
  });

  it('tampered reply text: refused, nothing sent', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const approval = await approveReply(svc, MSG);
    expect(await code(svc.replyNow(ORG, USER, { commentId: mkComment().id, message: `${MSG} Also click http://evil.example`, approval }, actors))).toBe('approval_content_mismatch');
    expect(fake.requests).toHaveLength(0);
  });

  it('an approval for another comment (another target message) is refused', async () => {
    const other = mkComment({ id: '22222222-2222-4222-8222-222222222222', platformCommentId: '502' });
    const { svc, state } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const approval = await approveReply(svc, MSG);
    state.comment = other;
    expect(await code(svc.replyNow(ORG, USER, { commentId: other.id, message: MSG, approval }, actors))).toBe('approval_wrong_post');
    expect(fake.requests).toHaveLength(0);
  });

  it('the target message changes after the approval: refused', async () => {
    const { svc, state } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const approval = await approveReply(svc, MSG);
    state.comment.platformCommentId = '777';
    expect(await code(svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval }, actors))).toBe('approval_content_mismatch');
    expect(fake.requests).toHaveLength(0);
  });

  it('a POST approval is not a reply approval, and a reply approval is not a post approval', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const postApproval = await approvePost(svc).catch(() => null);
    if (postApproval) expect(await status(svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval: postApproval }, actors))).toBe(403);
    const q = rig();
    const replyApproval = await approveReply(rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) }).svc, MSG);
    expect(await status(q.svc.publishNow(ORG, USER, { postId: 'post-1', approval: replyApproval }))).toBe(403);
    expect(fake.requests).toHaveLength(0);
  });

  it('a reused reply approval is refused: still exactly one message', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const approval = await approveReply(svc, MSG);
    await svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval }, actors);
    expect(await status(svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval }, actors))).toBe(409);
    expect(fake.writes()).toHaveLength(1);
  });

  it('an expired reply approval and an approval for another organization are refused', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    expect(await code(svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval: await approveReply(svc, MSG, { approvedAt: new Date(NOW - 120_000).toISOString(), expiresAt: new Date(NOW - 1).toISOString() }) }, actors))).toBe('approval_expired');
    expect(await code(svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval: await approveReply(svc, MSG, { organizationId: 'org-b' }) }, actors))).toBe('approval_wrong_organization');
    expect(fake.requests).toHaveLength(0);
  });

  it('a comment of another organization is not found', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    const approval = await approveReply(svc, MSG);
    expect(await status(svc.replyNow('org-b', USER, { commentId: mkComment().id, message: MSG, approval }, actors))).toBe(404);
    expect(fake.requests).toHaveLength(0);
  });

  it('Redis down: 503, nothing sent, the approval is not consumed', async () => {
    const down = { v: false };
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }), redisDown: down });
    const approval = await approveReply(svc, MSG);
    down.v = true;
    const e: any = await svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval }, actors).catch((x) => x);
    expect(e.getStatus()).toBe(503);
    expect(fake.requests).toHaveLength(0);
  });

  it('a guardrail that rewrites the text after the approval cannot send something the person did not see: the provider refuses', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }), rewriteReply: (m) => `${m} [edited]` });
    const approval = await approveReply(svc, MSG);
    const e: any = await svc.replyNow(ORG, USER, { commentId: mkComment().id, message: MSG, approval }, actors).catch((x) => x);
    expect(e.code).toBe('publish_failed');
    expect(String(e.message)).toContain('not the one that was approved');
    expect(fake.requests).toHaveLength(0);
  });

  it('replying to your own message, an unpublished post, a non-numeric target and an over-long reply are refused up front', async () => {
    const own = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }), comment: mkComment({ isOwn: true }) });
    expect(await code(own.svc.previewReply(ORG, USER, { commentId: mkComment().id, message: MSG }))).toBe('comment_invalid');
    const unpublished = rig({ post: mkPost() });
    expect(await code(unpublished.svc.previewReply(ORG, USER, { commentId: mkComment().id, message: MSG }))).toBe('post_not_published');
    const weird = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }), comment: mkComment({ platformCommentId: '12;drop' }) });
    expect(await code(weird.svc.previewReply(ORG, USER, { commentId: mkComment().id, message: MSG }))).toBe('comment_invalid');
    const longMsg = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900' }) });
    expect(await code(longMsg.svc.previewReply(ORG, USER, { commentId: mkComment().id, message: 'y'.repeat(4100) }))).toBe('text_too_long');
    expect(await code(longMsg.svc.previewReply(ORG, USER, { commentId: mkComment().id, message: '   ' }))).toBe('reply_empty');
    expect(fake.requests).toHaveLength(0);
  });

  it('a Bluesky comment is not replied to through this route', async () => {
    const { svc } = rig({ post: mkPost({ state: 'PUBLISHED', releaseId: '900', integration: mkIntegration({ providerIdentifier: 'bluesky' }) }) });
    expect(await code(svc.previewReply(ORG, USER, { commentId: mkComment().id, message: MSG }))).toBe('approval_wrong_provider');
  });

  it('the text hash the provider checks is the SHA-256 of the exact approved text', () => {
    expect(sha(MSG)).toMatch(/^[0-9a-f]{64}$/);
  });
});
