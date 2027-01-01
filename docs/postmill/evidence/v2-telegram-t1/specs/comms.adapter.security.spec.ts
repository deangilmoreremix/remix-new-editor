import { describe, expect, it, vi } from 'vitest';
import { TelegramCommsAdapter } from './comms.adapter';
import { everywhere, FAKE_TOKEN } from './security.fixtures';

const URL_WITH_TOKEN = `https://api.telegram.org/bot${FAKE_TOKEN}/getMe`;

const adapterWith = (fetchImpl: (url: string, init?: any) => any) =>
  new TelegramCommsAdapter({
    credentials: { botToken: FAKE_TOKEN, webhookSecret: 'hook-secret' },
    fetch: vi.fn(fetchImpl),
  } as any);

const transportErrors = (): unknown[] => {
  const withUrl: any = new Error(`request to ${URL_WITH_TOKEN} failed, reason: socket hang up`);
  withUrl.config = { url: URL_WITH_TOKEN };
  withUrl.cause = new Error(`inner ${FAKE_TOKEN}`);
  return [withUrl, `string ${FAKE_TOKEN}`, { message: URL_WITH_TOKEN }];
};

describe('TelegramCommsAdapter: the token does not leave in an error or a result', () => {
  it('calls the fixed host', async () => {
    const fetch = vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, result: { username: 'b' } }) }));
    const adapter = new TelegramCommsAdapter({ credentials: { botToken: FAKE_TOKEN }, fetch } as any);
    await adapter.testConnection();
    expect((fetch.mock.calls[0] as any[])[0]).toBe(`https://api.telegram.org/bot${FAKE_TOKEN}/getMe`);
  });

  it('every API method rejects with a scrubbed error when the transport fails', async () => {
    for (const thrown of transportErrors()) {
      const adapter = adapterWith(async () => {
        throw thrown;
      });
      const results = await Promise.all([
        adapter.registerWebhook('https://example.com/hook', 'secret').catch((e) => e),
        adapter.unregisterWebhook().catch((e) => e),
        adapter
          .sendDirectMessage({ externalUserId: '123', text: 'hi' } as any)
          .catch((e) => e),
        adapter.testConnection(),
        adapter.fetchIdentity('123'),
      ]);
      expect(everywhere(results)).not.toContain('AAFAKEFAKE');
      expect(everywhere(results)).not.toContain(FAKE_TOKEN);
    }
  });

  it('a Telegram description that echoes the URL is scrubbed in the thrown error and in testConnection', async () => {
    const adapter = adapterWith(async () => ({
      status: 404,
      json: async () => ({ ok: false, description: `Not Found: ${URL_WITH_TOKEN}` }),
    }));
    const thrown = await adapter.registerWebhook('https://example.com/hook', 's').catch((e) => e);
    expect(String(thrown.message)).toMatch(/Telegram setWebhook failed: Not Found/);
    const test = await adapter.testConnection();
    expect(test.ok).toBe(false);
    expect(everywhere([thrown, test])).not.toContain('AAFAKEFAKE');
  });
});
