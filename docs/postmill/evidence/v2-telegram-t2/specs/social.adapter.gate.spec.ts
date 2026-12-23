import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllCredentials,
  NativePublishNotApprovedError,
  runWithApprovedNativePublish,
  setSocialFetchPorts,
  type ApprovedNativePublishContext,
} from '@postmill-ai/provider-kernel';
import { TelegramProvider } from './social.adapter';
import { TelegramSecurityError } from './security';
import { resetTelegramUpdateReaders } from './update-reader';
import { TelegramCommsAdapter } from './comms.adapter';
import { FAKE_TOKEN } from './security.fixtures';

// SmartSocial (patch 0021): Telegram is a native provider. Every outward write fails closed unless it runs inside the approved
// Publish Now context that only SmartVideoNativePublishService opens. These tests do NOT use allowWritesForThisTest(): they prove the
// refusals. No request is ever made (the bot is a spy that must stay unused).

const INTEGRATION = { id: 'int-1', organizationId: 'org-1', internalId: '-1001234567890', name: 'Chan', profile: 'chan' } as any;
const INFO = { client_id: FAKE_TOKEN } as any;
const POST = [{ id: 'p1', message: 'hello', media: [] }] as any;
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');

const ctx = (over: Partial<ApprovedNativePublishContext> = {}): ApprovedNativePublishContext => ({
  operation: 'post',
  provider: 'telegram',
  postId: 'post-1',
  integrationId: 'int-1',
  approvalId: 'appr-1',
  progress: { stage: 'prepare' },
  ...over,
});

const makeProvider = () => {
  const bot = {
    sendMessage: vi.fn(async () => ({ message_id: 77 })),
    sendPhoto: vi.fn(),
    sendVideo: vi.fn(),
    sendDocument: vi.fn(),
    sendMediaGroup: vi.fn(),
    deleteMessage: vi.fn(),
    getMe: vi.fn(),
    getChatMember: vi.fn(),
  };
  const provider = new TelegramProvider();
  (provider as any).createBot = vi.fn(() => bot);
  return { provider, bot };
};
const noRequest = (bot: Record<string, ReturnType<typeof vi.fn>>) => {
  for (const [name, fn] of Object.entries(bot)) expect(fn, name).not.toHaveBeenCalled();
};

beforeEach(() => {
  resetTelegramUpdateReaders();
  clearAllCredentials();
  setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
});

describe('Telegram writes need the approved Publish Now context', () => {
  it('post: refused without a context, nothing is requested', async () => {
    const { provider, bot } = makeProvider();
    await expect(provider.post('chan', '-1001234567890', POST, INTEGRATION, INFO)).rejects.toBeInstanceOf(NativePublishNotApprovedError);
    noRequest(bot);
  });

  it('post: refused inside a context for another operation or another provider', async () => {
    const { provider, bot } = makeProvider();
    for (const c of [ctx({ operation: 'reply' }), ctx({ provider: 'bluesky' })]) {
      await expect(
        runWithApprovedNativePublish(c, () => provider.post('chan', '-1001234567890', POST, INTEGRATION, INFO))
      ).rejects.toBeInstanceOf(NativePublishNotApprovedError);
    }
    noRequest(bot);
  });

  it('post: refused when the approval was given for another account', async () => {
    const { provider, bot } = makeProvider();
    await expect(
      runWithApprovedNativePublish(ctx({ integrationId: 'int-OTHER' }), () => provider.post('chan', '-1001234567890', POST, INTEGRATION, INFO))
    ).rejects.toMatchObject({ securityCode: 'telegram_approval_wrong_integration' });
    noRequest(bot);
  });

  it('post and reply: a call that names no account is refused even inside a context (the approval must name the account)', async () => {
    const { provider, bot } = makeProvider();
    await expect(
      runWithApprovedNativePublish(ctx(), () => provider.post('chan', '-1001234567890', POST, undefined as any, INFO))
    ).rejects.toMatchObject({ securityCode: 'telegram_approval_wrong_integration' });
    await expect(
      runWithApprovedNativePublish(ctx({ operation: 'reply', targetId: '501', textHash: sha('x') }), () =>
        provider.replyToComment('chan', '-1001234567890', '42', '501', 'x', undefined as any, INFO)
      )
    ).rejects.toMatchObject({ securityCode: 'telegram_reply_not_approved' });
    noRequest(bot);
  });

  it('post: inside the approved context it sends exactly one message and marks the write stage', async () => {
    const { provider, bot } = makeProvider();
    const c = ctx();
    const out = await runWithApprovedNativePublish(c, () => provider.post('chan', '-1001234567890', POST, INTEGRATION, INFO));
    expect(bot.sendMessage).toHaveBeenCalledTimes(1);
    expect(out[0].postId).toBe('77');
    expect(c.progress?.stage).toBe('write');
  });

  it('post: a refusal before the first request leaves the stage at prepare (safe to retry with a new approval)', async () => {
    const { provider, bot } = makeProvider();
    const c = ctx();
    await expect(
      runWithApprovedNativePublish(c, () =>
        provider.post('chan', '-1001234567890', [{ id: 'p1', message: 'x'.repeat(5000), media: [] }] as any, INTEGRATION, INFO)
      )
    ).rejects.toMatchObject({ securityCode: 'telegram_text_too_long' });
    expect(c.progress?.stage).toBe('prepare');
    noRequest(bot);
  });

  it('comment (a follow-up message): always refused, even inside a post or reply context', async () => {
    const { provider, bot } = makeProvider();
    const call = () => provider.comment('chan', '77', undefined, '-1001234567890', POST, INTEGRATION, INFO);
    await expect(call()).rejects.toBeInstanceOf(NativePublishNotApprovedError);
    for (const c of [ctx(), ctx({ operation: 'reply', targetId: '77', textHash: sha('hello') })]) {
      await expect(runWithApprovedNativePublish(c, call)).rejects.toBeInstanceOf(NativePublishNotApprovedError);
    }
    noRequest(bot);
  });

  it('deletePost (remote delete): always refused, even inside a post context', async () => {
    const { provider, bot } = makeProvider();
    const call = () => provider.deletePost('chan', '-1001234567890', { releaseId: '77' } as any, INTEGRATION, INFO);
    await expect(call()).rejects.toBeInstanceOf(NativePublishNotApprovedError);
    await expect(runWithApprovedNativePublish(ctx(), call)).rejects.toBeInstanceOf(NativePublishNotApprovedError);
    noRequest(bot);
  });

  describe('replyToComment', () => {
    const reply = (provider: TelegramProvider, parent = '501', text = 'Thanks!') =>
      provider.replyToComment('chan', '-1001234567890', '42', parent, text, INTEGRATION, INFO);
    const approved = (over: Partial<ApprovedNativePublishContext> = {}) =>
      ctx({ operation: 'reply', postId: 'reply:c1', targetId: '501', textHash: sha('Thanks!'), ...over });

    it('refused without a context', async () => {
      const { provider, bot } = makeProvider();
      await expect(reply(provider)).rejects.toBeInstanceOf(NativePublishNotApprovedError);
      noRequest(bot);
    });

    it('refused inside a post context (a post approval is not a reply approval)', async () => {
      const { provider, bot } = makeProvider();
      await expect(runWithApprovedNativePublish(ctx(), () => reply(provider))).rejects.toBeInstanceOf(NativePublishNotApprovedError);
      noRequest(bot);
    });

    it('refused when the reply text is not the approved text', async () => {
      const { provider, bot } = makeProvider();
      await expect(runWithApprovedNativePublish(approved(), () => reply(provider, '501', 'Thanks! Also buy my stuff'))).rejects.toMatchObject({
        securityCode: 'telegram_reply_not_approved',
      });
      noRequest(bot);
    });

    it('refused when the target message is not the approved target', async () => {
      const { provider, bot } = makeProvider();
      await expect(runWithApprovedNativePublish(approved(), () => reply(provider, '502'))).rejects.toMatchObject({
        securityCode: 'telegram_reply_not_approved',
      });
      noRequest(bot);
    });

    it('refused when the context carries no target or no text hash', async () => {
      const { provider, bot } = makeProvider();
      for (const c of [approved({ targetId: undefined }), approved({ textHash: undefined })]) {
        await expect(runWithApprovedNativePublish(c, () => reply(provider))).rejects.toMatchObject({ securityCode: 'telegram_reply_not_approved' });
      }
      noRequest(bot);
    });

    it('refused when the approval was given for another account', async () => {
      const { provider, bot } = makeProvider();
      await expect(runWithApprovedNativePublish(approved({ integrationId: 'int-OTHER' }), () => reply(provider))).rejects.toBeInstanceOf(
        TelegramSecurityError
      );
      noRequest(bot);
    });

    it('sends exactly one reply to the approved target with the approved text, and marks the write stage', async () => {
      const { provider, bot } = makeProvider();
      const c = approved();
      const out = await runWithApprovedNativePublish(c, () => reply(provider));
      expect(bot.sendMessage).toHaveBeenCalledTimes(1);
      expect((bot.sendMessage.mock.calls[0] as unknown[])[1]).toBe('Thanks!');
      expect((bot.sendMessage.mock.calls[0] as unknown[])[2]).toMatchObject({ reply_to_message_id: 501 });
      expect(out.platformCommentId).toBe('77');
      expect(c.progress?.stage).toBe('write');
    });
  });

  it('no like: the capability stays off and the provider has no like method', () => {
    const provider = new TelegramProvider() as any;
    expect(provider.commentsCapabilities).toMatchObject({ read: true, reply: true, like: false });
    expect(provider.likeComment).toBeUndefined();
    expect(provider.autoRepostPost).toBeUndefined();
    expect(provider.autoPlugPost).toBeUndefined();
  });

  it('no schedule, import, autopost or webhook path can write: those callers run outside any context, so every write is refused', async () => {
    const { provider, bot } = makeProvider();
    // A timer, a queue consumer and a request that did not go through the service all run in an async chain with no store.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const results = await Promise.allSettled([
      provider.post('chan', '-1001234567890', POST, INTEGRATION, INFO),
      provider.comment('chan', '77', undefined, '-1001234567890', POST, INTEGRATION, INFO),
      provider.replyToComment('chan', '-1001234567890', '42', '501', 'x', INTEGRATION, INFO),
      provider.deletePost('chan', '-1001234567890', { releaseId: '77' } as any, INTEGRATION, INFO),
    ]);
    for (const r of results) expect(r.status).toBe('rejected');
    noRequest(bot);
  });
});

describe('comms is off: the separate chat bot registers no webhook and sends no direct message', () => {
  it('registerWebhook and sendDirectMessage fail before any request', async () => {
    const fetch = vi.fn();
    const adapter = new TelegramCommsAdapter({ credentials: { botToken: FAKE_TOKEN, webhookSecret: 's' }, fetch } as any);
    await expect(adapter.registerWebhook('https://x.example/hook', 's')).rejects.toMatchObject({ securityCode: 'telegram_comms_disabled' });
    await expect(adapter.sendDirectMessage({ externalUserId: '1', text: 'x' } as any)).rejects.toMatchObject({ securityCode: 'telegram_comms_disabled' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('checkValidity (runs before an approval is requested)', () => {
  it('accepts a normal post and refuses what the hardened adapter would refuse, without any request', async () => {
    const { provider, bot } = makeProvider();
    expect(await provider.checkValidity([[{ path: 'https://cdn.example.com/a.png' }]], {}, [])).toBe(true);
    expect(await provider.checkValidity([[]], {}, [])).toBe(true);
    expect(await provider.checkValidity([[{ path: 'http://cdn.example.com/a.png' }]], {}, [])).toMatch(/https/i);
    expect(await provider.checkValidity([Array.from({ length: 11 }, (_, i) => ({ path: `https://cdn.example.com/${i}.png` }))], {}, [])).toMatch(/at most 10/);
    expect(
      await provider.checkValidity([[{ path: 'https://cdn.example.com/a.png' }, { path: 'https://cdn.example.com/b.pdf' }]], {}, [])
    ).toMatch(/cannot mix documents/);
    noRequest(bot);
  });
  it('the text limit is 4096 for text and 1024 for a caption', () => {
    const provider = new TelegramProvider();
    expect(provider.approvalTextLimit(0)).toBe(4096);
    expect(provider.approvalTextLimit(1)).toBe(1024);
  });
});
