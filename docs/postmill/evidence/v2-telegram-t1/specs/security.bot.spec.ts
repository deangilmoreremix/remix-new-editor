import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The library is replaced by a recorder so the options the provider gives it
// can be asserted. The real library against a local fake server is exercised
// in fake-server.spec.ts.
const h = vi.hoisted(() => ({
  calls: [] as Array<{ token: string; options: any }>,
}));

vi.mock('node-telegram-bot-api', () => ({
  default: class {
    constructor(token: string, options: any) {
      h.calls.push({ token, options });
    }
    getMe() {
      return Promise.resolve({ id: 1 });
    }
    getFileLink() {
      return Promise.resolve('https://api.telegram.org/file/bot123456789:AAFAKE/x.jpg');
    }
    downloadFile() {
      return Promise.resolve('/tmp/x');
    }
    sendMessage() {
      return Promise.resolve({ message_id: 1 });
    }
  },
}));

import { TelegramProvider } from './social.adapter';
import {
  createSecureTelegramBot,
  TELEGRAM_API_BASE,
  TELEGRAM_REQUEST_TIMEOUT_MS,
  TELEGRAM_UPLOAD_TIMEOUT_MS,
} from './security';
import { FAKE_TOKEN } from './security.fixtures';
import { inspect } from 'node:util';

const ENV_KEYS = [
  'TELEGRAM_API_URL',
  'TELEGRAM_BASE_API_URL',
  'TELEGRAM_API_BASE',
  'TELEGRAM_BASE_URL',
  'BASE_API_URL',
  'baseApiUrl',
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'https_proxy',
  'http_proxy',
  'NODE_ENV',
];

describe('fixed API host and transport options', () => {
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    h.calls.length = 0;
    for (const key of ENV_KEYS) saved[key] = process.env[key];
  });
  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('the host is the constant https://api.telegram.org', () => {
    expect(TELEGRAM_API_BASE).toBe('https://api.telegram.org');
  });

  it('the provider builds its bot with the fixed host, no redirects, no proxy, a timeout and no path reading', () => {
    const provider = new TelegramProvider() as any;
    provider.createBot(FAKE_TOKEN);
    expect(h.calls).toHaveLength(1);
    const { token, options } = h.calls[0];
    expect(token).toBe(FAKE_TOKEN);
    expect(options.baseApiUrl).toBe('https://api.telegram.org');
    expect(options.filepath).toBe(false);
    expect(options.polling).toBe(false);
    expect(options.webHook).toBe(false);
    expect(options.request).toEqual({
      timeout: TELEGRAM_REQUEST_TIMEOUT_MS,
      followRedirect: false,
      followAllRedirects: false,
      proxy: null,
    });
    expect(TELEGRAM_REQUEST_TIMEOUT_MS).toBe(30_000);
  });

  it('uploads get a longer, still bounded, timeout', () => {
    createSecureTelegramBot(FAKE_TOKEN, { upload: true });
    expect(h.calls[0].options.request.timeout).toBe(TELEGRAM_UPLOAD_TIMEOUT_MS);
    expect(TELEGRAM_UPLOAD_TIMEOUT_MS).toBeLessThanOrEqual(300_000);
  });

  it('no environment variable, proxy variable or provider input can change the host', () => {
    for (const key of ENV_KEYS.filter((k) => k !== 'NODE_ENV')) {
      process.env[key] = 'http://127.0.0.1:9';
    }
    const provider = new TelegramProvider() as any;
    provider.createBot(FAKE_TOKEN);
    provider.createBot(FAKE_TOKEN, { upload: true });
    for (const call of h.calls) {
      expect(call.options.baseApiUrl).toBe('https://api.telegram.org');
      expect(call.options.request.proxy).toBeNull();
    }
  });

  it('the production create path takes no host argument: extra arguments are ignored', () => {
    const provider = new TelegramProvider() as any;
    provider.createBot(FAKE_TOKEN, { upload: false, baseApiUrl: 'http://127.0.0.1:1234' });
    expect(h.calls[0].options.baseApiUrl).toBe('https://api.telegram.org');
  });
});

describe('the test seam cannot move the token', () => {
  const savedEnv = process.env.NODE_ENV;
  beforeEach(() => {
    h.calls.length = 0;
  });
  afterEach(() => {
    process.env.NODE_ENV = savedEnv;
  });

  it('works only for plain-http loopback outside production', () => {
    process.env.NODE_ENV = 'test';
    createSecureTelegramBot(FAKE_TOKEN, {}, { baseApiUrl: 'http://127.0.0.1:4555' });
    createSecureTelegramBot(FAKE_TOKEN, {}, { baseApiUrl: 'http://localhost:4555/' });
    expect(h.calls[0].options.baseApiUrl).toBe('http://127.0.0.1:4555');
    expect(h.calls[1].options.baseApiUrl).toBe('http://localhost:4555');
  });

  it('is ignored when NODE_ENV is production', () => {
    process.env.NODE_ENV = 'production';
    createSecureTelegramBot(FAKE_TOKEN, {}, { baseApiUrl: 'http://127.0.0.1:4555' });
    expect(h.calls[0].options.baseApiUrl).toBe('https://api.telegram.org');
  });

  it.each([
    'https://evil.example',
    'http://evil.example',
    'http://10.0.0.5:80',
    'http://169.254.169.254',
    'http://127.0.0.1.evil.example',
    'http://user:pw@127.0.0.1:1',
    'https://127.0.0.1:1',
    'ftp://127.0.0.1',
    'not a url',
    '',
  ])('refuses the host %j even outside production', (baseApiUrl) => {
    process.env.NODE_ENV = 'test';
    createSecureTelegramBot(FAKE_TOKEN, {}, { baseApiUrl });
    expect(h.calls[0].options.baseApiUrl).toBe('https://api.telegram.org');
  });
});

describe('DEBUG logging of the library', () => {
  const saved = process.env.DEBUG;
  afterEach(() => {
    if (saved === undefined) delete process.env.DEBUG;
    else process.env.DEBUG = saved;
  });

  it.each(['*', 'node-telegram-bot-api', 'node-telegram-bot-api*', 'app:*,node-telegram-bot-api', 'express:*, *'])(
    'refuses to build a bot while DEBUG=%s (the library would log the token URL)',
    (value) => {
      process.env.DEBUG = value;
      expect(() => createSecureTelegramBot(FAKE_TOKEN)).toThrow(/DEBUG logging/);
    }
  );

  it.each(['', 'express:*', 'app:telegram', '*,-node-telegram-bot-api'])('allows DEBUG=%j', (value) => {
    process.env.DEBUG = value;
    expect(() => createSecureTelegramBot(FAKE_TOKEN)).not.toThrow();
  });
});

describe('the wrapper exposes only the Bot API methods the provider uses', () => {
  it('hides the token, the options and every method that carries the token in a URL', async () => {
    const bot: any = createSecureTelegramBot(FAKE_TOKEN);
    expect(bot.token).toBeUndefined();
    expect(bot.options).toBeUndefined();
    expect(bot._buildURL).toBeUndefined();
    expect(bot.getFileLink).toBeUndefined();
    expect(bot.downloadFile).toBeUndefined();
    expect(bot.getFileStream).toBeUndefined();
    expect(typeof bot.getMe).toBe('function');
    expect(typeof bot.sendMessage).toBe('function');
    expect(Object.keys(bot)).toEqual([]);
    expect(JSON.stringify(bot)).not.toContain('AAFAKE');
    expect(inspect(bot)).not.toContain('AAFAKE');
    await expect(bot.getMe()).resolves.toEqual({ id: 1 });
  });
});
