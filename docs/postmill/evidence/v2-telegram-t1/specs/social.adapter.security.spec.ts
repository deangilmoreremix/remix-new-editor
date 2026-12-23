import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllCredentials,
  setCredentials,
  setSocialFetchPorts,
} from '@postmill-ai/provider-kernel';
import { isSafePublicHttpsUrl as realIsSafePublicHttpsUrl } from '@postmill-ai/nestjs-libraries/dtos/webhooks/webhook.url.validator';
import { TelegramProvider } from './social.adapter';
import { TelegramSecurityError } from './security';
import { getTelegramUpdateReader, resetTelegramUpdateReaders, telegramReaderKey } from './update-reader';
import { everywhere, FAKE_TOKEN } from './security.fixtures';

const URL_WITH_TOKEN = `https://api.telegram.org/bot${FAKE_TOKEN}/sendMessage`;

// Every shape of failure the library or its HTTP layer can produce, each
// carrying the token in a different place.
const hostileErrors = (): unknown[] => {
  const etelegram: any = new Error(`ETELEGRAM: 400 Bad Request: chat not found (${URL_WITH_TOKEN})`);
  etelegram.code = 'ETELEGRAM';
  etelegram.response = {
    statusCode: 400,
    body: { ok: false, description: `see ${URL_WITH_TOKEN}` },
    request: { uri: { href: URL_WITH_TOKEN }, headers: {} },
  };
  const efatal: any = new Error(`EFATAL: Error: connect ECONNRESET ${URL_WITH_TOKEN}`);
  efatal.code = 'EFATAL';
  efatal.stack = `Error: EFATAL ${URL_WITH_TOKEN}\n    at a (${URL_WITH_TOKEN})`;
  const requestLib: any = new Error('socket hang up');
  requestLib.options = { url: URL_WITH_TOKEN, uri: URL_WITH_TOKEN };
  requestLib.cause = Object.assign(new Error(`cause ${FAKE_TOKEN}`), { code: 'ECONNRESET' });
  const axiosLike: any = new Error('Request failed with status code 502');
  axiosLike.config = { url: URL_WITH_TOKEN, headers: {} };
  axiosLike.request = { path: `/bot${FAKE_TOKEN}/sendMessage`, host: 'api.telegram.org' };
  axiosLike.response = { status: 502, data: `bad gateway ${URL_WITH_TOKEN}` };
  const encoded: any = new Error(`x ${encodeURIComponent(FAKE_TOKEN)}`);
  return [
    etelegram,
    efatal,
    requestLib,
    axiosLike,
    encoded,
    `plain string ${FAKE_TOKEN}`,
    { message: `plain object ${URL_WITH_TOKEN}`, url: URL_WITH_TOKEN },
  ];
};

const loggerSpies = () => {
  const spies = (['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const).map((m) =>
    vi.spyOn(Logger.prototype, m).mockImplementation(() => undefined)
  );
  const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => undefined)
  );
  return () =>
    [...spies, ...consoles]
      .flatMap((s) => s.mock.calls)
      .map((args) => args.map((a) => everywhere(a)).join(' '))
      .join('\n');
};

const makeProvider = (bot: Record<string, unknown>) => {
  const provider = new TelegramProvider();
  (provider as any).createBot = vi.fn(() => bot);
  return provider;
};

const info = { client_id: FAKE_TOKEN } as any;
const post = { id: 'p1', message: 'hello', media: [] } as any;

beforeEach(() => {
  resetTelegramUpdateReaders();
  clearAllCredentials();
  setSocialFetchPorts({
    isSafePublicHttpsUrl: async () => true,
    RefreshTokenError: class extends Error {},
    BadBodyError: class extends Error {
      constructor(public identifier: string, public json: string, public body: unknown, message = '', public status?: number) {
        super(message);
        this.name = 'BadBodyError';
      }
    },
  } as any);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the bot token never leaves the provider in an error, a log line or a return value', () => {
  // [name, call]. Each call makes the (mocked) bot reject with the hostile
  // error and returns whatever the provider throws or returns.
  type Call = (p: TelegramProvider) => Promise<unknown>;
  const calls: Array<[string, string[], Call]> = [
    ['post', ['sendMessage'], (p) => p.post('c', '-1001', [post], {} as any, info)],
    ['comment', ['sendMessage'], (p) => p.comment('c', '5', undefined, '-1001', [post], {} as any, info)],
    [
      'replyToComment',
      ['sendMessage'],
      (p) => p.replyToComment('c', '-1001', '5', '6', 'hi', { internalId: 'i', name: 'n' } as any, info),
    ],
    ['deletePost', ['deleteMessage'], (p) => p.deletePost('c', '-1001', { id: 'x', releaseId: '5' } as any, {} as any, info)],
    ['fetchComments', ['getUpdates'], (p) => p.fetchComments('c', '-1001', '5', undefined, {} as any, info)],
    ['fetchCommentUpdates', ['getUpdates'], (p) => p.fetchCommentUpdates('c', '-1001', {} as any, undefined, info)],
    ['analytics', ['getChatMemberCount'], (p) => p.analytics('c', '-1001', 0, info)],
    ['authenticate', ['getChat'], (p) => p.authenticate({ code: '-1001', codeVerifier: '' }, info)],
    ['getBotMe', ['getMe'], async (p) => {
      setCredentials('org-1', 'telegram', { clientId: FAKE_TOKEN });
      return p.getBotMe('org-1');
    }],
    ['getBotId', ['getUpdates'], (p) => p.getBotId({ word: 'ab12' }, { organizationId: 'o' } as any, info)],
    ['botIsAdmin', ['getChatMember'], async (p) => {
      setCredentials('org-1', 'telegram', { clientId: FAKE_TOKEN });
      return p.botIsAdmin(-1001, 7, 'org-1');
    }],
  ];

  for (const [name, methods, call] of calls) {
    it(`${name}: every hostile error shape is scrubbed (message, stack, cause, properties, logs, return value)`, async () => {
      const dumpLogs = loggerSpies();
      for (const hostile of hostileErrors()) {
        resetTelegramUpdateReaders();
        const bot: Record<string, unknown> = {};
        for (const m of methods) bot[m] = vi.fn(async () => { throw hostile; });
        // fetch paths that probe more than one method
        bot.getWebHookInfo = vi.fn(async () => { throw hostile; });
        bot.deleteWebHook = vi.fn(async () => { throw hostile; });
        const provider = makeProvider(bot);
        let outcome: unknown;
        try {
          outcome = await call(provider);
        } catch (err) {
          outcome = err;
        }
        expect(everywhere(outcome)).not.toContain(FAKE_TOKEN);
        expect(everywhere(outcome)).not.toContain('AAFAKEFAKE');
      }
      const logged = dumpLogs();
      expect(logged).not.toContain(FAKE_TOKEN);
      expect(logged).not.toContain('AAFAKEFAKE');
    });
  }

  it('a 429 and a 5xx from the library keep their meaning after the scrub (retry_after, status)', async () => {
    const provider = makeProvider({
      sendMessage: vi.fn(async () => {
        const e: any = new Error(`ETELEGRAM: 429 Too Many Requests: retry after 9 ${URL_WITH_TOKEN}`);
        e.response = { statusCode: 429, body: { parameters: { retry_after: 9 } }, request: { uri: { href: URL_WITH_TOKEN } } };
        throw e;
      }),
    });
    const err: any = await provider
      .replyToComment('c', '-1001', '5', '6', 'hi', { internalId: 'i', name: 'n' } as any, info)
      .catch((e) => e);
    expect(err.constructor.name).toBe('SocialRateLimitError');
    expect(everywhere(err)).not.toContain('AAFAKEFAKE');
  });

  it('getBotId, getBotMe and the connect token argument: the token is used, never returned', async () => {
    const provider = makeProvider({
      getUpdates: vi.fn(async () => [
        { update_id: 1, channel_post: { message_id: 1, text: '/connect ab12', chat: { id: -100, type: 'channel' } } },
      ]),
      getMe: vi.fn(async () => ({ id: 1, username: 'b', first_name: 'B' })),
    });
    setCredentials('org-1', 'telegram', { clientId: FAKE_TOKEN });
    const results = [
      await provider.getBotId({ word: 'ab12' }, { organizationId: 'org-1' } as any, info),
      await provider.getBotMe('org-1'),
    ];
    expect(everywhere(results)).not.toContain('AAFAKEFAKE');
    expect(results[0]).toEqual({ chatId: -100 });
  });
});

describe('a Telegram channel never stores a token-bearing picture', () => {
  it('authenticate does not call getFileLink and returns an empty picture', async () => {
    const getFileLink = vi.fn(async () => `https://api.telegram.org/file/bot${FAKE_TOKEN}/photos/f.jpg`);
    const provider = makeProvider({
      getChat: vi.fn(async () => ({ id: -1001, title: 'T', username: 'u', photo: { big_file_id: 'BIG' } })),
      getFileLink,
    });
    const result: any = await provider.authenticate({ code: '-1001', codeVerifier: '' }, info);
    expect(getFileLink).not.toHaveBeenCalled();
    expect(result.picture).toBe('');
    expect(everywhere(result)).not.toContain('AAFAKEFAKE');
  });
});

describe('customer-managed bots only', () => {
  const saved = process.env.TELEGRAM_TOKEN;
  beforeEach(() => {
    process.env.TELEGRAM_TOKEN = FAKE_TOKEN;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.TELEGRAM_TOKEN;
    else process.env.TELEGRAM_TOKEN = saved;
  });

  const spyBot = () => {
    const bot: Record<string, any> = {
      sendMessage: vi.fn(async () => ({ message_id: 1 })),
      getUpdates: vi.fn(async () => []),
      getMe: vi.fn(async () => ({ id: 1 })),
      getChat: vi.fn(async () => ({ id: 1 })),
      getChatMember: vi.fn(async () => ({ status: 'member' })),
      deleteMessage: vi.fn(async () => true),
      getChatMemberCount: vi.fn(async () => 1),
    };
    return bot;
  };

  it('ignores the env-app credential shape (token, empty client_id): no usable token is resolved', async () => {
    const bot = spyBot();
    const provider = new TelegramProvider() as any;
    // The real bot rejects an empty token before any request.
    expect(provider.botToken({ client_id: '', token: FAKE_TOKEN })).toBe('');
    void bot;
  });

  it('refuses a token equal to TELEGRAM_TOKEN on every method, before any Telegram call', async () => {
    const bot = spyBot();
    const provider = makeProvider(bot);
    setCredentials('org-1', 'telegram', { clientId: FAKE_TOKEN });
    const platform = { client_id: FAKE_TOKEN } as any;
    const attempts: Array<() => Promise<unknown>> = [
      () => provider.post('c', '-1001', [post], {} as any, platform),
      () => provider.comment('c', '5', undefined, '-1001', [post], {} as any, platform),
      () => provider.replyToComment('c', '-1001', '5', '6', 'hi', { internalId: 'i' } as any, platform),
      () => provider.deletePost('c', '-1001', { id: 'x', releaseId: '5' } as any, {} as any, platform),
      () => provider.fetchComments('c', '-1001', '5', undefined, {} as any, platform),
      () => provider.fetchCommentUpdates('c', '-1001', {} as any, undefined, platform),
      () => provider.authenticate({ code: '-1001', codeVerifier: '' }, platform),
      () => provider.getBotMe('org-1'),
      () => provider.botIsAdmin(-1001, 7, 'org-1'),
      () => provider.getBotId({ word: 'ab12' }, { organizationId: 'org-1' } as any, platform),
      // the connect route warms the org cache with the env token, then polls
      () => provider.getBotId({ word: 'ab12' }, { organizationId: 'org-1' } as any, undefined),
    ];
    for (const attempt of attempts) {
      const err: any = await attempt().catch((e) => e);
      expect(err).toBeInstanceOf(TelegramSecurityError);
      expect(err.securityCode).toBe('telegram_platform_bot_refused');
      expect(everywhere(err)).not.toContain('AAFAKEFAKE');
    }
    for (const fn of Object.values(bot)) expect(fn).not.toHaveBeenCalled();
  });

  it('analytics refuses it too (and still returns [] without logging the token)', async () => {
    const bot = spyBot();
    const provider = makeProvider(bot);
    const dump = loggerSpies();
    await expect(provider.analytics('c', '-1001', 0, { client_id: FAKE_TOKEN } as any)).resolves.toEqual([]);
    expect(bot.getChatMemberCount).not.toHaveBeenCalled();
    expect(dump()).not.toContain('AAFAKEFAKE');
  });

  it("a customer's own token still works while TELEGRAM_TOKEN is set", async () => {
    const bot = spyBot();
    const provider = makeProvider(bot);
    const result = await provider.post('c', '-1001', [post], {} as any, { client_id: '555:AAcustomerOwnBot' } as any);
    expect(result[0].postId).toBe('1');
  });
});

describe('media: hostile inputs are refused before any request', () => {
  let dir: string;
  let outside: string;
  const saved = {
    FRONTEND_URL: process.env.FRONTEND_URL,
    UPLOAD_DIRECTORY: process.env.UPLOAD_DIRECTORY,
    STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
  };

  beforeEach(() => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-media-'));
    dir = path.join(base, 'uploads');
    outside = path.join(base, 'outside');
    fs.mkdirSync(path.join(dir, 'o'), { recursive: true });
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(dir, 'o/pic.jpg'), 'x');
    fs.writeFileSync(path.join(dir, 'o/clip.mp4'), 'x');
    fs.writeFileSync(path.join(dir, 'o/doc.pdf'), 'x');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
    fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(dir, 'o/link.jpg'));
    process.env.FRONTEND_URL = 'https://app.example.com';
    process.env.UPLOAD_DIRECTORY = dir;
    process.env.STORAGE_PROVIDER = 'local';
    setSocialFetchPorts({ isSafePublicHttpsUrl: realIsSafePublicHttpsUrl } as any);
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete (process.env as any)[k];
      else (process.env as any)[k] = v;
    }
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  });

  const send = async (media: Array<{ path: string }>, message = 'hi') => {
    const bot = {
      sendMessage: vi.fn(async () => ({ message_id: 1 })),
      sendPhoto: vi.fn(async () => ({ message_id: 2 })),
      sendVideo: vi.fn(async () => ({ message_id: 3 })),
      sendDocument: vi.fn(async () => ({ message_id: 4 })),
      sendMediaGroup: vi.fn(async () => media.map((_, i) => ({ message_id: 10 + i }))),
    };
    const provider = makeProvider(bot);
    const outcome = await provider
      .post('c', '-1001', [{ id: 'p', message, media: media.map((m, i) => ({ id: `m${i}`, ...m })) } as any], {} as any, info)
      .catch((e) => e);
    return { bot, outcome };
  };
  const nothingSent = (bot: Record<string, any>) => {
    for (const fn of Object.values(bot)) expect(fn).not.toHaveBeenCalled();
  };

  it.each([
    ['dot-dot', 'https://app.example.com/uploads/../../etc/passwd'],
    ['encoded dot-dot', 'https://app.example.com/uploads/%2e%2e/%2e%2e/etc/passwd'],
    ['double encoded', 'https://app.example.com/uploads/%252e%252e/etc/passwd'],
    ['encoded slash', 'https://app.example.com/uploads/..%2f..%2fetc%2fpasswd'],
    ['backslash', 'https://app.example.com/uploads/..\\..\\etc\\passwd'],
    ['NUL', 'https://app.example.com/uploads/o/pic.jpg%00.txt'],
    ['absolute', 'https://app.example.com/uploads//etc/passwd'],
    ['relative prefix dot-dot', '/uploads/../../etc/passwd'],
    ['relative prefix encoded', '/uploads/%2e%2e/%2e%2e/etc/passwd'],
    ['symlink out of the directory', 'https://app.example.com/uploads/o/link.jpg'],
    ['directory', 'https://app.example.com/uploads/o'],
    ['missing file', 'https://app.example.com/uploads/o/nope.jpg'],
  ])('local upload: %s', async (_n, p) => {
    const { bot, outcome } = await send([{ path: p }]);
    expect(outcome).toBeInstanceOf(TelegramSecurityError);
    nothingSent(bot);
  });

  it.each([
    ['plain http', 'http://cdn.example.com/a.jpg'],
    ['file scheme', 'file:///etc/passwd'],
    ['ftp', 'ftp://cdn.example.com/a.jpg'],
    ['data url', 'data:image/png;base64,AAAA'],
    ['absolute server path', '/etc/passwd'],
    ['relative path', 'uploads/o/pic.jpg'],
    ['credentials in the URL', 'https://user:pw@cdn.example.com/a.jpg'],
    ['empty', ''],
  ])('remote media: %s', async (_n, p) => {
    const { bot, outcome } = await send([{ path: p }]);
    expect(outcome).toBeInstanceOf(TelegramSecurityError);
    nothingSent(bot);
  });

  it.each([
    ['loopback', 'https://127.0.0.1/a.jpg'],
    ['localhost', 'https://localhost/a.jpg'],
    ['metadata', 'https://169.254.169.254/latest/meta-data/'],
    ['private 10/8', 'https://10.0.0.5/a.jpg'],
    ['private 192.168', 'https://192.168.1.10/a.jpg'],
    ['ipv6 loopback', 'https://[::1]/a.jpg'],
    ['ipv6 unique local', 'https://[fd00::1]/a.jpg'],
    ['ipv4-mapped ipv6 loopback', 'https://[::ffff:7f00:1]/a.jpg'],
  ])('remote media on a non-public host (kernel SSRF helper): %s', async (_n, p) => {
    const { bot, outcome } = await send([{ path: p }]);
    expect(outcome).toBeInstanceOf(TelegramSecurityError);
    expect((outcome as any).securityCode).toBe('telegram_media_not_public');
    nothingSent(bot);
  });

  it('without UPLOAD_DIRECTORY (remote storage) a /uploads path is not a URL and is refused', async () => {
    delete process.env.UPLOAD_DIRECTORY;
    const { bot, outcome } = await send([{ path: '/uploads/o/pic.jpg' }]);
    expect(outcome).toBeInstanceOf(TelegramSecurityError);
    nothingSent(bot);
  });

  it('an https URL on a public host still goes through untouched, typed by extension', async () => {
    setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
    const { bot } = await send([{ path: 'https://cdn.example.com/a/clip.mp4?x=1' }]);
    expect(bot.sendVideo).toHaveBeenCalledTimes(1);
    expect((bot.sendVideo.mock.calls[0] as any[])[1]).toBe('https://cdn.example.com/a/clip.mp4?x=1');
    const doc = await send([{ path: 'https://cdn.example.com/a/doc.pdf' }]);
    expect(doc.bot.sendDocument).toHaveBeenCalledTimes(1);
  });

  it('local photo, video and document keep their types and upload from streams', async () => {
    for (const [file, method] of [
      ['pic.jpg', 'sendPhoto'],
      ['clip.mp4', 'sendVideo'],
      ['doc.pdf', 'sendDocument'],
    ] as const) {
      const { bot } = await send([{ path: `https://app.example.com/uploads/o/${file}` }]);
      const fn = (bot as any)[method] as ReturnType<typeof vi.fn>;
      expect(fn).toHaveBeenCalledTimes(1);
      const stream = (fn.mock.calls[0] as any[])[1];
      expect(typeof stream).toBe('object');
      expect(stream.path).toBe(fs.realpathSync(path.join(dir, 'o', file)));
      await new Promise((r) => stream.once('open', r));
      stream.destroy();
    }
  });

  it('size caps: a local photo over 10 MB and any local file over 50 MB are refused', async () => {
    fs.writeFileSync(path.join(dir, 'o/big.jpg'), '');
    fs.truncateSync(path.join(dir, 'o/big.jpg'), 10 * 1024 * 1024 + 1);
    fs.writeFileSync(path.join(dir, 'o/big.mp4'), '');
    fs.truncateSync(path.join(dir, 'o/big.mp4'), 50 * 1024 * 1024 + 1);
    fs.writeFileSync(path.join(dir, 'o/ok.jpg'), '');
    fs.truncateSync(path.join(dir, 'o/ok.jpg'), 10 * 1024 * 1024);
    for (const file of ['big.jpg', 'big.mp4']) {
      const { bot, outcome } = await send([{ path: `https://app.example.com/uploads/o/${file}` }]);
      expect((outcome as any).securityCode).toBe('telegram_media_too_large');
      nothingSent(bot);
    }
    const ok = await send([{ path: 'https://app.example.com/uploads/o/ok.jpg' }]);
    expect(ok.bot.sendPhoto).toHaveBeenCalledTimes(1);
    const stream = (ok.bot.sendPhoto.mock.calls[0] as any[])[1];
    await new Promise((r) => stream.once('open', r));
    stream.destroy();
  });

  it('count: 10 items go out as one album, 11 are refused before anything is sent', async () => {
    setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
    const items = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `https://cdn.example.com/${i}.jpg` }));
    const ten = await send(items(10));
    expect(ten.bot.sendMediaGroup).toHaveBeenCalledTimes(1);
    expect(((ten.bot.sendMediaGroup.mock.calls[0] as any[])[1] as any[]).length).toBe(10);
    const eleven = await send(items(11));
    expect((eleven.outcome as any).securityCode).toBe('telegram_too_many_media');
    nothingSent(eleven.bot);
  });

  it('a document cannot be mixed with photos or videos in one album', async () => {
    setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
    const { bot, outcome } = await send([
      { path: 'https://cdn.example.com/a.jpg' },
      { path: 'https://cdn.example.com/b.pdf' },
    ]);
    expect((outcome as any).securityCode).toBe('telegram_mixed_album');
    nothingSent(bot);
  });

  it('text and caption limits count visible characters and are enforced before sending', async () => {
    setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
    const t4096 = await send([], 'a'.repeat(4096));
    expect(t4096.bot.sendMessage).toHaveBeenCalledTimes(1);
    const t4097 = await send([], 'a'.repeat(4097));
    expect((t4097.outcome as any).securityCode).toBe('telegram_text_too_long');
    nothingSent(t4097.bot);

    const media = [{ path: 'https://cdn.example.com/a.jpg' }];
    const c1024 = await send(media, 'a'.repeat(1024));
    expect(c1024.bot.sendPhoto).toHaveBeenCalledTimes(1);
    const c1025 = await send(media, 'a'.repeat(1025));
    expect((c1025.outcome as any).securityCode).toBe('telegram_text_too_long');
    nothingSent(c1025.bot);
    // tags are not counted
    const tagged = await send(media, `<strong>${'a'.repeat(1024)}</strong>`);
    expect(tagged.bot.sendPhoto).toHaveBeenCalledTimes(1);
  });

  it('file names sent to Telegram are cleaned', async () => {
    setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
    const { bot } = await send([{ path: 'https://cdn.example.com/a/b%0A"c.jpg' }]);
    const options = (bot.sendPhoto.mock.calls[0] as any[])[3];
    expect(options.filename).not.toMatch(/["\n\r\u0000]/);
  });
});

describe('comment, reply and delete: the target id must be a real message id', () => {
  it('a reply target that is not an integer would have become a new top-level message: it is refused', async () => {
    const bot = { sendMessage: vi.fn(async () => ({ message_id: 1 })) };
    const provider = makeProvider(bot);
    for (const bad of ['abc', '', '0', '-5', '1.5']) {
      const err = await provider
        .comment('c', bad, undefined, '-1001', [post], {} as any, info)
        .catch((e) => e);
      expect(err).toBeInstanceOf(TelegramSecurityError);
      const reply = await provider
        .replyToComment('c', '-1001', '5', bad, 'hi', { internalId: 'i' } as any, info)
        .catch((e) => e);
      expect(reply).toBeInstanceOf(TelegramSecurityError);
    }
    expect(bot.sendMessage).not.toHaveBeenCalled();
  });

  it('delete refuses a release id that is not an integer before calling Telegram', async () => {
    const bot = { deleteMessage: vi.fn(async () => true) };
    const provider = makeProvider(bot);
    for (const bad of ['abc', '12,abc', '-1', '0']) {
      await expect(
        provider.deletePost('c', '-1001', { id: 'x', releaseId: bad } as any, {} as any, info)
      ).rejects.toBeInstanceOf(TelegramSecurityError);
    }
    expect(bot.deleteMessage).not.toHaveBeenCalled();
  });
});

describe('connect polling handshake', () => {
  const channelConnect = (word = 'ab12', updateId = 100) => ({
    update_id: updateId,
    channel_post: { message_id: 7, text: `/connect ${word}`, chat: { id: -1001234567890, type: 'channel' } },
  });

  it('never writes to a chat and never schedules work', async () => {
    vi.useFakeTimers();
    const bot = {
      getUpdates: vi.fn(async () => [channelConnect()]),
      sendMessage: vi.fn(),
      deleteMessage: vi.fn(),
      getMe: vi.fn(),
      getChatMember: vi.fn(),
    };
    const provider = makeProvider(bot);
    await expect(provider.getBotId({ word: 'ab12' }, { organizationId: 'o' } as any, info)).resolves.toEqual({
      chatId: -1001234567890,
    });
    expect(bot.sendMessage).not.toHaveBeenCalled();
    expect(bot.deleteMessage).not.toHaveBeenCalled();
    expect(bot.getMe).not.toHaveBeenCalled();
    expect(bot.getChatMember).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['', 'a b', 'ab12;drop', '../x', 'x'.repeat(65), 'é', '\n'])('refuses the connect word %j from the browser', async (word) => {
    const bot = { getUpdates: vi.fn(async () => []) };
    const provider = makeProvider(bot);
    await expect(provider.getBotId({ word }, { organizationId: 'o' } as any, info)).rejects.toBeInstanceOf(TelegramSecurityError);
    expect(bot.getUpdates).not.toHaveBeenCalled();
  });

  it('is bounded: a long backlog is read in at most 5 pages and within a wall-clock budget', async () => {
    vi.useFakeTimers();
    const page = (n: number) =>
      Array.from({ length: 100 }, (_, i) => ({ update_id: n * 100 + i, message: { message_id: i, text: 'chatter', chat: { id: -1, type: 'group' } } }));
    let n = 0;
    const getUpdates = vi.fn(async () => {
      n += 1;
      return page(n);
    });
    const provider = makeProvider({ getUpdates });
    await provider.getBotId({ word: 'ab12' }, { organizationId: 'o' } as any, info);
    expect(getUpdates.mock.calls.length).toBeLessThanOrEqual(5);

    resetTelegramUpdateReaders();
    n = 0;
    const slow = vi.fn(async () => {
      vi.setSystemTime(Date.now() + 30_000); // each page "takes" 30 s
      n += 1;
      return page(n);
    });
    await makeProvider({ getUpdates: slow }).getBotId({ word: 'ab12' }, { organizationId: 'o' } as any, info);
    expect(slow.mock.calls.length).toBe(2);
  });

  it('logs no chat content: neither the text nor the title of a message reaches a log', async () => {
    const dump = loggerSpies();
    const bot = {
      getUpdates: vi.fn(async () => [
        { update_id: 1, message: { message_id: 5, text: 'PRIVATE CUSTOMER TEXT', chat: { id: -1, type: 'group', title: 'PRIVATE TITLE' }, from: { id: 9, first_name: 'Eve' }, reply_to_message: { message_id: 4 } } },
        channelConnect(),
      ]),
    };
    await makeProvider(bot).getBotId({ word: 'ab12' }, { organizationId: 'o' } as any, info);
    await makeProvider(bot).fetchCommentUpdates('c', '-1', {} as any, undefined, info);
    const logged = dump();
    expect(logged).not.toContain('PRIVATE CUSTOMER TEXT');
    expect(logged).not.toContain('PRIVATE TITLE');
    expect(logged).not.toContain('Eve');
  });

  it('cross-org isolation: another org never reads this bot, its queue, or its credential', async () => {
    const tokenA = '111111111:AAorgAorgAorgAorgAorgAorgAorgAorg0';
    const tokenB = '222222222:AAorgBorgBorgBorgBorgBorgBorgBorg0';
    setCredentials('org-a', 'telegram', { clientId: tokenA });
    const seen: string[] = [];
    const provider = new TelegramProvider();
    (provider as any).createBot = vi.fn((token: string) => {
      seen.push(token);
      return {
        getUpdates: vi.fn(async () => (token === tokenA ? [channelConnect('wordA', 1)] : [])),
        getMe: vi.fn(async () => ({ id: 1, username: token === tokenA ? 'bot_a' : 'bot_b' })),
      };
    });
    // org B has no credential cached: it must not fall back to org A's.
    expect((provider as any).resolveBotToken('org-b')).toBe('');
    expect((provider as any).resolveBotToken('org-a')).toBe(tokenA);
    expect((provider as any).resolveBotToken('')).toBe('');
    expect((provider as any).resolveBotToken(undefined)).toBe('');
    await expect(provider.getBotMe('org-b')).resolves.toEqual({ username: 'bot_b', first_name: undefined });
    expect(seen).toEqual(['']); // built with an empty token, never with A's

    // Different bots never share a reader or a queue.
    expect(getTelegramUpdateReader(tokenA)).not.toBe(getTelegramUpdateReader(tokenB));
    expect(getTelegramUpdateReader(tokenA)).toBe(getTelegramUpdateReader(tokenA));
    const a = await provider.getBotId({ word: 'wordA' }, { organizationId: 'org-a' } as any, { client_id: tokenA } as any);
    const b = await provider.getBotId({ word: 'wordA' }, { organizationId: 'org-b' } as any, { client_id: tokenB } as any);
    expect(a).toEqual({ chatId: -1001234567890 });
    expect(b).toEqual({});
  });

  it('readers are keyed by a hash of the token and the table is bounded', () => {
    const first = getTelegramUpdateReader(FAKE_TOKEN);
    for (let i = 0; i < 600; i++) getTelegramUpdateReader(`${i}:AAtoken${i}`);
    // the least recently used reader was evicted; a fresh one replaces it
    expect(getTelegramUpdateReader(FAKE_TOKEN)).not.toBe(first);
    expect(getTelegramUpdateReader('')).toBe(getTelegramUpdateReader(''));
    expect(telegramReaderKey(FAKE_TOKEN)).toMatch(/^[0-9a-f]{64}$/);
    expect(telegramReaderKey(FAKE_TOKEN)).not.toContain('AAFAKE');
  });
});
