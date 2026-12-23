import { describe, it, expect, vi } from 'vitest';
vi.mock('@postmill-ai/nestjs-libraries/redis/redis.service', () => ({ ioRedis: {} }));
import {
  consumeTelegramConnectWord,
  ConnectWordStoreUnavailableError,
  isActiveTelegramConnectWord,
  issueTelegramConnectWord,
  TELEGRAM_CONNECT_WORD_PATTERN,
  TELEGRAM_CONNECT_WORD_TTL_SECONDS,
  type ConnectWordStore,
} from './connect-word';

const memory = (): ConnectWordStore & { data: Map<string, { v: string; ttl: number }> } => {
  const data = new Map<string, { v: string; ttl: number }>();
  return {
    data,
    set: async (k, v, ttl) => void data.set(k, { v, ttl }),
    get: async (k) => data.get(k)?.v ?? null,
    del: async (k) => void data.delete(k),
  };
};

describe('server-issued Telegram connect word (patch 0021)', () => {
  it('is 96 bits of CSPRNG output in url-safe base64, unique per call, and stored only as a hash with a 10 minute expiry', async () => {
    const store = memory();
    const a = await issueTelegramConnectWord('org-1', store);
    const b = await issueTelegramConnectWord('org-2', store);
    expect(a.word).toMatch(TELEGRAM_CONNECT_WORD_PATTERN);
    expect(a.word).toHaveLength(16);
    expect(a.word).not.toBe(b.word);
    expect(a.expiresInSeconds).toBe(TELEGRAM_CONNECT_WORD_TTL_SECONDS);
    expect(TELEGRAM_CONNECT_WORD_TTL_SECONDS).toBe(600);
    const stored = store.data.get('smartvideo:tg-connect:org-1')!;
    expect(stored.v).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.v).not.toContain(a.word);
    expect(stored.ttl).toBe(600);
  });

  it('only the active word of THIS organization is accepted; low-entropy and client-chosen words never are', async () => {
    const store = memory();
    const { word } = await issueTelegramConnectWord('org-1', store);
    expect(await isActiveTelegramConnectWord('org-1', word, store)).toBe(true);
    expect(await isActiveTelegramConnectWord('org-2', word, store)).toBe(false);
    for (const bad of ['', 'abcd', 'a1b2', undefined, null, 42, `${word}x`, word.slice(1), `${word.slice(0, 15)}!`, ' '.repeat(16)]) {
      expect(await isActiveTelegramConnectWord('org-1', bad as any, store)).toBe(false);
    }
  });

  it('issuing a new word replaces the old one, and consuming it makes it single use', async () => {
    const store = memory();
    const first = await issueTelegramConnectWord('org-1', store);
    const second = await issueTelegramConnectWord('org-1', store);
    expect(await isActiveTelegramConnectWord('org-1', first.word, store)).toBe(false);
    expect(await isActiveTelegramConnectWord('org-1', second.word, store)).toBe(true);
    await consumeTelegramConnectWord('org-1', store);
    expect(await isActiveTelegramConnectWord('org-1', second.word, store)).toBe(false);
  });

  it('an expired word (key gone) is not active', async () => {
    const store = memory();
    const { word } = await issueTelegramConnectWord('org-1', store);
    store.data.clear();
    expect(await isActiveTelegramConnectWord('org-1', word, store)).toBe(false);
  });

  it('a corrupted stored value never matches', async () => {
    const store = memory();
    store.data.set('smartvideo:tg-connect:org-1', { v: 'not-a-hash', ttl: 1 });
    expect(await isActiveTelegramConnectWord('org-1', 'AAAAAAAAAAAAAAAA', store)).toBe(false);
  });

  it('a store failure is an error for the caller (never a default)', async () => {
    const down: ConnectWordStore = {
      set: async () => { throw new ConnectWordStoreUnavailableError('down'); },
      get: async () => { throw new ConnectWordStoreUnavailableError('down'); },
      del: async () => { throw new ConnectWordStoreUnavailableError('down'); },
    };
    await expect(issueTelegramConnectWord('org-1', down)).rejects.toBeInstanceOf(ConnectWordStoreUnavailableError);
    await expect(isActiveTelegramConnectWord('org-1', 'AAAAAAAAAAAAAAAA', down)).rejects.toBeInstanceOf(ConnectWordStoreUnavailableError);
  });
});
