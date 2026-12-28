// The only public listener of the hosted SmartCut. It signs users in with the host site's one-use token (exchange.js), then proxies
// each request to that user's own editor (pool.mjs). An editor runs its user's code, so nothing it sends back may change the gate's
// cookies or headers.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { Transform } from 'node:stream';
import { createLimits, isRender, needsRoom, under } from './limits.mjs';
import { BusyError } from './pool.mjs';
import { signSession, userKey, verifySession, verifyToken } from './token.mjs';

const SESSION_SECONDS = 12 * 60 * 60;
const LAST_SECONDS = 365 * 24 * 60 * 60;
// The editor's one page is a few KB.
const MAX_HTML = 1024 * 1024;
const UNREAD_BODY_MS = 10_000;
const BUILT_FILE_SECONDS = 24 * 60 * 60;
const OUTSIDE = 'SmartCut opens only inside the SmartVideo site';
const REOPEN = 'Reopen SmartCut to keep editing';
const STORAGE_FULL = 'Your SmartCut storage is full. Delete some media and try again';
const DISK_FULL = 'SmartCut is full, try again later';
const EXPORT_BUSY = 'Another export is running, try again in a few minutes';
const STILLS_BUSY = 'Too many previews at once, try again in a moment';
// An answer about a job is small. More than this is not one.
const MAX_JOB_ANSWER = 1024 * 1024;
const POLL_MS = 5000;
const SHIM = readFileSync(new URL('shim.js', import.meta.url), 'utf8');
const EXCHANGE = readFileSync(new URL('exchange.js', import.meta.url), 'utf8');
// A token is a few hundred bytes.
const MAX_TOKEN = 4096;
const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer',
  'transfer-encoding', 'upgrade'];
// Never passed to an editor: cookies (the session is one), the gate's own headers, and anything that would make it answer with
// compressed or cached HTML, which could not carry the shim.
const NOT_FORWARDED = [...HOP_BY_HOP, 'cookie', 'x-sc-editor', 'x-sc-user', 'accept-encoding', 'if-none-match', 'if-modified-since',
  'expect'];
// Never passed to a browser from an editor.
const NOT_RETURNED = [...HOP_BY_HOP, 'set-cookie', 'clear-site-data', 'content-security-policy-report-only', 'x-frame-options',
  'cross-origin-opener-policy', 'cross-origin-opener-policy-report-only',
  'service-worker-allowed', 'strict-transport-security', 'alt-svc', 'x-sc-gate', 'nel', 'report-to', 'reporting-endpoints'];
// Built files, the same for every user, which this browser may keep. Everything else is one user's and must not be stored.
const SHARED_FILES = /^\/(assets|fonts|models)\//;

const cookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`;

/** Every value sent for a cookie name. Never throws, whatever the header holds. */
function cookiesNamed(req, name) {
  return String(req.headers.cookie ?? '').split(';').flatMap((part) => {
    const at = part.indexOf('=');
    return at > 0 && part.slice(0, at).trim() === name ? [part.slice(at + 1).trim()] : [];
  });
}

// A refusal that the frame shows as its page needs its own colours: plain text would be dark on the site's dark background.
const AS_PAGE = ['document', 'iframe'];
// Every user's editor has this one origin. A page that one user's editor wrote, open as a tab of its own, could open the site and
// read the frame of whoever is signed in there. So nothing here is shown as a tab, and what is shown is cut off from the tabs it
// opens (or was opened by). The second also covers browsers too old to send Sec-Fetch-Dest: those are let in, or they could not
// use the frame either.
const OPENER_POLICY = 'same-origin';
const page = (text) => '<!doctype html><meta charset="utf-8"><title>SmartCut</title>'
  + '<body style="margin:0;padding:64px 24px;background:#111214;color:#fff;font:600 16px system-ui,sans-serif;text-align:center">'
  + `<p>${text}</p>`;

/** The page that signs a user in, and the policy under which it runs that one script and asks nothing but the gate. */
function exchangePage(siteOrigins, framing) {
  const config = JSON.stringify({ siteOrigins, reopen: REOPEN }).replaceAll('<', '\\u003c');
  const script = `(() => {\n${EXCHANGE}\nsmartcutExchange(window, ${config});\n})();`;
  return {
    html: page('').replace('<p></p>', '') + `<script>${script}</script>`,
    policy: `default-src 'none'; script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'; style-src 'unsafe-inline'; `
      + `connect-src 'self'; base-uri 'none'; form-action 'none'; ${framing}`,
  };
}

/** The whole body as text, or null if it is longer than `most` bytes or does not arrive in time. */
function readText(req, most, ms) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    const done = (text) => {
      clearTimeout(timer);
      req.off('data', take);
      resolve(text);
    };
    const take = (chunk) => {
      size += chunk.length;
      if (size > most) done(null);
      else chunks.push(chunk);
    };
    const timer = setTimeout(() => done(null), ms);
    req.on('data', take);
    req.once('end', () => done(Buffer.concat(chunks).toString('utf8')));
    req.once('close', () => done(null));
  });
}

const hasBody = (req) => req.headers['content-length'] !== undefined || req.headers['transfer-encoding'] !== undefined;

function withShim(html, user, siteOrigins) {
  const config = JSON.stringify({ user, siteOrigins }).replaceAll('<', '\\u003c');
  const script = `<script>(() => {\n${SHIM}\nsmartcutShim(window, ${config});\n})();</script>`;
  // First in <head>, so that it runs before anything of the page does.
  const at = /<head(\s[^>]*)?>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  const end = at ? at.index + at[0].length : 0;
  return html.slice(0, end) + script + html.slice(end);
}

function requestHeaders(req, editorSecret) {
  const headers = { ...req.headers };
  // A header named by Connection is for this hop only; the ones that frame the request stay.
  for (const name of String(req.headers.connection ?? '').toLowerCase().split(',').map((n) => n.trim())) {
    if (name !== 'host' && name !== 'content-length') delete headers[name];
  }
  for (const name of NOT_FORWARDED) delete headers[name];
  // Said again: without it Node sends a DELETE body unframed, and the editor would read it as the next request.
  if (req.headers['transfer-encoding'] !== undefined) headers['transfer-encoding'] = 'chunked';
  headers['x-sc-editor'] = editorSecret;
  // An editor that answers before an upload has ended would otherwise drop the socket, and its answer with it. The gate closes it.
  headers.connection = 'keep-alive';
  return headers;
}

/** Calls `done` with the answer's JSON, or null if it is none or too large. Listens beside whatever else reads `from`. */
function readJson(from, done) {
  const chunks = [];
  let size = 0;
  from.on('data', (chunk) => {
    size += chunk.length;
    if (size <= MAX_JOB_ANSWER) chunks.push(chunk);
  });
  from.on('end', () => {
    let value = null;
    try { if (size <= MAX_JOB_ANSWER) value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not one */ }
    done(value);
  });
}

/** `pool` is createPool(), `users` is openUsers(). `limitOptions` are createLimits()'s timings. */
export function createGate({
  secret, publicOrigin, siteOrigins, pool, users, quota, limitOptions, now = Date.now, unreadBodyMs = UNREAD_BODY_MS,
}) {
  const { origin, host } = new URL(publicOrigin);
  const sites = siteOrigins.map((site) => new URL(site).origin);
  const framing = `frame-ancestors ${sites.join(' ') || "'none'"}`;
  const signIn = exchangePage(sites, framing);
  const used = new Map(); // token jti -> its exp, for as long as the token would still verify

  /** The status of a job, asked of the editor that runs it: never through the pool, which would start a new one. */
  function pollJob(_key, renderId, { port, secret: editorSecret }) {
    return new Promise((resolve, reject) => {
      const poll = httpRequest({
        host: '127.0.0.1', port, path: `/export/job/${encodeURIComponent(renderId)}`, agent: false,
        headers: { host, 'x-sc-editor': editorSecret }, signal: AbortSignal.timeout(POLL_MS),
      }, (from) => {
        from.on('error', reject);
        if (from.statusCode === 404) { from.resume(); resolve('missing'); return; }
        readJson(from, (job) => {
          if (from.statusCode === 200 && typeof job?.status === 'string') resolve(job.status);
          else reject(new Error(`The editor answered ${from.statusCode} about a job`));
        });
      });
      poll.on('error', reject);
      poll.end();
    });
  }

  const limits = createLimits({
    ...limitOptions, quota, pollJob,
    usedBytes: (key) => users.usedBytes(key),
    known: (sub) => users.has(sub),
    freeBytes: () => users.freeBytes(),
    hold: (key) => pool.hold(key),
    stopEditor: (key) => pool.release(key),
  });

  /** Throws away what is left of a request's body, but does not wait for it without limit. */
  function discard(req) {
    req.unpipe();
    req.resume();
    if (!req.complete) setTimeout(() => { if (!req.complete) req.socket.destroy(); }, unreadBodyMs).unref();
  }

  /** A short answer of the gate's own. Every `text` is one of the gate's or the pool's constants, so none needs escaping. */
  function reply(req, res, status, text = '', headers = {}) {
    if (res.headersSent || res.destroyed) { res.destroy(); return; }
    const shown = status >= 400 && AS_PAGE.includes(req.headers['sec-fetch-dest']);
    res.writeHead(status, {
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers,
      ...(shown ? { 'Content-Type': 'text/html; charset=utf-8' } : {}),
    }).end(shown ? page(headers['Content-Type'] === 'application/json' ? JSON.parse(text).error : text) : text);
    discard(req);
  }

  async function exchange(req, res) {
    if (req.method === 'GET') {
      reply(req, res, 200, signIn.html, {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': signIn.policy, 'Referrer-Policy': 'no-referrer',
      });
      return;
    }
    if (req.method !== 'POST') { reply(req, res, 405); return; }
    // Only the page above may sign anyone in. Another site's page or form names itself here (or, in a browser too old for that, says
    // nothing), and is refused before its token counts as used.
    if (req.headers.origin !== origin || (req.headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin') {
      reply(req, res, 403, 'Forbidden');
      return;
    }
    const claims = verifyToken(await readText(req, MAX_TOKEN, unreadBodyMs), secret, origin, now());
    for (const [jti, exp] of used) if (exp <= Math.floor(now() / 1000)) used.delete(jti);
    if (!claims || used.has(claims.jti)) { reply(req, res, 401, REOPEN); return; }
    used.set(claims.jti, claims.exp);
    const key = userKey(claims.sub);
    const last = cookiesNamed(req, '__Host-sc_last');
    reply(req, res, 204, '', {
      'Set-Cookie': [cookie('__Host-sc_session', signSession(claims.sub, secret, origin, now()), SESSION_SECONDS), cookie('__Host-sc_last', key, LAST_SECONDS)],
      // The browser may hold another user's data for this address. A second __Host-sc_last is not the gate's doing, so it counts as that.
      ...(last.length === 1 && last[0] === key ? {} : { 'Clear-Site-Data': '"cache", "storage"' }),
    });
  }

  function logout(req, res) {
    if (req.method !== 'POST') { reply(req, res, 405); return; }
    if (!sites.includes(req.headers.origin)) { reply(req, res, 403); return; }
    reply(req, res, 204, '', {
      'Set-Cookie': cookie('__Host-sc_session', '', 0),
      'Access-Control-Allow-Origin': req.headers.origin,
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    });
  }

  /** Passes the editor's answer on. */
  function respond(req, res, from, path, key) {
    const headers = { ...from.headers };
    for (const name of Object.keys(headers)) {
      if (NOT_RETURNED.includes(name) || name.startsWith('access-control-')) delete headers[name];
    }
    // Every policy applies, so the editor's own can only narrow the gate's.
    headers['content-security-policy'] = [headers['content-security-policy'], framing].filter(Boolean);
    // Said by the gate alone: an editor's "public" would let a proxy on the way serve one user's editor to another.
    headers['cache-control'] = SHARED_FILES.test(path) && [200, 206, 304].includes(from.statusCode)
      ? `private, max-age=${BUILT_FILE_SECONDS}`
      : 'private, no-store';

    const html = /^\s*(text\/html|application\/xhtml\+xml)/i.test(headers['content-type'] ?? '')
      && ![204, 206, 304].includes(from.statusCode);
    if (html) {
      // The page names its user, so no copy of it is kept.
      headers['cache-control'] = 'private, no-store';
      for (const name of ['content-length', 'etag', 'last-modified', 'accept-ranges']) delete headers[name];
    }
    if (!html || req.method === 'HEAD') {
      res.writeHead(from.statusCode, headers);
      res.flushHeaders();
      from.on('error', () => res.destroy());
      from.pipe(res);
      return;
    }

    const refuse = () => { from.destroy(); reply(req, res, 502, 'SmartCut could not show this page'); };
    if ((from.headers['content-encoding'] ?? 'identity') !== 'identity') { refuse(); return; }
    const chunks = [];
    let size = 0;
    from.on('error', () => res.destroy());
    from.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_HTML) refuse();
      else chunks.push(chunk);
    });
    from.on('end', () => {
      if (res.headersSent || res.destroyed) return;
      try {
        const body = Buffer.from(withShim(Buffer.concat(chunks).toString('utf8'), key, sites));
        res.writeHead(from.statusCode, { ...headers, 'content-length': body.length }).end(body);
      } catch { refuse(); }
    });
  }

  /** An answer the editor's own pages can show: they read `error` from JSON. */
  const refusal = (req, res, status, error) => reply(req, res, status, JSON.stringify({ error }), { 'Content-Type': 'application/json' });

  async function proxy(req, res, path, sub) {
    const userId = userKey(sub);
    const adds = needsRoom(req.method, path);
    if (adds && limits.diskLow()) { refusal(req, res, 503, DISK_FULL); return; }
    const grant = adds ? limits.allowUpload(userId, req) : undefined;
    if (grant === null) { refusal(req, res, 413, STORAGE_FULL); return; }
    const render = isRender(req.method, path);
    let slot;
    let turn;
    let editor;
    // For a request that goes no further.
    const drop = () => {
      slot?.finish();
      turn?.();
      grant?.done(false);
    };
    try {
      if (render) {
        slot = await limits.exportStarted(userId);
        if (!slot) { drop(); refusal(req, res, 409, EXPORT_BUSY); return; }
      }
      if (req.method === 'POST' && under(path, '/render-still')) {
        turn = await limits.stillTurn(userId);
        if (!turn) { drop(); refusal(req, res, 429, STILLS_BUSY); return; }
      }
      if (!req.socket.destroyed) editor = await pool.acquire(sub);
    } catch (error) {
      drop();
      throw error;
    }
    if (!editor || req.socket.destroyed) { drop(); return; }
    const { port, secret: editorSecret, key } = editor;
    if (slot) pool.down(key).then(slot.finish);
    // Held until this exchange is over, however it ends: an upload or a stream can outlast the editor's idle time.
    const release = pool.hold(key);
    let upstream;
    let over = false;
    let kept = false; // whether what was sent may now be in the user's folder
    // Both of these can fire for one close: Node closes the response from within the socket's own close.
    const end = () => {
      if (over) return;
      over = true;
      res.off('close', end);
      req.socket.off('close', end);
      release();
      if (!slot?.isJob()) slot?.finish();
      turn?.();
      grant?.done(kept);
      upstream?.destroy();
      discard(req);
    };
    res.once('close', end);
    req.socket.once('close', end);

    const failed = () => reply(req, res, 502, 'The editor did not answer, try again');
    let answered = false;
    // No shared agent: a port is reused by other users' editors.
    upstream = httpRequest({
      host: '127.0.0.1', port, method: req.method, path: req.url, headers: requestHeaders(req, editorSecret), agent: false,
    });
    upstream.on('error', () => { if (!answered) failed(); });
    upstream.on('upgrade', (_response, socket) => { socket.destroy(); failed(); });
    upstream.on('response', (from) => {
      answered = true;
      // The rendering is done; what is left is the download, which its reader could stall for as long as they like.
      if (render === 'request') slot.finish();
      // A 101 without an Upgrade header arrives here, and must not be said to the browser.
      if (from.statusCode < 200) { from.destroy(); failed(); return; }
      kept = from.statusCode < 300;
      // Before respond(), so that the job has the slot before the browser has its answer.
      if (render === 'job' && kept) {
        readJson(from, (job) => {
          if (typeof job?.renderId === 'string' && job.renderId) slot.job(job.renderId, { port, secret: editorSecret });
        });
      }
      try { respond(req, res, from, path, key); } catch { from.destroy(); failed(); }
    });
    if (!hasBody(req)) { upstream.end(); return; }
    if (!grant) { req.pipe(upstream); return; }
    const meter = new Transform({
      transform(chunk, _encoding, done) {
        if (grant.take(chunk.length)) { done(null, chunk); return; }
        answered = true; // the editor's side of this is now of no interest
        refusal(req, res, 413, STORAGE_FULL);
        upstream.destroy();
      },
    });
    req.pipe(meter).pipe(upstream);
  }

  async function handle(req, res) {
    res.setHeader('Content-Security-Policy', framing);
    res.setHeader('Cross-Origin-Opener-Policy', OPENER_POLICY);
    const queryAt = req.url.indexOf('?');
    const path = queryAt < 0 ? req.url : req.url.slice(0, queryAt);
    if (path === '/health') { reply(req, res, 200, 'ok'); return; }
    if (req.headers.host?.toLowerCase() !== host) { reply(req, res, 421, 'Wrong address'); return; }
    if (!path.startsWith('/')) { reply(req, res, 400); return; }
    if (req.headers['sec-fetch-dest'] === 'document') { reply(req, res, 403, OUTSIDE); return; }
    // A service worker would stay in the browser and see the next user's requests.
    if (req.headers['service-worker'] !== undefined) { reply(req, res, 403); return; }
    if (path === '/_gate/exchange') { await exchange(req, res); return; }
    if (path === '/_gate/logout') { logout(req, res); return; }

    const sessions = cookiesNamed(req, '__Host-sc_session').map((value) => verifySession(value, secret, origin, now())).filter(Boolean);
    const [session] = sessions;
    // Genuine sessions of two users cannot both be the gate's doing, so neither is believed.
    if (!session || sessions.some((other) => other.sub !== session.sub)) { reply(req, res, 401, REOPEN, { 'x-sc-gate': 'reopen' }); return; }
    if (path.startsWith('/_gate/')) { reply(req, res, 404); return; }
    // External MCP renders inside the editor, past the export limit, so hosted users do not get it.
    if (under(path, '/api/external-mcp')) { reply(req, res, 404); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if (req.headers.origin !== origin) { reply(req, res, 403, 'Forbidden'); return; }
      // The tab was opened by whoever is named here; the cookie may since have become someone else's.
      if (req.headers['x-sc-user'] !== userKey(session.sub)) {
        reply(req, res, 409, 'SmartCut was opened again, reload the page', { 'x-sc-gate': 'reload' });
        return;
      }
    }
    if (!limits.admits(session.sub)) { refusal(req, res, 503, DISK_FULL); return; }
    await proxy(req, res, path, session.sub);
  }

  const gate = createServer((req, res) => {
    req.on('error', () => {});
    res.on('error', () => {});
    handle(req, res).catch((error) => {
      if (error instanceof BusyError) { reply(req, res, 503, error.message); return; }
      console.error('[gate]', error?.message ?? error);
      reply(req, res, 502, 'SmartCut could not start, try again');
    });
  });
  // The editor uses no websockets, so there is nothing to upgrade to.
  gate.on('upgrade', (_req, socket) => {
    socket.on('error', () => {});
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n', () => socket.destroy());
  });
  // Uploads may take longer than Node's five minutes. The limit on receiving headers stays.
  gate.requestTimeout = 0;
  gate.once('close', () => limits.close());
  return gate;
}
