import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Organization } from '@prisma/client';
import { clearAllCredentials, setCredentials } from '@postmill-ai/provider-kernel';

const getBotId = vi.fn();
const getBotMe = vi.fn();
const getClientInformation = vi.fn();
const getQueuedCommentCursor = vi.fn();
const persistQueuedCommentReplies = vi.fn();
const runQueuedCommentExclusive = vi.fn();
// SmartSocial (patch 0021): the connect word is server-issued; the store is stubbed here (its own spec covers the real one).
const wordState = vi.hoisted(() => ({ active: true, down: false, consumed: 0, issued: 0 }));
vi.mock('@postmill-ai/nestjs-libraries/smartvideo/telegram/connect-word', async () => {
  class ConnectWordStoreUnavailableError extends Error {}
  return {
    ConnectWordStoreUnavailableError,
    issueTelegramConnectWord: async () => {
      if (wordState.down) throw new ConnectWordStoreUnavailableError('down');
      wordState.issued++;
      return { word: 'AAAAAAAAAAAAAAAA', expiresInSeconds: 600 };
    },
    isActiveTelegramConnectWord: async () => {
      if (wordState.down) throw new ConnectWordStoreUnavailableError('down');
      return wordState.active;
    },
    consumeTelegramConnectWord: async () => void wordState.consumed++,
  };
});
const tokenUsedElsewhere = vi.fn();

vi.mock('@postmill-ai/provider-telegram', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@postmill-ai/provider-telegram')>();
  return {
    ...actual,
    TelegramProvider: class {
      getBotId = getBotId;
      getBotMe = getBotMe;
    },
  };
});

vi.mock(
  '@postmill-ai/nestjs-libraries/database/prisma/integrations/integration.service',
  () => ({ IntegrationService: class {} })
);
vi.mock('@postmill-ai/nestjs-libraries/database/prisma/posts/posts.service', () => ({
  PostsService: class {},
}));
vi.mock(
  '@postmill-ai/nestjs-libraries/database/prisma/campaigns/campaigns.service',
  () => ({ CampaignsService: class {} })
);
vi.mock(
  '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/subscription.service',
  () => ({ SubscriptionService: class {} })
);

import { IntegrationsController } from './integrations.controller';

const org = { id: 'org-1' } as Organization;

describe('IntegrationsController.getUpdates', () => {
  let controller: IntegrationsController;

  beforeEach(() => {
    vi.clearAllMocks();
    clearAllCredentials();
    Object.assign(wordState, { active: true, down: false, consumed: 0, issued: 0 });
    tokenUsedElsewhere.mockResolvedValue(false);
    getBotMe.mockResolvedValue(undefined);
    getClientInformation.mockResolvedValue({ client_id: 'shared-bot' });
    getQueuedCommentCursor.mockResolvedValue(undefined);
    persistQueuedCommentReplies.mockResolvedValue(undefined);
    runQueuedCommentExclusive.mockImplementation(
      async (_provider: string, _info: unknown, task: () => unknown) => task()
    );
    controller = new IntegrationsController(
      { getClientInformation } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {
        getQueuedCommentCursor,
        persistQueuedCommentReplies,
        runQueuedCommentExclusive,
      } as any,
      undefined,
      { isTokenUsedByAnotherOrgChannel: tokenUsedElsewhere } as any
    );
  });

  it("returns a 409 with a stable code when the bot's webhook belongs to another org", async () => {
    getBotId.mockRejectedValue(
      new Error("ETELEGRAM: 409 Conflict: can't use getUpdates method while webhook is active")
    );

    const error = await controller
      .getUpdates({ word: 'ab12' } as any, org)
      .catch((err) => err);

    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toMatchObject({
      code: 'telegram_webhook_conflict',
    });
  });

  it('still degrades every other poll failure to an empty response', async () => {
    getBotId.mockRejectedValue(new Error('ETELEGRAM: 500 Internal Server Error'));

    await expect(
      controller.getUpdates({ word: 'ab12' } as any, org)
    ).resolves.toEqual({});
  });

  it('skips the connect poll while another replica holds the bot lease', async () => {
    runQueuedCommentExclusive.mockResolvedValueOnce(null);

    await expect(
      controller.getUpdates({ word: 'ab12' } as any, org)
    ).resolves.toEqual({});

    expect(runQueuedCommentExclusive).toHaveBeenCalledWith(
      'telegram',
      { client_id: 'shared-bot' },
      expect.any(Function),
      'shared-bot'
    );
    expect(getBotId).not.toHaveBeenCalled();
    expect(getQueuedCommentCursor).not.toHaveBeenCalled();
  });

  it('uses the warmed BYO bot token as the shared cursor and lease identity', async () => {
    getClientInformation.mockResolvedValue(undefined);
    setCredentials('org-1', 'telegram', { clientId: 'byo-bot' });
    getBotId.mockResolvedValue({});

    await controller.getUpdates({ word: 'ab12' } as any, org);

    expect(getQueuedCommentCursor).toHaveBeenCalledWith(
      'telegram',
      undefined,
      'byo-bot'
    );
    expect(runQueuedCommentExclusive).toHaveBeenCalledWith(
      'telegram',
      undefined,
      expect.any(Function),
      'byo-bot'
    );
    expect(getBotId).toHaveBeenCalled();
  });

  it('scopes env-bot connect replies to unbound integrations', async () => {
    getBotId.mockImplementation(async (_query, _integration, _info, options) => {
      await options.persistReplies({ updates: [], nextCursor: '9' });
      return { updates: [], nextCursor: '9' };
    });

    await controller.getUpdates({ word: 'ab12' } as any, org);

    expect(persistQueuedCommentReplies).toHaveBeenCalledWith(
      'telegram',
      [],
      '9',
      { client_id: 'shared-bot' },
      null,
      'shared-bot'
    );
  });

  it('does not scope replies to unbound integrations when no env bot credentials resolved', async () => {
    // `getClientInformation` warms the per-org cache, then returns undefined
    // when no platform env bot exists. `getBotId` falls back to that warmed BYO
    // credential, so its replies must not be restricted to providerConfigId null.
    getClientInformation.mockResolvedValue(undefined);
    getBotId.mockImplementation(async (_query, _integration, _info, options) => {
      await options.persistReplies({ updates: [], nextCursor: '10' });
      return { updates: [], nextCursor: '10' };
    });

    await controller.getUpdates({ word: 'ab12' } as any, org);

    expect(persistQueuedCommentReplies).toHaveBeenCalledTimes(1);
    const providerConfigId = persistQueuedCommentReplies.mock.calls[0][4];
    expect(providerConfigId).not.toBeNull();
    expect(providerConfigId).toBeUndefined();
    // No warmed BYO credential in this fixture: the fallback identity stays
    // undefined rather than fabricating a token.
    expect(persistQueuedCommentReplies.mock.calls[0][5]).toBeUndefined();
  });

  // ---- SmartSocial (patch 0021) ----
  describe('server-issued connect word, one bot per organization, customer-managed bots only', () => {
    it('issues the word to the organization (GET /integrations/telegram/connect-word) and answers 503 when the store is down', async () => {
      await expect(controller.getTelegramConnectWord(org)).resolves.toEqual({ word: 'AAAAAAAAAAAAAAAA', expiresInSeconds: 600 });
      wordState.down = true;
      const error = await controller.getTelegramConnectWord(org).catch((e) => e);
      expect(error.getStatus()).toBe(503);
      expect(error.getResponse()).toMatchObject({ code: 'telegram_connect_unavailable' });
    });

    it('a word that is not the active, unexpired word of this organization answers 410 and polls nothing', async () => {
      wordState.active = false;
      const error = await controller.getUpdates({ word: 'ab12' } as any, org).catch((e) => e);
      expect(error.getStatus()).toBe(410);
      expect(error.getResponse()).toMatchObject({ code: 'telegram_connect_word_expired' });
      expect(getClientInformation).not.toHaveBeenCalled();
      expect(getBotId).not.toHaveBeenCalled();
    });

    it('answers 503 when the word store is unavailable, never polls', async () => {
      wordState.down = true;
      const error = await controller.getUpdates({ word: 'AAAAAAAAAAAAAAAA' } as any, org).catch((e) => e);
      expect(error.getStatus()).toBe(503);
      expect(getBotId).not.toHaveBeenCalled();
    });

    it('refuses with 409 and polls nothing when ANOTHER organization already uses this bot token (no token in the answer)', async () => {
      tokenUsedElsewhere.mockResolvedValue(true);
      const error = await controller.getUpdates({ word: 'AAAAAAAAAAAAAAAA' } as any, org).catch((e) => e);
      expect(error.getStatus()).toBe(409);
      expect(error.getResponse()).toMatchObject({ code: 'telegram_bot_in_use_by_another_workspace' });
      expect(JSON.stringify(error.getResponse())).not.toContain('shared-bot');
      expect(tokenUsedElsewhere).toHaveBeenCalledWith('shared-bot', 'org-1');
      expect(getBotId).not.toHaveBeenCalled();
      expect(getQueuedCommentCursor).not.toHaveBeenCalled();
    });

    it('also refuses a customer-managed bot that is only in the warmed per-org credential cache (no config id on this route)', async () => {
      getClientInformation.mockResolvedValue(undefined);
      setCredentials('org-1', 'telegram', { clientId: 'byo-bot' });
      tokenUsedElsewhere.mockResolvedValue(true);
      const error = await controller.getUpdates({ word: 'AAAAAAAAAAAAAAAA' } as any, org).catch((e) => e);
      expect(error.getStatus()).toBe(409);
      expect(tokenUsedElsewhere).toHaveBeenCalledWith('byo-bot', 'org-1');
      expect(getBotId).not.toHaveBeenCalled();
    });

    it('spends the word as soon as the /connect command was found, and not before', async () => {
      getBotId.mockResolvedValueOnce({});
      await controller.getUpdates({ word: 'AAAAAAAAAAAAAAAA' } as any, org);
      expect(wordState.consumed).toBe(0);
      getBotId.mockResolvedValueOnce({ chatId: '-1001234567890', title: 'My channel' });
      const found: any = await controller.getUpdates({ word: 'AAAAAAAAAAAAAAAA' } as any, org);
      expect(found.chatId).toBe('-1001234567890');
      expect(wordState.consumed).toBe(1);
    });

    it('never resolves the platform TELEGRAM_TOKEN: only the organization bot (client_id) is used, an env-style `token` is ignored', async () => {
      getClientInformation.mockResolvedValue({ token: 'platform-env-token' });
      getBotId.mockResolvedValue({});
      await controller.getUpdates({ word: 'AAAAAAAAAAAAAAAA' } as any, org);
      expect(JSON.stringify(getQueuedCommentCursor.mock.calls)).not.toContain('platform-env-token');
      expect(tokenUsedElsewhere).not.toHaveBeenCalled();
    });

    it('the bot token is not part of any answer of the two routes', async () => {
      getBotId.mockResolvedValue({ chatId: '-100', title: 'T' });
      getBotMe.mockResolvedValue({ username: 'my_bot', id: 5 });
      const a: any = await controller.getUpdates({ word: 'AAAAAAAAAAAAAAAA' } as any, org);
      const b = await controller.getTelegramConnectWord(org);
      expect(JSON.stringify([a, b])).not.toContain('shared-bot');
    });
  });
});
