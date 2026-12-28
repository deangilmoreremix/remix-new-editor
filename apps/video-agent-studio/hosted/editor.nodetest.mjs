import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { requireSecret, routeSelfCalls, seedSaved } from './editor.mjs';

const PUBLIC = 'https://editor.test';
const SECRET = 'editor-secret';

/** Puts a recording fetch in place of the real one and routes self calls over it. */
function routed(t, port = 4321) {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const calls = [];
  globalThis.fetch = async (...args) => { calls.push(args); return new Response('ok'); };
  routeSelfCalls(port, SECRET, PUBLIC);
  return calls;
}

test('a call to the editor\'s own /llm goes over loopback with the secret', async (t) => {
  const calls = routed(t);
  const abort = new AbortController();
  const init = { method: 'POST', headers: { origin: 'http://editor.test', 'x-openchatcut-provider': 'openai', host: 'editor.test' },
    body: '{"a":1}', signal: abort.signal, redirect: 'follow' };
  for (const input of ['http://editor.test/llm/v1?x=1', new URL('http://editor.test/llm/v1?x=1'),
    new Request('http://editor.test/llm/v1?x=1')]) await fetch(input, init);
  await fetch(new Request('http://editor.test/llm/v1?x=1', init));
  assert.equal(calls.length, 4);
  for (const [input, options] of calls) {
    const sent = new Request(input, options);
    assert.equal(sent.url, 'http://127.0.0.1:4321/llm/v1?x=1');
    assert.equal(sent.method, 'POST');
    assert.equal(sent.headers.get('origin'), 'http://127.0.0.1:4321');
    assert.equal(sent.headers.get('x-sc-editor'), SECRET);
    assert.equal(sent.headers.get('x-openchatcut-provider'), 'openai');
    assert.equal(sent.headers.get('host'), null);
    assert.equal(options.redirect, 'error');
    assert.equal(await sent.text(), '{"a":1}');
  }
  abort.abort();
  assert.ok(calls.every(([, options]) => options.signal.aborted));
});

test('every other call is passed on untouched, without the secret', async (t) => {
  const calls = routed(t);
  const init = { method: 'POST', body: 'x' };
  const inputs = ['https://api.openai.com/v1', 'http://editor.test/api/keys', 'http://editor.test/llmx/a', 'http://editor.test/llm',
    'http://editor.test/llm/../api/keys', 'http://editor.test/llm/%2e%2e/api/keys', 'https://editor.test/llm/a',
    'http://editor.test:81/llm/a', 'http://editor.test.evil.test/llm/a', 'http://editor.test@evil.test/llm/a',
    new URL('http://other.test/llm/a'), new Request('http://other.test/llm/a', init), '/llm/relative', 'data:,x'];
  for (const input of inputs) await fetch(input, init);
  calls.forEach(([input, options], index) => {
    assert.equal(input, inputs[index]);
    assert.equal(options, init);
  });
  assert.equal(calls.length, inputs.length);
});

test('the routed call passes the secret check, and a redirect is not followed', async (t) => {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push(req.headers);
    if (req.url === '/llm/away') return res.writeHead(307, { Location: 'http://127.0.0.1:1/' }).end();
    req.setEncoding('utf8');
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    return req.on('end', () => res.end(body));
  });
  requireSecret(server, SECRET);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; server.close(); server.closeAllConnections(); });
  routeSelfCalls(server.address().port, SECRET, PUBLIC);
  const reply = await fetch('http://editor.test/llm/chat', { method: 'POST', body: 'hello' });
  assert.equal(reply.status, 200);
  assert.equal(await reply.text(), 'hello');
  assert.equal(seen[0]['content-length'], '5');
  assert.equal(seen[0]['x-sc-editor'], undefined); // the check takes it off before upstream sees it
  await assert.rejects(fetch('http://editor.test/llm/away'), TypeError);
});

// Stands in for upstream's parseEnvText, which needs the app's TypeScript loader. proof.mjs covers the real one.
const parse = (text) => Object.fromEntries(text.split('\n').filter(Boolean).map((line) => line.split('=')));

test('the keys a user saved are there again when their editor starts', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sc-editor-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'settings.env');
  writeFileSync(file, 'LLM_OPENAI_API_KEY=sk-saved\nLLM_OPENAI_MODEL=m\n');
  const seeded = [];
  seedSaved(file, parse, (env) => seeded.push(env));
  assert.deepEqual(seeded, [{ LLM_OPENAI_API_KEY: 'sk-saved', LLM_OPENAI_MODEL: 'm' }]);
});

test('saved settings that cannot be read do not stop the editor', (t) => {
  const logged = t.mock.method(console, 'warn', () => {});
  const dir = mkdtempSync(join(tmpdir(), 'sc-editor-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const none = () => assert.fail('nothing to seed');
  seedSaved(undefined, parse, none);
  seedSaved(join(dir, 'missing'), parse, none);
  assert.equal(logged.mock.callCount(), 0);
  mkdirSync(join(dir, 'folder'));
  assert.equal(spawnSync('mkfifo', [join(dir, 'pipe')]).status, 0); // opening one waits for a writer, for good
  for (const name of ['folder', 'pipe']) seedSaved(join(dir, name), parse, none);
  writeFileSync(join(dir, 'odd'), 'A=1');
  seedSaved(join(dir, 'odd'), parse, () => { throw new Error('invalid'); });
  assert.equal(logged.mock.callCount(), 3);
});
