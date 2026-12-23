#!/usr/bin/env node
/**
 * A controlled, OpenAI-compatible provider for tests. It is NOT a mock of the app: the app's real HTTP client, the real Symfony AI
 * platform and the real agents talk to it over TLS, and it records every request it receives.
 *
 *   node tests/Support/provider-server.mjs --cert c.pem --key k.pem --ready ready.json [--port 0] [--ctl-token t] [--http]
 *
 * It writes {"port":N} to the ready file once it listens. Everything under /__ctl/ is the control channel (needs the header
 * X-Ctl: <token>), the rest is the provider:
 *
 *   GET  <anything>/models            200 {"data":[...]} (401 for a key that contains "INVALID")
 *   POST <anything>/chat/completions  a chat completion (JSON), or SSE when the body says "stream": true
 *
 * Control:
 *   POST /__ctl/script    {"rules":[Rule,...]}  appended; first matching rule with uses left answers (FIFO)
 *   POST /__ctl/reset     clears rules and the request log
 *   GET  /__ctl/requests  the log. Credentials are redacted: `key` is {fingerprint, mask}, never the secret.
 *
 *   Rule = { match?: {path?, method?, key?, keyContains?, stream?, model?, bodyContains?, hasTools?, hasResponseFormat?, lastRole?}, times?: n (default 1; 0 = unlimited),
 *            respond: Response }
 *   Response kinds:
 *     {kind:'chat', content?, toolCalls?:[{name,arguments,id?}], model?, usage?}   completion (JSON or SSE following `stream`)
 *     {kind:'status', status, body?, headers?}                                     any status with a JSON/text body
 *     {kind:'malformed', body?, status?}                                           200 with a body that is not JSON
 *     {kind:'redirect', location, status?}                                         302 to another host
 *     {kind:'slow', delayMs, then: Response}                                       answer after a delay (timeouts)
 *     {kind:'sse-cut', content?}                                                   starts a stream, then drops the socket
 */
import { createServer as https } from 'node:https';
import { createServer as http } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);

const CTL = arg('ctl-token', 'ctl');
let rules = [];
let log = [];
let counter = 0;

const fingerprint = (token) => createHash('sha256').update(token).digest('hex').slice(0, 12);
const mask = (token) => (token.length > 8 ? `${token.slice(0, 3)}…${token.slice(-4)}` : '…');

function bearer(headers) {
  const m = /^Bearer\s+(.+)$/i.exec(String(headers.authorization ?? ''));
  return m ? m[1] : null;
}

function redactedHeaders(headers, token) {
  const out = { ...headers };
  if (out.authorization !== undefined) out.authorization = token ? `Bearer ${mask(token)}` : '<non-bearer authorization>';
  return out;
}

function matches(rule, req) {
  const m = rule.match ?? {};
  if (m.path && !req.path.endsWith(m.path)) return false;
  if (m.method && m.method !== req.method) return false;
  if (m.key !== undefined && m.key !== req.token) return false;
  if (m.keyContains && !(req.token ?? '').includes(m.keyContains)) return false;
  if (m.stream !== undefined && Boolean(req.json?.stream) !== m.stream) return false;
  if (m.model && req.json?.model !== m.model) return false;
  if (m.bodyContains && !req.raw.includes(m.bodyContains)) return false;
  if (m.hasTools !== undefined && Array.isArray(req.json?.tools) !== m.hasTools) return false;
  if (m.hasResponseFormat !== undefined && Boolean(req.json?.response_format) !== m.hasResponseFormat) return false;
  if (m.lastRole && (req.json?.messages ?? []).at(-1)?.role !== m.lastRole) return false;
  return true;
}

function completion(model, message, usage) {
  return {
    id: `chatcmpl-test-${counter}`,
    object: 'chat.completion',
    created: 1760000000,
    model: model ?? 'gpt-test',
    choices: [{ index: 0, message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }],
    usage: usage ?? { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
  };
}

function messageOf(r) {
  const message = { role: 'assistant', content: r.toolCalls ? null : (r.content ?? 'Test reply.') };
  if (r.toolCalls) {
    message.tool_calls = r.toolCalls.map((t, i) => ({
      id: t.id ?? `call_test_${counter}_${i}`,
      type: 'function',
      function: { name: t.name, arguments: typeof t.arguments === 'string' ? t.arguments : JSON.stringify(t.arguments ?? {}) },
    }));
  }
  return message;
}

function sse(res, model, r, { cut = false } = {}) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  const chunk = (delta, finish = null, extra = {}) =>
    `data: ${JSON.stringify({ id: `chatcmpl-test-${counter}`, object: 'chat.completion.chunk', created: 1760000000, model: model ?? 'gpt-test', choices: [{ index: 0, delta, finish_reason: finish }], ...extra })}\n\n`;
  res.write(chunk({ role: 'assistant', content: '' }));
  if (r.toolCalls) {
    r.toolCalls.forEach((t, i) => {
      res.write(chunk({ tool_calls: [{ index: i, id: t.id ?? `call_test_${counter}_${i}`, type: 'function', function: { name: t.name, arguments: typeof t.arguments === 'string' ? t.arguments : JSON.stringify(t.arguments ?? {}) } }] }));
    });
    res.write(chunk({}, 'tool_calls'));
  } else {
    const words = String(r.content ?? 'Test reply.').split(/(?<= )/);
    const upto = cut ? Math.max(1, Math.floor(words.length / 2)) : words.length;
    for (const w of words.slice(0, upto)) res.write(chunk({ content: w }));
    if (cut) {
      // Let the client read what was sent before the connection drops mid-answer.
      setTimeout(() => res.socket.destroy(), 200);
      return;
    }
    res.write(chunk({}, 'stop'));
  }
  res.write(`data: ${JSON.stringify({ id: `chatcmpl-test-${counter}`, object: 'chat.completion.chunk', created: 1760000000, model: model ?? 'gpt-test', choices: [], usage: r.usage ?? { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 } })}\n\n`);
  res.end('data: [DONE]\n\n');
}

function respond(res, req, r) {
  switch (r.kind) {
    case 'chat':
      if (req.json?.stream) return sse(res, r.model ?? req.json?.model, r);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(completion(r.model ?? req.json?.model, messageOf(r), r.usage)));
    case 'status':
      res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers ?? {}) });
      return res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? { error: { message: `status ${r.status}`, type: 'test' } }));
    case 'malformed':
      res.writeHead(r.status ?? 200, { 'content-type': 'application/json' });
      return res.end(r.body ?? '{"choices": [ {"message": ');
    case 'redirect':
      res.writeHead(r.status ?? 302, { location: r.location, 'content-type': 'text/plain' });
      return res.end('moved');
    case 'sse-cut':
      return sse(res, req.json?.model, { content: r.content ?? 'one two three four five six ' }, { cut: true });
    case 'slow':
      return void setTimeout(() => respond(res, req, r.then), r.delayMs);
    default:
      res.writeHead(500);
      return res.end('unknown rule kind');
  }
}

function defaultAnswer(res, req) {
  if (req.token === null) {
    res.writeHead(401, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: { message: 'You didn\'t provide an API key.', type: 'invalid_request_error', code: null } }));
  }
  if (req.token.includes('INVALID')) {
    res.writeHead(401, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: { message: 'Incorrect API key provided.', type: 'invalid_request_error', code: 'invalid_api_key' } }));
  }
  if (req.method === 'GET' && req.path.endsWith('/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ object: 'list', data: [{ id: 'gpt-test', object: 'model' }] }));
  }
  return respond(res, req, { kind: 'chat', content: 'Default test reply.' });
}

function control(req, res, body) {
  if (req.headers['x-ctl'] !== CTL) {
    res.writeHead(403);
    return res.end();
  }
  const url = new URL(req.url, 'http://x');
  res.setHeader('content-type', 'application/json');
  if (url.pathname === '/__ctl/script' && req.method === 'POST') {
    const parsed = JSON.parse(body || '{}');
    for (const rule of parsed.rules ?? []) rules.push({ ...rule, left: rule.times === 0 ? Infinity : (rule.times ?? 1) });
    return res.end(JSON.stringify({ rules: rules.length }));
  }
  if (url.pathname === '/__ctl/reset' && req.method === 'POST') {
    rules = [];
    log = [];
    counter = 0;
    return res.end('{}');
  }
  if (url.pathname === '/__ctl/requests') return res.end(JSON.stringify(log));
  res.writeHead(404);
  return res.end('{}');
}

const handler = (req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    if (req.url.startsWith('/__ctl/')) return control(req, res, body);

    const url = new URL(req.url, 'http://x');
    const token = bearer(req.headers);
    let json = null;
    try { json = body ? JSON.parse(body) : null; } catch { json = null; }
    ++counter;
    const entry = {
      n: counter,
      method: req.method,
      path: url.pathname,
      query: url.search,
      headers: redactedHeaders(req.headers, token),
      key: token === null ? null : { fingerprint: fingerprint(token), mask: mask(token) },
      // The body is logged as received; a body that contains the credential itself would be a defect, so flag it.
      bodyContainsCredential: token !== null && body.includes(token),
      urlContainsCredential: token !== null && req.url.includes(token),
      body: json ?? (body || null),
    };
    log.push(entry);
    const view = { method: req.method, path: url.pathname, token, json, raw: body };
    const rule = rules.find((r) => r.left > 0 && matches(r, view));
    if (rule) {
      rule.left -= 1;
      return respond(res, view, rule.respond);
    }
    return defaultAnswer(res, view);
  });
};

const server = flag('http')
  ? http(handler)
  : https({ cert: readFileSync(arg('cert')), key: readFileSync(arg('key')) }, handler);
server.listen(Number(arg('port', '0')), '127.0.0.1', () => {
  writeFileSync(arg('ready'), JSON.stringify({ port: server.address().port }));
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
