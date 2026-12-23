import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertHttpsMediaUrl,
  assertNotPlatformBotToken,
  resolveLocalUpload,
  safeMediaFilename,
  scrubTelegramError,
  scrubTelegramText,
  telegramVisibleLength,
  TelegramSecurityError,
} from './security';
import { everywhere, FAKE_TOKEN } from './security.fixtures';

describe('scrubTelegramText', () => {
  it('redacts the raw token, the bot-prefixed URL form, the file URL form and the percent-encoded form', () => {
    const encoded = encodeURIComponent(FAKE_TOKEN);
    const text = [
      `raw ${FAKE_TOKEN}`,
      `https://api.telegram.org/bot${FAKE_TOKEN}/getMe`,
      `https://api.telegram.org/file/bot${FAKE_TOKEN}/photos/file_1.jpg`,
      `encoded ${encoded}`,
      `/bot${encoded}/sendMessage`,
    ].join('\n');
    const out = scrubTelegramText(text, [FAKE_TOKEN]);
    expect(out).not.toContain(FAKE_TOKEN);
    expect(out).not.toContain(encoded);
    expect(out).not.toContain('AAFAKEFAKE');
    expect(out).toContain('[telegram-token-redacted]');
  });

  it('redacts a token it was never told about when it has the BotFather shape', () => {
    const other = '987654321:AAOtherOtherOtherOtherOtherOther99_-';
    expect(scrubTelegramText(`x /bot${other}/getMe y`, [])).not.toContain('AAOther');
    expect(scrubTelegramText(`token ${other}`, [])).not.toContain('AAOther');
  });

  it('redacts a token that does not have the BotFather shape when it is given explicitly', () => {
    expect(scrubTelegramText('a bot-token b', ['bot-token'])).toBe(
      'a [telegram-token-redacted] b'
    );
  });

  it('leaves ordinary text, ids and short secrets alone', () => {
    expect(scrubTelegramText('ETELEGRAM: 400 Bad Request: chat not found 12345', ['ab'])).toBe(
      'ETELEGRAM: 400 Bad Request: chat not found 12345'
    );
  });
});

describe('scrubTelegramError', () => {
  const libraryError = () => {
    // The shape node-telegram-bot-api produces: message, a stack that repeats
    // it, and the whole HTTP response (request URI included).
    const err: any = new Error(
      `ETELEGRAM: 401 Unauthorized (https://api.telegram.org/bot${FAKE_TOKEN}/getMe)`
    );
    err.code = 'ETELEGRAM';
    err.stack = `Error: ${err.message}\n    at request (https://api.telegram.org/bot${FAKE_TOKEN}/getMe)`;
    err.response = {
      statusCode: 401,
      body: { ok: false, error_code: 401, parameters: { retry_after: 7 } },
      request: {
        uri: { href: `https://api.telegram.org/bot${FAKE_TOKEN}/getMe` },
        headers: { host: 'api.telegram.org' },
      },
      toJSON: () => ({ request: { uri: `https://x/bot${FAKE_TOKEN}` } }),
    };
    err.options = { url: `https://api.telegram.org/bot${FAKE_TOKEN}/getMe` };
    err.config = { url: `https://api.telegram.org/bot${FAKE_TOKEN}/getMe` };
    err.cause = new Error(`inner ${FAKE_TOKEN}`);
    (err.cause as any).cause = new Error(`inner-inner /bot${FAKE_TOKEN}/x`);
    err.extra = { nested: [`x ${FAKE_TOKEN}`] };
    return err;
  };

  it('removes the token from message, stack, every property and the whole cause chain', () => {
    const scrubbed = scrubTelegramError(libraryError(), [FAKE_TOKEN]);
    const dump = everywhere(scrubbed);
    expect(dump).not.toContain(FAKE_TOKEN);
    expect(dump).not.toContain('AAFAKEFAKE');
  });

  it('keeps what callers need: class, code, message text, status and retry_after', () => {
    const original = libraryError();
    const scrubbed = scrubTelegramError(original, [FAKE_TOKEN]) as any;
    expect(scrubbed).toBe(original); // in place: instanceof checks keep working
    expect(scrubbed).toBeInstanceOf(Error);
    expect(scrubbed.code).toBe('ETELEGRAM');
    expect(scrubbed.message).toContain('ETELEGRAM: 401 Unauthorized');
    expect(scrubbed.statusCode).toBe(401);
    expect(scrubbed.retryAfter).toBe(7);
    expect(scrubbed.response).toEqual({ statusCode: 401, status: 401 });
    expect(scrubbed.options).toBeUndefined();
    expect(scrubbed.config).toBeUndefined();
  });

  it('turns strings, plain objects and axios-like objects into scrubbed Errors', () => {
    for (const thrown of [
      `failed ${FAKE_TOKEN}`,
      { message: `failed /bot${FAKE_TOKEN}/x`, config: { url: `/bot${FAKE_TOKEN}/x` } },
      Object.assign(Object.create(null), { message: FAKE_TOKEN }),
      undefined,
      null,
    ]) {
      const scrubbed = scrubTelegramError(thrown, [FAKE_TOKEN]);
      expect(scrubbed).toBeInstanceOf(Error);
      expect(everywhere(scrubbed)).not.toContain('AAFAKEFAKE');
    }
  });

  it('survives a frozen error and a circular cause', () => {
    const frozen: any = new Error(`x ${FAKE_TOKEN}`);
    Object.freeze(frozen);
    expect(everywhere(scrubTelegramError(frozen, [FAKE_TOKEN]))).not.toContain('AAFAKEFAKE');

    const a: any = new Error(`a ${FAKE_TOKEN}`);
    const b: any = new Error(`b ${FAKE_TOKEN}`);
    a.cause = b;
    b.cause = a;
    expect(everywhere(scrubTelegramError(a, [FAKE_TOKEN]))).not.toContain('AAFAKEFAKE');
  });
});

describe('assertNotPlatformBotToken', () => {
  const saved = process.env.TELEGRAM_TOKEN;
  afterEach(() => {
    if (saved === undefined) delete process.env.TELEGRAM_TOKEN;
    else process.env.TELEGRAM_TOKEN = saved;
  });

  it('refuses the platform bot and allows any other token or none', () => {
    process.env.TELEGRAM_TOKEN = FAKE_TOKEN;
    expect(() => assertNotPlatformBotToken(FAKE_TOKEN)).toThrow(TelegramSecurityError);
    expect(() => assertNotPlatformBotToken(FAKE_TOKEN)).toThrow(/not available/);
    expect(assertNotPlatformBotToken('555555555:AAcustomer')).toBe('555555555:AAcustomer');
    expect(assertNotPlatformBotToken('')).toBe('');
    delete process.env.TELEGRAM_TOKEN;
    expect(assertNotPlatformBotToken(FAKE_TOKEN)).toBe(FAKE_TOKEN);
  });

  it('never puts the token in the refusal', () => {
    process.env.TELEGRAM_TOKEN = FAKE_TOKEN;
    try {
      assertNotPlatformBotToken(FAKE_TOKEN);
    } catch (err) {
      expect(everywhere(err)).not.toContain('AAFAKEFAKE');
    }
  });
});

describe('resolveLocalUpload', () => {
  let root: string;
  let outside: string;
  beforeEach(() => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-sec-'));
    root = path.join(base, 'uploads');
    outside = path.join(base, 'outside');
    fs.mkdirSync(path.join(root, 'org/2026'), { recursive: true });
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(root, 'org/2026/pic.png'), 'png');
    fs.writeFileSync(path.join(root, 'org/2026/with space.png'), 'png');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
    fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'org/link-out.png'));
    fs.symlinkSync(outside, path.join(root, 'org/dir-out'));
    fs.symlinkSync(path.join(root, 'org/2026/pic.png'), path.join(root, 'org/link-in.png'));
  });
  afterEach(() => {
    fs.rmSync(path.dirname(root), { recursive: true, force: true });
  });

  it('accepts a regular file inside the directory (also with a query, a fragment, an encoded space and a symlink that stays inside)', () => {
    const real = fs.realpathSync(path.join(root, 'org/2026/pic.png'));
    expect(resolveLocalUpload('org/2026/pic.png', root).realPath).toBe(real);
    expect(resolveLocalUpload('org/2026/pic.png?x=1#f', root).realPath).toBe(real);
    expect(resolveLocalUpload('org/2026/with%20space.png', root).name).toBe('with space.png');
    expect(resolveLocalUpload('org/link-in.png', root).realPath).toBe(real);
  });

  it.each([
    ['plain dot-dot', '../outside/secret.txt'],
    ['nested dot-dot', 'org/../../outside/secret.txt'],
    ['encoded dot-dot', '%2e%2e/outside/secret.txt'],
    ['upper-case encoded', '%2E%2E/outside/secret.txt'],
    ['encoded slash', '..%2foutside%2fsecret.txt'],
    ['double encoded', '%252e%252e/outside/secret.txt'],
    ['triple encoded', '%25252e%25252e/outside/secret.txt'],
    ['backslash', '..\\outside\\secret.txt'],
    ['encoded backslash', '..%5coutside%5csecret.txt'],
    ['NUL byte', 'org/2026/pic.png\u0000.txt'],
    ['encoded NUL', 'org/2026/pic.png%00.txt'],
    ['control character', 'org/2026/pic\n.png'],
    ['absolute path', '/etc/passwd'],
    ['encoded absolute path', '%2fetc%2fpasswd'],
    ['empty segment', 'org//2026/pic.png'],
    ['dot segment', 'org/./2026/pic.png'],
    ['drive letter', 'C:/Windows/win.ini'],
    ['empty', ''],
    ['bad percent encoding', '%E0%A4%A'],
    ['percent left after decoding', '%2525'],
  ])('refuses %s', (_name, input) => {
    expect(() => resolveLocalUpload(input, root)).toThrow(TelegramSecurityError);
  });

  it('refuses a symlinked file and a symlinked directory that point outside the directory', () => {
    expect(() => resolveLocalUpload('org/link-out.png', root)).toThrow(/outside the upload directory/);
    expect(() => resolveLocalUpload('org/dir-out/secret.txt', root)).toThrow(/outside the upload directory/);
  });

  it('refuses a missing file, a directory and a sibling directory with the same prefix', () => {
    expect(() => resolveLocalUpload('org/2026/missing.png', root)).toThrow(/not found/);
    expect(() => resolveLocalUpload('org/2026', root)).toThrow(/not a file/);
    // `uploads-evil` shares the string prefix of `uploads`
    fs.mkdirSync(`${root}-evil`);
    fs.writeFileSync(path.join(`${root}-evil`, 'x.png'), 'x');
    fs.symlinkSync(`${root}-evil`, path.join(root, 'evil'));
    expect(() => resolveLocalUpload('evil/x.png', root)).toThrow(/outside the upload directory/);
    fs.rmSync(`${root}-evil`, { recursive: true, force: true });
  });

  it('never puts the host path in the refusal', () => {
    for (const input of ['org/link-out.png', 'org/2026/missing.png', '../x']) {
      try {
        resolveLocalUpload(input, root);
        throw new Error('expected a refusal');
      } catch (err) {
        expect(String((err as Error).message)).not.toContain(root);
      }
    }
  });
});

describe('assertHttpsMediaUrl', () => {
  it('accepts an https URL', () => {
    expect(assertHttpsMediaUrl('https://cdn.example.com/a/b.jpg?x=1').hostname).toBe(
      'cdn.example.com'
    );
  });

  it.each([
    'http://cdn.example.com/a.jpg',
    'file:///etc/passwd',
    'ftp://cdn.example.com/a.jpg',
    'data:image/png;base64,AAAA',
    'javascript:alert(1)',
    'gopher://x/',
    '//cdn.example.com/a.jpg',
    '/uploads/a.jpg',
    'uploads/a.jpg',
    '/etc/passwd',
    'https://user:pw@cdn.example.com/a.jpg',
    'https://cdn.example.com\\@evil.example/a.jpg',
    'https://cdn.example.com/a b.jpg',
    'https://cdn.example.com/a\u0000.jpg',
    'https://cdn.example.com/a\n.jpg',
    `https://cdn.example.com/${'a'.repeat(2100)}`,
    'https://',
    '',
  ])('refuses %j', (input) => {
    expect(() => assertHttpsMediaUrl(input)).toThrow(TelegramSecurityError);
  });
});

describe('text helpers', () => {
  it('counts what Telegram counts: visible characters after tags and entities', () => {
    expect(telegramVisibleLength('<b>hi</b> &amp; &lt;you&gt;')).toBe('hi & <you>'.length);
    expect(telegramVisibleLength('<a href="https://x.example/a?b=1">x</a>')).toBe(1);
    expect(telegramVisibleLength('😀😀')).toBe(2);
    expect(telegramVisibleLength('a'.repeat(1024))).toBe(1024);
  });

  it('cleans file names', () => {
    expect(safeMediaFilename('a/b/c.png')).toBe('c.png');
    expect(safeMediaFilename('a\\b\\c"<>|.png')).toBe('c____.png');
    expect(safeMediaFilename('')).toBe('file');
    expect(safeMediaFilename(undefined)).toBe('file');
    expect(safeMediaFilename('x'.repeat(500)).length).toBe(120);
  });
});
