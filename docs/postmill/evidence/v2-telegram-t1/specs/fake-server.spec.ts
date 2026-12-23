import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TelegramBot from 'node-telegram-bot-api';
import {
  setSocialFetchPorts,
  SocialRateLimitError,
  clearAllCredentials,
  setCredentials,
} from '@postmill-ai/provider-kernel';
import { isTelegramWebhookConflict, TelegramProvider } from './social.adapter';
import { createSecureTelegramBot, scrubTelegramError } from './security';
import { resetTelegramUpdateReaders } from './update-reader';
import { everywhere, FAKE_TOKEN } from './security.fixtures';

// A LOCAL fake Telegram Bot API (plain http on 127.0.0.1, inside this file
// only) driven through the REAL node-telegram-bot-api library. These are
// integration tests of the provider's transport layer against a fake. They are
// not live verification: no real Telegram host, bot or token is involved.

interface Hit {
  method: string;
  url: string;
  body: string;
}
type Handler = (req: http.IncomingMessage, res: http.ServerResponse, hit: Hit) => void;

interface Fake {
  base: string;
  hits: Hit[];
  close: () => Promise<void>;
}

async function startFake(handler: Handler): Promise<Fake> {
  const hits: Hit[] = [];
  const sockets = new Set<net.Socket>();
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const hit = {
        method: req.method || '',
        url: req.url || '',
        body: Buffer.concat(chunks).toString('latin1'),
      };
      hits.push(hit);
      handler(req, res, hit);
    });
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as net.AddressInfo).port;
  return {
    base: `http://127.0.0.1:${port}`,
    hits,
    close: () =>
      new Promise<void>((r) => {
        for (const s of sockets) s.destroy();
        server.close(() => r());
      }),
  };
}

const json = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const ok = (res: http.ServerResponse, result: unknown) => json(res, 200, { ok: true, result });
const methodOf = (hit: Hit) => (hit.url.split('?')[0] || '').split('/').pop() || '';

class FakeHostProvider extends TelegramProvider {
  constructor(private readonly base: string) {
    super();
  }
  protected override createBot(token: string, options: { upload?: boolean } = {}): TelegramBot {
    return createSecureTelegramBot(token, options, { baseApiUrl: this.base });
  }
}

let fakes: Fake[] = [];
const start = async (h: Handler) => {
  const f = await startFake(h);
  fakes.push(f);
  return f;
};

const logs = {
  log: vi.spyOn(console, 'log').mockImplementation(() => undefined),
  info: vi.spyOn(console, 'info').mockImplementation(() => undefined),
  warn: vi.spyOn(console, 'warn').mockImplementation(() => undefined),
  error: vi.spyOn(console, 'error').mockImplementation(() => undefined),
  debug: vi.spyOn(console, 'debug').mockImplementation(() => undefined),
};
const consoleText = () =>
  Object.values(logs)
    .flatMap((spy) => spy.mock.calls)
    .map((args) => args.map((a) => everywhere(a)).join(' '))
    .join('\n');

const savedProxy = {
  HTTP_PROXY: process.env.HTTP_PROXY,
  HTTPS_PROXY: process.env.HTTPS_PROXY,
  http_proxy: process.env.http_proxy,
  https_proxy: process.env.https_proxy,
};

beforeEach(() => {
  resetTelegramUpdateReaders();
  clearAllCredentials();
  setSocialFetchPorts({ isSafePublicHttpsUrl: async () => true } as any);
  Object.values(logs).forEach((spy) => spy.mockClear());
});
afterEach(async () => {
  await Promise.all(fakes.map((f) => f.close()));
  fakes = [];
  for (const [k, v] of Object.entries(savedProxy)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const assertClean = (...values: unknown[]) => {
  for (const value of values) {
    const dump = typeof value === 'string' ? value : everywhere(value);
    expect(dump).not.toContain(FAKE_TOKEN);
    expect(dump).not.toContain('AAFAKEFAKE');
  }
};

describe('control: what the raw library does (why the wrapper exists)', () => {
  it('the raw library puts the token in its error objects and reads any server path it is given', async () => {
    const fake = await start((_req, res) => {
      res.writeHead(502, { 'content-type': 'text/html' });
      // Real reverse proxies and CDNs echo the path in their error pages.
      res.end(`<html>Bad gateway for ${_req.url}</html>`);
    });
    const raw = new TelegramBot(FAKE_TOKEN, { baseApiUrl: fake.base } as any);
    const err: any = await raw.getMe().catch((e) => e);
    // EPARSE keeps the body in its message and the full response (with the
    // request URI) on the error object.
    expect(String(err.message)).toContain(FAKE_TOKEN);
    expect(JSON.stringify(err.response.request.uri.href)).toContain(FAKE_TOKEN);

    // `filepath: true` (library default) uploads a server file named by a string.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-ctl-'));
    const secret = path.join(dir, 'secret.txt');
    fs.writeFileSync(secret, 'SERVER-SIDE-SECRET-BYTES');
    const up = await start((_req, res) => ok(res, { message_id: 1 }));
    const raw2 = new TelegramBot(FAKE_TOKEN, { baseApiUrl: up.base } as any);
    await raw2.sendDocument('-100', secret);
    expect(up.hits[0].body).toContain('SERVER-SIDE-SECRET-BYTES');

    const safe = createSecureTelegramBot(FAKE_TOKEN, {}, { baseApiUrl: up.base });
    await safe.sendDocument('-100', secret);
    expect(up.hits[1].body).not.toContain('SERVER-SIDE-SECRET-BYTES');
    // sent as a plain string (a "file id") in the query, never read
    expect(decodeURIComponent(up.hits[1].url)).toContain(secret);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('failure paths through the real library, wrapped', () => {
  const bot = (fake: Fake) => createSecureTelegramBot(FAKE_TOKEN, {}, { baseApiUrl: fake.base });

  it('happy path: POST to /bot<token>/<method> on the configured host', async () => {
    const fake = await start((_r, res) => ok(res, { id: 7, username: 'my_bot' }));
    await expect(bot(fake).getMe()).resolves.toEqual({ id: 7, username: 'my_bot' });
    expect(fake.hits[0].method).toBe('POST');
    expect(fake.hits[0].url).toBe(`/bot${FAKE_TOKEN}/getMe`);
  });

  it('401 unauthorized: ETELEGRAM, status kept, no token anywhere', async () => {
    const fake = await start((req, res) =>
      json(res, 401, { ok: false, error_code: 401, description: `Unauthorized ${req.url}` })
    );
    const err: any = await bot(fake).getMe().catch((e) => e);
    expect(err.code).toBe('ETELEGRAM');
    expect(err.message).toContain('401 Unauthorized');
    expect(err.statusCode).toBe(401);
    expect(err.response).toEqual({ statusCode: 401, status: 401 });
    assertClean(err);
  });

  it('429 with retry_after: status and retry_after survive, no token', async () => {
    const fake = await start((_r, res) =>
      json(res, 429, {
        ok: false,
        error_code: 429,
        description: 'Too Many Requests: retry after 9',
        parameters: { retry_after: 9 },
      })
    );
    const err: any = await bot(fake).sendMessage('-100', 'x').catch((e) => e);
    expect(err.statusCode).toBe(429);
    expect(err.retryAfter).toBe(9);
    assertClean(err);
  });

  it('5xx JSON, 5xx HTML that echoes the URL, and an empty 500: scrubbed', async () => {
    let n = 0;
    const fake = await start((req, res) => {
      n++;
      if (n === 1) return json(res, 500, { ok: false, error_code: 500, description: 'Internal Server Error' });
      if (n === 2) {
        res.writeHead(502, { 'content-type': 'text/html' });
        return res.end(`<h1>502</h1><p>upstream failed for ${req.url}</p>`);
      }
      res.writeHead(500);
      res.end();
    });
    const errors = [] as any[];
    for (let i = 0; i < 3; i++) errors.push(await bot(fake).getMe().catch((e) => e));
    expect(errors[0].statusCode).toBe(500);
    expect(errors[1].message).toContain('upstream failed for /bot');
    assertClean(...errors);
  });

  it('network reset and refused connection: scrubbed EFATAL', async () => {
    const reset = await start((req) => req.socket.destroy());
    const err1: any = await bot(reset).getMe().catch((e) => e);
    expect(err1.code).toBe('EFATAL');
    assertClean(err1);

    const dead = await startFake(() => undefined);
    const base = dead.base;
    await dead.close();
    const err2: any = await createSecureTelegramBot(FAKE_TOKEN, {}, { baseApiUrl: base })
      .getMe()
      .catch((e) => e);
    expect(err2.code).toBe('EFATAL');
    assertClean(err2);
  });

  it('malformed JSON with a 200: scrubbed EPARSE (the body echoes the token)', async () => {
    const fake = await start((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(`{"ok": tru ${req.url}`);
    });
    const err: any = await bot(fake).getMe().catch((e) => e);
    expect(err.code).toBe('EPARSE');
    assertClean(err);
  });

  it('409 webhook conflict keeps the text the connect route and the self-heal match on', async () => {
    const fake = await start((_r, res) =>
      json(res, 409, {
        ok: false,
        error_code: 409,
        description: "Conflict: can't use getUpdates method while webhook is active; use deleteWebhook to delete the webhook first",
      })
    );
    const err: any = await bot(fake).getUpdates({}).catch((e) => e);
    expect(isTelegramWebhookConflict(err)).toBe(true);
    expect(err.statusCode).toBe(409);
    assertClean(err);
  });

  it('a redirect is not followed: the second host never sees the request or the token', async () => {
    const elsewhere = await start((_r, res) => ok(res, { id: 1 }));
    for (const status of [301, 302, 307, 308]) {
      const fake = await start((_r, res) => {
        res.writeHead(status, { location: `${elsewhere.base}/bot${FAKE_TOKEN}/getMe` });
        res.end();
      });
      const err: any = await bot(fake).getMe().catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      assertClean(err);
    }
    expect(elsewhere.hits).toHaveLength(0);
  });

  it('HTTP(S)_PROXY in the environment does not receive the token', async () => {
    const proxy = await start((_r, res) => ok(res, { id: 99 }));
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) {
      process.env[key] = proxy.base;
    }
    delete process.env.NO_PROXY;
    delete process.env.no_proxy;
    const fake = await start((_r, res) => ok(res, { id: 7 }));
    await expect(bot(fake).getMe()).resolves.toEqual({ id: 7 });
    expect(fake.hits).toHaveLength(1);
    expect(proxy.hits).toHaveLength(0);
  });

  it('only the allowed Bot API methods exist on the wrapped library instance', async () => {
    const fake = await start((_r, res) => ok(res, {}));
    const wrapped: any = bot(fake);
    expect(wrapped.getFileLink).toBeUndefined();
    expect(wrapped.getFile).toBeUndefined();
    expect(wrapped.setWebHook).toBeUndefined();
    expect(wrapped.setMessageReaction).toBeUndefined();
    expect(wrapped.copyMessage).toBeUndefined();
    expect(wrapped.forwardMessage).toBeUndefined();
    expect(fake.hits).toHaveLength(0);
  });
});

describe('the provider against the fake server', () => {
  const provider = async (h: Handler) => {
    const fake = await start(h);
    return { fake, p: new FakeHostProvider(fake.base) };
  };
  const info = { client_id: FAKE_TOKEN } as any;

  it('post: sends once, returns ids, and a 401 reaches the caller without the token', async () => {
    const { fake, p } = await provider((_r, res) => ok(res, { message_id: 41 }));
    const result = await p.post(
      'chan',
      '-1001',
      [{ id: 'p1', message: '<strong>hi</strong>', media: [] } as any],
      {} as any,
      info
    );
    expect(result[0].postId).toBe('41');
    expect(fake.hits.map(methodOf)).toEqual(['sendMessage']);

    const bad = await provider((_r, res) =>
      json(res, 401, { ok: false, error_code: 401, description: 'Unauthorized' })
    );
    const err = await bad.p
      .post('chan', '-1001', [{ id: 'p1', message: 'x', media: [] } as any], {} as any, info)
      .catch((e) => e);
    expect(err.message).toContain('401');
    assertClean(err, consoleText());
  });

  it('replyToComment: 429 becomes SocialRateLimitError, 500 stays ambiguous, 400 is a BadBody; none carries the token', async () => {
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
    const answers: Array<[number, any]> = [
      [429, { ok: false, error_code: 429, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } }],
      [500, { ok: false, error_code: 500, description: 'Internal Server Error' }],
      [400, { ok: false, error_code: 400, description: 'Bad Request: message to reply not found' }],
    ];
    const thrown: any[] = [];
    for (const [status, body] of answers) {
      const { p } = await provider((_r, res) => json(res, status, body));
      thrown.push(
        await p
          .replyToComment('chat', '-1001', '1', '2', 'thanks', { internalId: 'a', name: 'n' } as any, info)
          .catch((e) => e)
      );
    }
    expect(thrown[0]).toBeInstanceOf(SocialRateLimitError);
    expect(thrown[1].name).toMatch(/Ambiguous/i);
    expect(thrown[2].message).toMatch(/rejected the reply/);
    assertClean(...thrown, consoleText());
  });

  it('getBotMe, analytics, deletePost, fetchComments: errors and logs stay clean on a reset connection', async () => {
    const { p } = await provider((req) => req.socket.destroy());
    setCredentials('org-1', 'telegram', { clientId: FAKE_TOKEN });
    const results = await Promise.all([
      p.getBotMe('org-1').catch((e) => e),
      p.analytics('c', '-1001', 0, info),
      p.deletePost('c', '-1001', { id: 'x', releaseId: '5' } as any, {} as any, info).catch((e) => e),
      p.fetchComments('c', '-1001', '5', undefined, {} as any, info).catch((e) => e),
      p.authenticate({ code: '-1001', codeVerifier: '' }, info).catch((e) => e),
      p.botIsAdmin(-1001, 7, 'org-1'),
    ]);
    assertClean(...results, consoleText());
  });

  it('getBotId: a 409 on a bot that carries THIS org comms webhook is healed once (deleteWebhook) and the connect completes, with no write to the chat', async () => {
    let conflict = true;
    const { fake, p } = await provider((req, res) => {
      const method = (req.url || '').split('?')[0].split('/').pop();
      if (method === 'getUpdates' && conflict) {
        return json(res, 409, {
          ok: false,
          error_code: 409,
          description: "Conflict: can't use getUpdates method while webhook is active",
        });
      }
      if (method === 'getWebhookInfo') {
        return ok(res, { url: 'https://api.example.com/webhooks/comms/telegram/org1-hook' });
      }
      if (method === 'deleteWebhook') {
        conflict = false;
        return ok(res, true);
      }
      if (method === 'getUpdates') {
        return ok(res, [
          {
            update_id: 5,
            channel_post: {
              message_id: 9,
              text: '/connect ab12',
              chat: { id: -100777, type: 'channel', title: 'SECRET CHANNEL TITLE' },
            },
          },
        ]);
      }
      return ok(res, true);
    });
    const result = await p.getBotId(
      { word: 'ab12' },
      { organizationId: 'org-1' } as any,
      { client_id: FAKE_TOKEN, commsWebhookToken: 'org1-hook' } as any
    );
    expect(result).toEqual({ chatId: -100777 });
    const methods = fake.hits.map(methodOf);
    expect(methods.filter((m) => m === 'deleteWebhook')).toHaveLength(1);
    // Connecting reads and (once) detaches its own webhook. It never writes.
    for (const forbidden of ['sendMessage', 'deleteMessage', 'getMe', 'getChatMember', 'sendPhoto', 'setWebhook']) {
      expect(methods).not.toContain(forbidden);
    }
    assertClean(consoleText());
    expect(consoleText()).not.toContain('SECRET CHANNEL TITLE');
    expect(consoleText()).not.toContain('/connect');
  });

  it("getBotId: another org's comms webhook is never detached; the 409 is surfaced scrubbed", async () => {
    const { fake, p } = await provider((req, res) => {
      const method = (req.url || '').split('?')[0].split('/').pop();
      if (method === 'getWebhookInfo') {
        return ok(res, { url: 'https://api.example.com/webhooks/comms/telegram/OTHER-ORG' });
      }
      return json(res, 409, {
        ok: false,
        error_code: 409,
        description: "Conflict: can't use getUpdates method while webhook is active",
      });
    });
    const err = await p
      .getBotId(
        { word: 'ab12' },
        { organizationId: 'org-1' } as any,
        { client_id: FAKE_TOKEN, commsWebhookToken: 'org1-hook' } as any
      )
      .catch((e) => e);
    expect(isTelegramWebhookConflict(err)).toBe(true);
    expect(fake.hits.map(methodOf)).not.toContain('deleteWebhook');
    assertClean(err, consoleText());
  });

  it('post uploads a validated local file as a real multipart stream, and the Bot API never sees a server path', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-up-'));
    fs.mkdirSync(path.join(dir, 'o'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'o/pic.jpg'), 'JPEG-BYTES-123');
    const saved = {
      FRONTEND_URL: process.env.FRONTEND_URL,
      UPLOAD_DIRECTORY: process.env.UPLOAD_DIRECTORY,
      STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
    };
    process.env.FRONTEND_URL = 'https://app.example.com';
    process.env.UPLOAD_DIRECTORY = dir;
    process.env.STORAGE_PROVIDER = 'local';
    try {
      const { fake, p } = await provider((_r, res) => ok(res, { message_id: 3 }));
      await p.post(
        'chan',
        '-1001',
        [{ id: 'p1', message: 'cap', media: [{ id: 'm', path: 'https://app.example.com/uploads/o/pic.jpg' }] } as any],
        {} as any,
        info
      );
      expect(methodOf(fake.hits[0])).toBe('sendPhoto');
      expect(fake.hits[0].body).toContain('JPEG-BYTES-123');
      expect(fake.hits[0].body).not.toContain(dir);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete (process.env as any)[k];
        else (process.env as any)[k] = v;
      }
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scrubTelegramError on a real library error from the fake server drops the response and request objects', async () => {
    const fake = await start((req, res) => {
      res.writeHead(404, { 'content-type': 'text/html' });
      res.end(`Cannot POST ${req.url}`);
    });
    const raw = new TelegramBot(FAKE_TOKEN, { baseApiUrl: fake.base } as any);
    const err = await raw.getMe().catch((e) => e);
    const scrubbed: any = scrubTelegramError(err, [FAKE_TOKEN]);
    assertClean(scrubbed);
    expect(scrubbed.response).toEqual({ statusCode: 404, status: 404 });
  });
});
