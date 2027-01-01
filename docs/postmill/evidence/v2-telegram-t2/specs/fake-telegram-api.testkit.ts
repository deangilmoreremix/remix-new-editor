// A LOCAL fake of the Telegram Bot API (plain http on 127.0.0.1) for tests and local rigs ONLY (patch 0021). It speaks just enough of
// the protocol for the Telegram provider: getMe, getChat, getChatMember, sendMessage, sendPhoto, sendVideo, sendDocument,
// sendMediaGroup, getUpdates, deleteMessage. It records every request so a test can assert exactly what was sent. It is NOT Telegram:
// it proves the provider's code paths, not the platform's behaviour. No token, chat or message in it is real.
//
// The provider reaches it only through the explicit test seam of `createSecureTelegramBot(token, opts, { baseApiUrl })`, which is
// honoured only for http://127.0.0.1 or localhost, without credentials, and never when NODE_ENV is "production".
//
// Written in erasable TypeScript only (annotations, no enums or parameter properties) so `node fake-telegram-api.testkit.ts` also runs it.
import * as http from 'node:http';
import type * as net from 'node:net';

export interface FakeRequest {
  method: string;
  token: string;
  fields: Record<string, string>;
  files: Array<{ field: string; filename: string; bytes: number }>;
  at: number;
}
export interface FakeMessage {
  message_id: number;
  chat_id: string;
  kind: string;
  text?: string;
  caption?: string;
  reply_to_message_id?: number;
  media?: string[];
  deleted?: boolean;
}

export interface FakeTelegram {
  base: string;
  port: number;
  requests: FakeRequest[];
  /** every message the fake accepted (sendMessage / sendPhoto / ... / sendMediaGroup items) */
  messages: FakeMessage[];
  /** write requests only (everything but getMe/getChat/getChatMember/getUpdates) */
  writes: () => FakeRequest[];
  pushUpdate: (update: Record<string, unknown>) => void;
  reset: () => void;
  close: () => Promise<void>;
}

const WRITE_METHODS = new Set(['sendMessage', 'sendPhoto', 'sendVideo', 'sendDocument', 'sendMediaGroup', 'deleteMessage']);

const parseMultipart = (body: Buffer, boundary: string) => {
  const fields: Record<string, string> = {};
  const files: FakeRequest['files'] = [];
  const parts = body.toString('latin1').split(`--${boundary}`);
  for (const part of parts) {
    const split = part.indexOf('\r\n\r\n');
    if (split < 0) continue;
    const head = part.slice(0, split);
    const name = /name="([^"]*)"/.exec(head)?.[1];
    if (!name) continue;
    const content = part.slice(split + 4).replace(/\r\n$/, '');
    const filename = /filename="([^"]*)"/.exec(head)?.[1];
    if (filename !== undefined) files.push({ field: name, filename, bytes: content.length });
    else fields[name] = content;
  }
  return { fields, files };
};

export async function startFakeTelegram(
  options: { port?: number; tokens?: string[]; botId?: number; botUsername?: string; chatType?: 'channel' | 'supergroup' | 'group' } = {}
): Promise<FakeTelegram> {
  const tokens = new Set(options.tokens ?? []);
  const botId = options.botId ?? 123456789;
  const botUsername = options.botUsername ?? 'smartsocial_fake_bot';
  const chatType = options.chatType ?? 'channel';
  const requests: FakeRequest[] = [];
  const messages: FakeMessage[] = [];
  let updates: Array<Record<string, unknown>> = [];
  let nextMessage = 1000;
  let nextUpdate = 500;
  const sockets = new Set<net.Socket>();

  const answer = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const chatOf = (id: string) => ({ id: Number(id), type: chatType, title: 'Fake channel', username: 'fake_channel' });
  const record = (kind: string, fields: Record<string, string>, extra: Partial<FakeMessage> = {}): FakeMessage => {
    const m: FakeMessage = {
      message_id: nextMessage++,
      chat_id: String(fields.chat_id ?? ''),
      kind,
      ...(fields.text !== undefined ? { text: fields.text } : {}),
      ...(fields.caption !== undefined ? { caption: fields.caption } : {}),
      ...(fields.reply_to_message_id ? { reply_to_message_id: Number(fields.reply_to_message_id) } : {}),
      ...extra,
    };
    messages.push(m);
    return m;
  };
  const wire = (m: FakeMessage) => ({
    message_id: m.message_id,
    date: Math.floor(Date.now() / 1000),
    chat: chatOf(m.chat_id),
    ...(m.text !== undefined ? { text: m.text } : {}),
    ...(m.caption !== undefined ? { caption: m.caption } : {}),
  });

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const m = /^\/bot([^/]+)\/([A-Za-z]+)$/.exec(url.pathname);
      if (!m) return answer(res, 404, { ok: false, error_code: 404, description: 'Not Found' });
      const [, token, method] = m;
      const ctype = String(req.headers['content-type'] || '');
      let fields: Record<string, string> = {};
      let files: FakeRequest['files'] = [];
      if (ctype.startsWith('multipart/form-data')) {
        const boundary = /boundary=(.+)$/.exec(ctype)?.[1] || '';
        ({ fields, files } = parseMultipart(body, boundary));
      } else if (ctype.includes('application/json')) {
        try {
          for (const [k, v] of Object.entries(JSON.parse(body.toString('utf8') || '{}'))) fields[k] = typeof v === 'string' ? v : JSON.stringify(v);
        } catch {
          return answer(res, 400, { ok: false, error_code: 400, description: 'Bad Request: invalid JSON' });
        }
      } else {
        for (const [k, v] of new URLSearchParams(body.toString('utf8'))) fields[k] = v;
      }
      for (const [k, v] of url.searchParams) if (!(k in fields)) fields[k] = v;
      requests.push({ method, token, fields, files, at: Date.now() });
      if (tokens.size > 0 && !tokens.has(token)) return answer(res, 401, { ok: false, error_code: 401, description: 'Unauthorized' });

      switch (method) {
        case 'getMe':
          return answer(res, 200, { ok: true, result: { id: botId, is_bot: true, first_name: 'SmartSocial Fake', username: botUsername } });
        case 'getChat':
          return answer(res, 200, { ok: true, result: chatOf(fields.chat_id) });
        case 'getChatMember':
          return answer(res, 200, { ok: true, result: { status: 'administrator', user: { id: Number(fields.user_id || botId), is_bot: true } } });
        case 'getChatMemberCount':
        case 'getChatMembersCount':
          return answer(res, 200, { ok: true, result: 42 });
        case 'getUpdates': {
          const offset = Number(fields.offset || 0);
          if (offset) updates = updates.filter((u) => Number(u.update_id) >= offset);
          return answer(res, 200, { ok: true, result: updates.slice(0, Number(fields.limit || 100)) });
        }
        case 'sendMessage': {
          if (!fields.chat_id) return answer(res, 400, { ok: false, error_code: 400, description: 'Bad Request: chat_id is empty' });
          if (!fields.text) return answer(res, 400, { ok: false, error_code: 400, description: 'Bad Request: message text is empty' });
          return answer(res, 200, { ok: true, result: wire(record('text', fields)) });
        }
        case 'sendPhoto':
        case 'sendVideo':
        case 'sendDocument': {
          const kind = method.replace('send', '').toLowerCase();
          const media = fields[kind] ?? files.find((f) => f.field === kind)?.filename ?? '';
          return answer(res, 200, { ok: true, result: wire(record(kind, fields, { media: [String(media)] })) });
        }
        case 'sendMediaGroup': {
          let items: Array<Record<string, unknown>> = [];
          try {
            items = JSON.parse(fields.media || '[]');
          } catch {
            return answer(res, 400, { ok: false, error_code: 400, description: 'Bad Request: media must be JSON' });
          }
          if (items.length < 2 || items.length > 10) return answer(res, 400, { ok: false, error_code: 400, description: 'Bad Request: wrong number of files in the media group' });
          const out = items.map((it, i) =>
            wire(record(String(it.type ?? 'media'), { chat_id: fields.chat_id, ...(i === 0 && typeof it.caption === 'string' ? { caption: String(it.caption) } : {}) }, { media: [String(it.media ?? '')] }))
          );
          return answer(res, 200, { ok: true, result: out });
        }
        case 'deleteMessage': {
          const target = messages.find((x) => x.chat_id === String(fields.chat_id) && x.message_id === Number(fields.message_id));
          if (!target || target.deleted) return answer(res, 400, { ok: false, error_code: 400, description: 'Bad Request: message to delete not found' });
          target.deleted = true;
          return answer(res, 200, { ok: true, result: true });
        }
        default:
          return answer(res, 404, { ok: false, error_code: 404, description: `Not Found: ${method}` });
      }
    });
  });
  server.on('connection', (s: net.Socket) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  const port = (server.address() as net.AddressInfo).port;

  return {
    base: `http://127.0.0.1:${port}`,
    port,
    requests,
    messages,
    writes: () => requests.filter((r) => WRITE_METHODS.has(r.method)),
    pushUpdate: (update) => {
      updates.push({ update_id: nextUpdate++, ...update });
    },
    reset: () => {
      requests.length = 0;
      messages.length = 0;
      updates = [];
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}
