import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('shim.js', import.meta.url), 'utf8');
const smartcutShim = new Function(`${source}\nreturn smartcutShim;`)();
const ORIGIN = 'https://editor.test';
const SITES = ['https://smartvid.test', 'https://go.smartvid.test'];
const USER = 'a'.repeat(32);

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** A stand-in browser window. `answer(url, method)` is what the server says to a fetch. */
function browser({ answer = () => json({}), framed = true } = {}) {
  const log = { fetched: [], posted: [], reloads: 0, banners: [] };
  const listeners = {};
  const timers = new Set();
  let clock = 1_000_000;

  class XHR {
    headers = {};
    events = {};
    status = 0;
    response = {};
    open(method, url) { Object.assign(this, { method, url: String(url) }); }
    setRequestHeader(name, value) { this.headers[name] = value; }
    addEventListener(type, listener) { this.events[type] = listener; }
    getResponseHeader(name) { return this.response[name] ?? null; }
    send(body) { this.body = body; }
  }
  class Encoder {
    static isConfigSupported() { return 'supported'; }
    state = 'unconfigured';
    configure() { this.state = 'configured'; }
    encode() {}
    close() { this.state = 'closed'; }
  }

  const window = {
    location: { href: `${ORIGIN}/?x=1`, origin: ORIGIN, reload: () => { log.reloads += 1; } },
    URL, Headers, Request, Blob,
    Date: { now: () => clock },
    XMLHttpRequest: XHR,
    VideoEncoder: Encoder,
    document: {
      createElement: () => ({ style: {}, setAttribute() {} }),
      body: { appendChild: (element) => log.banners.push(element.textContent) },
    },
    addEventListener: (type, listener) => { listeners[type] = listener; },
    setInterval: (callback) => { const timer = { callback }; timers.add(timer); return timer; },
    clearInterval: (timer) => { timers.delete(timer); },
    async fetch(input, init) {
      const url = new URL(typeof input === 'string' ? input : input.url ?? input.href, window.location.href);
      const method = (init?.method ?? input.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers ?? input.headers);
      log.fetched.push({ input, init, url, method, headers });
      return answer(url, method);
    },
  };
  window.parent = framed ? { postMessage: (message, origin) => log.posted.push({ message, origin }) } : window;
  smartcutShim(window, { user: USER, siteOrigins: SITES });

  return {
    window, log, listeners, timers,
    advance: (ms) => { clock += ms; },
    async tick() { for (const timer of [...timers]) timer.callback(); await settle(); },
    /** The busy messages sent to the first site origin, in order. */
    busy: () => log.posted.filter((p) => p.origin === SITES[0] && p.message.type === 'smartcut.busy').map((p) => p.message.busy),
  };
}

test('same-origin writes by fetch carry the tab\'s user', async () => {
  const { window, log } = browser();
  await window.fetch('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  await window.fetch(`${ORIGIN}/upload`, { method: 'delete' });
  await window.fetch(new URL(`${ORIGIN}/u`), { method: 'PUT', headers: new Headers({ 'x-a': '1' }) });
  await window.fetch(new Request(`${ORIGIN}/r`, { method: 'PATCH', headers: { 'x-b': '2' } }));
  for (const call of log.fetched) assert.equal(call.headers.get('x-sc-user'), USER, call.url.pathname);
  assert.equal(log.fetched[0].headers.get('content-type'), 'application/json');
  assert.equal(log.fetched[0].init.body, '{}');
  assert.equal(log.fetched[2].headers.get('x-a'), '1');
  assert.equal(log.fetched[3].headers.get('x-b'), '2');
});

test('reads and cross-origin calls are left alone', async () => {
  const { window, log } = browser();
  const calls = [['/api/x'], ['/api/x', { method: 'HEAD' }], ['https://api.example.com/v1', { method: 'POST' }],
    ['//other.test/x', { method: 'POST' }], ['http://editor.test/x', { method: 'POST' }]];
  for (const [url, init] of calls) await window.fetch(url, init);
  log.fetched.forEach((call, index) => {
    assert.equal(call.headers.get('x-sc-user'), null, calls[index][0]);
    assert.equal(call.init, calls[index][1]);
  });
});

test('XMLHttpRequest writes are stamped the same way', () => {
  const { window } = browser();
  const make = (method, url) => {
    const xhr = new window.XMLHttpRequest();
    xhr.open(method, url);
    xhr.send('body');
    return xhr;
  };
  assert.equal(make('POST', '/upload').headers['x-sc-user'], USER);
  assert.equal(make('put', `${ORIGIN}/upload`).headers['x-sc-user'], USER);
  assert.equal(make('GET', '/upload').headers['x-sc-user'], undefined);
  assert.equal(make('POST', 'https://s3.example.com/put').headers['x-sc-user'], undefined);
  assert.equal(make('POST', '/upload').body, 'body');
});

test('the gate\'s 409 reloads the tab once; an editor\'s own 409 does not', async () => {
  const gate = browser({ answer: () => json({}, 409, { 'x-sc-gate': 'reload' }) });
  assert.equal((await gate.window.fetch('/x', { method: 'POST' })).status, 409);
  await gate.window.fetch('/x', { method: 'POST' });
  assert.equal(gate.log.reloads, 1);

  const editor = browser({ answer: () => json({}, 409) });
  await editor.window.fetch('/x', { method: 'POST' });
  assert.equal(editor.log.reloads, 0);
});

test('the gate\'s 401 asks to reopen SmartCut, once; a provider\'s 401 does not', async () => {
  const gate = browser({ answer: () => json({}, 401, { 'x-sc-gate': 'reopen' }) });
  await gate.window.fetch('/x');
  await gate.window.fetch('/y', { method: 'POST' });
  assert.deepEqual(gate.log.banners, ['Reopen SmartCut to keep editing']);

  const editor = browser({ answer: () => json({}, 401) });
  await editor.window.fetch('/llm/v1', { method: 'POST' });
  assert.deepEqual(editor.log.banners, []);
});

test('XMLHttpRequest answers from the gate are acted on too', () => {
  const { window, log } = browser();
  for (const action of ['reload', 'reopen']) {
    const xhr = new window.XMLHttpRequest();
    xhr.open('POST', '/upload');
    xhr.send();
    xhr.response = { 'x-sc-gate': action };
    xhr.events.loadend();
  }
  assert.equal(log.reloads, 1);
  assert.deepEqual(log.banners, ['Reopen SmartCut to keep editing']);
});

test('input tells the framing site, at most every 30 s, and only the site origins', () => {
  const { listeners, log, advance } = browser();
  listeners.pointerdown();
  listeners.keydown();
  advance(29_999);
  listeners.pointermove();
  assert.equal(log.posted.length, 2);
  advance(1);
  listeners.wheel();
  assert.equal(log.posted.length, 4);
  assert.deepEqual(log.posted.map((p) => p.origin), [...SITES, ...SITES]);
  for (const { message } of log.posted) assert.deepEqual(message, { type: 'smartcut.active' });
});

test('a page that is not framed posts nothing', () => {
  const { listeners, log } = browser({ framed: false });
  listeners.pointerdown();
  assert.equal(log.posted.length, 0);
});

test('a server render is busy from submission until it ends, polled even if the page does not ask', async () => {
  let status = 'queued';
  const { window, log, busy, tick, timers } = browser({
    answer: (url, method) => (method === 'POST' ? json({ renderId: 'job 1' }) : json({ status })),
  });
  const submitted = window.fetch('/export/job', { method: 'POST', body: '{}' });
  assert.deepEqual(busy(), [true]);
  assert.deepEqual(await (await submitted).json(), { renderId: 'job 1' });
  await settle();
  status = 'running';
  await tick();
  assert.equal(log.fetched.at(-1).url.pathname, '/export/job/job%201');
  assert.deepEqual(busy(), [true]);
  status = 'succeeded';
  await tick();
  assert.equal(timers.size, 0);
  assert.deepEqual(busy(), [true, false]);
});

test('a page closed during an export says it is no longer busy', async () => {
  const { window, busy, listeners } = browser({ answer: () => json({ status: 'running' }) });
  listeners.pagehide();
  await window.fetch('/export/job/j');
  await settle();
  listeners.pagehide();
  assert.deepEqual(busy(), [true, false]);
});

test('a render job ends by status, deletion or being unknown', async () => {
  const endings = {
    failed: (window) => window.fetch('/export/job/j'),
    deleted: (window) => window.fetch('/export/job/j', { method: 'DELETE' }),
    unknown: (window) => window.fetch('/export/job/j'),
  };
  for (const [name, finish] of Object.entries(endings)) {
    let done = false;
    const { window, busy } = browser({
      answer: () => {
        if (!done) return json({ status: 'running' });
        if (name === 'unknown') return json({ error: 'not found' }, 404);
        return name === 'failed' ? json({ status: 'failed' }) : new Response(null, { status: 204 });
      },
    });
    // A reloaded page finds its job again by asking for it.
    await window.fetch('/export/job/j');
    await settle();
    assert.deepEqual(busy(), [true], name);
    done = true;
    await finish(window);
    await settle();
    assert.deepEqual(busy(), [true, false], name);
  }
});

test('a refused or lost export request is not left busy', async () => {
  const refused = browser({ answer: () => json({ error: 'no' }, 422) });
  await refused.window.fetch('/export/job', { method: 'POST' });
  await settle();
  assert.deepEqual(refused.busy(), [true, false]);

  const lost = browser({ answer: () => { throw new TypeError('offline'); } });
  for (const path of ['/export', '/export/stage?name=a.mp4', '/render-clip']) {
    await assert.rejects(lost.window.fetch(path, { method: 'POST' }), TypeError);
  }
  assert.deepEqual(lost.busy(), [true, false, true, false, true, false]);
});

test('an export rendered in the browser is busy while its encoder is open', async () => {
  const { window, busy, tick, timers } = browser();
  assert.equal(window.VideoEncoder.isConfigSupported(), 'supported');
  const first = new window.VideoEncoder({});
  assert.deepEqual(busy(), []);
  first.configure({});
  assert.deepEqual(busy(), [true]);
  first.close();
  assert.deepEqual(busy(), [true, false]);

  const failing = new window.VideoEncoder({});
  failing.configure({});
  failing.state = 'closed'; // an encoder error closes it without close()
  await tick();
  assert.deepEqual(busy(), [true, false, true, false]);
  assert.equal(timers.size, 0);
});

test('an encoder left open is busy only for a while after its last frame', async () => {
  const { window, busy, tick, timers, advance } = browser();
  const encoder = new window.VideoEncoder({});
  encoder.configure({});
  for (let minute = 0; minute < 20; minute += 1) {
    advance(60_000);
    encoder.encode({}, {});
    await tick();
  }
  assert.deepEqual(busy(), [true]);
  advance(5 * 60_000 + 1);
  await tick();
  assert.deepEqual(busy(), [true, false]);
  assert.equal(timers.size, 0);
  encoder.encode({}, {}); // it was only slow
  assert.deepEqual(busy(), [true, false, true]);
});

test('an upload is busy while it is in flight, by fetch', async () => {
  for (const path of ['/upload?name=a.mp4', '/upload/multipart/part?uploadId=1&part=1', '/upload/hydrate', '/api/import-url', '/api/normalize-media']) {
    let release;
    const { window, busy } = browser({ answer: () => new Promise((resolve) => { release = resolve; }) });
    const sent = window.fetch(path, { method: path.includes('part') ? 'PUT' : 'POST' });
    assert.deepEqual(busy(), [true], path);
    release(json({}));
    await sent;
    assert.deepEqual(busy(), [true, false], path);
  }
  const lost = browser({ answer: () => { throw new TypeError('offline'); } });
  await assert.rejects(lost.window.fetch('/upload?name=a', { method: 'POST' }), TypeError);
  assert.deepEqual(lost.busy(), [true, false]);
});

test('reading, listing and deleting media are not uploads', async () => {
  const { window, busy } = browser();
  await window.fetch('/upload/list');
  await window.fetch('/upload?name=a', { method: 'DELETE' });
  await window.fetch('https://api.example.com/upload', { method: 'POST' });
  await window.fetch('/uploads-are-not-this', { method: 'POST' });
  assert.deepEqual(busy(), []);
});

test('an upload is busy while it is in flight, by XMLHttpRequest, to the editor or to storage', () => {
  for (const [method, url] of [['POST', '/upload?name=a'], ['PUT', 'https://storage.example.com/bucket/a']]) {
    const { window, busy } = browser();
    const xhr = new window.XMLHttpRequest();
    xhr.open(method, url);
    xhr.send(new Blob(['x']));
    assert.deepEqual(busy(), [true], url);
    xhr.events.loadend();
    assert.deepEqual(busy(), [true, false], url);
  }
});

test('busy stays on until every export and upload has ended', async () => {
  const { window, busy } = browser();
  const upload = new window.XMLHttpRequest();
  upload.open('POST', '/upload?name=a');
  upload.send('x');
  const encoder = new window.VideoEncoder({});
  encoder.configure({});
  upload.events.loadend();
  assert.deepEqual(busy(), [true]);
  encoder.close();
  assert.deepEqual(busy(), [true, false]);
});
