import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createLimits, isRender, needsRoom } from './limits.mjs';

const GIB = 1024 ** 3;
const req = (length) => ({ headers: length === undefined ? {} : { 'content-length': String(length) } });
const make = (t, extra = {}) => {
  const calls = { stopped: [], held: 0, released: 0 };
  const limits = createLimits({
    usedBytes: () => 0, quota: 100, pollJob: async () => 'running', known: () => false, freeBytes: () => 2 * GIB,
    hold: () => { calls.held += 1; return () => { calls.released += 1; }; },
    stopEditor: (key) => calls.stopped.push(key), ...extra,
  });
  t.after(() => limits.close());
  return { limits, calls };
};

test('a declared length must fit in what is left', (t) => {
  const { limits } = make(t, { usedBytes: () => 40 });
  assert.equal(limits.allowUpload('a', req(61)), null);
  assert.ok(limits.allowUpload('a', req(60)));
});

test('nothing is allowed at or over the quota, not even an empty write', (t) => {
  for (const used of [100, 101, Infinity]) {
    const { limits } = make(t, { usedBytes: () => used });
    assert.equal(limits.allowUpload('a', req(0)), null);
    assert.equal(limits.allowUpload('a', req()), null);
  }
});

test('a body without a length is counted as it goes', (t) => {
  const { limits } = make(t, { usedBytes: () => 40 });
  const grant = limits.allowUpload('a', req());
  assert.equal(grant.take(50), true);
  assert.equal(grant.take(10), true);
  assert.equal(grant.take(1), false);
});

test('uploads in flight share what is left, and one that succeeds stays counted', (t) => {
  const { limits } = make(t);
  const first = limits.allowUpload('a', req(70));
  assert.equal(limits.allowUpload('a', req(31)), null);
  assert.ok(limits.allowUpload('b', req(100)), 'another user has their own quota');
  first.done(false);
  const second = limits.allowUpload('a', req(100));
  second.done(true);
  assert.equal(limits.allowUpload('a', req(1)), null);
});

test('the size of a folder is walked at most once per period', (t) => {
  let walks = 0;
  let clock = 0;
  const { limits } = make(t, { usedBytes: () => { walks += 1; return 0; }, now: () => clock, cacheMs: 10 });
  for (let i = 0; i < 5; i += 1) limits.allowUpload('a', req(0));
  assert.equal(walks, 1);
  clock = 11;
  limits.allowUpload('a', req(0));
  assert.equal(walks, 2);
});

test('a new user needs a GiB of free disk; an existing one does not', (t) => {
  let free = GIB - 1;
  const { limits } = make(t, { known: (sub) => sub === 'old', freeBytes: () => free });
  assert.equal(limits.admits('new'), false);
  assert.equal(limits.admits('old'), true);
  free = GIB;
  assert.equal(limits.admits('new'), true);
});

test('there is one export slot, and finishing twice never frees another\'s', async (t) => {
  const { limits } = make(t);
  const first = await limits.exportStarted('a');
  assert.equal(await limits.exportStarted('b'), null);
  assert.equal(await limits.exportStarted('a'), null);
  first.finish();
  const second = await limits.exportStarted('b');
  assert.ok(second);
  first.finish();
  assert.equal(await limits.exportStarted('a'), null);
});

test('a job holds the slot and the editor until it is no longer queued or running', async (t) => {
  let status = 'queued';
  const polls = [];
  const { limits, calls } = make(t, { pollMs: 10, pollJob: async (key, id) => { polls.push([key, id]); return status; } });
  await sleep(30);
  const slot = await limits.exportStarted('a');
  slot.job('r1');
  await sleep(40);
  status = 'running';
  await sleep(40);
  assert.equal(calls.held, 1);
  assert.equal(calls.released, 0);
  status = 'succeeded';
  await sleep(40);
  assert.equal(calls.released, 1);
  assert.deepEqual(polls[0], ['a', 'r1']);
  const seen = polls.length;
  await sleep(40);
  assert.equal(polls.length, seen, 'polling stops with the slot');
  assert.ok(await limits.exportStarted('b'));
});

test('a finished job is noticed at once when someone asks for the slot', async (t) => {
  const { limits } = make(t, { pollMs: 60_000, pollJob: async () => 'missing' });
  (await limits.exportStarted('a')).job('r1');
  assert.ok(await limits.exportStarted('b'));
});

test('polls that keep failing free the slot and stop that editor', async (t) => {
  const { limits, calls } = make(t, { pollMs: 5, maxPollFailures: 3, pollJob: async () => { throw new Error('no answer'); } });
  (await limits.exportStarted('a')).job('r1');
  await sleep(100);
  assert.deepEqual(calls.stopped, ['a']);
  assert.equal(calls.released, 1);
  assert.ok(await limits.exportStarted('b'));
});

test('a job that stays running for too long is stopped', async (t) => {
  const { limits, calls } = make(t, { pollMs: 5, maxMs: 30 });
  (await limits.exportStarted('a')).job('r1');
  await sleep(80);
  assert.deepEqual(calls.stopped, ['a']);
  assert.ok(await limits.exportStarted('b'));
});

test('which requests add media, matched as the editor\'s router would', () => {
  const free = ['/api/project-store', '/api/project-store/merge', '/api/project-store/project-document/write', '/llm/v1/messages',
    '/api/agent-runs', '/api/agent-runs/x/events', '/api/external-agent/poll', '/generate/progress', '/render-still',
    '/api/asr-models/delete', '/api/model-packs/delete', '/api/model-packs/cancel'];
  for (const path of free) assert.equal(needsRoom('POST', path), false, path);
  const metered = ['/upload', '/upload/', '/upload/presign', '/upload/hydrate', '/upload/multipart/init', '/upload/multipart/part',
    '/upload/multipart/complete', '/api/import-url', '/export', '/export/job', '/export/job/x/promote', '/export/stage',
    '/render-clip', '/generate/video', '/generate/image', '/generate/voice', '/generate/sound', '/generate/music',
    '/generate/subtitles', '/e2b/run', '/api/export-destinations', '/api/normalize-media', '/api/extract-audio',
    '/api/isolate-voice', '/api/external-mcp/mcp', '/api/mobile-upload', '/api/firecrawl/batch', '/anything-new',
    // none of these is an exempt route to the editor, or is one that a handler would read as something else
    '/API/project-store', '/api/project-storex', '/llm/../upload', '/llm/%2e%2e/upload', '/llm//upload', '/llm\\..\\upload',
    '/llm#/upload', '/api/external-agent/jianying-export', '/api/external-agent//x/jianying-export',
    '/api/external-agent/x/../jianying-export'];
  for (const path of metered) {
    for (const method of ['POST', 'PUT', 'PATCH']) assert.equal(needsRoom(method, path), true, `${method} ${path}`);
  }
  for (const method of ['GET', 'HEAD', 'DELETE']) assert.equal(needsRoom(method, '/upload'), false, method);
});

test('which requests render', () => {
  for (const path of ['/export', '/export/', '/export/anything', '/render-clip', '/render-clip/x']) {
    assert.equal(isRender('POST', path), 'request', path);
  }
  for (const path of ['/export/job', '/export/job/', '/export/job//']) assert.equal(isRender('POST', path), 'job', path);
  for (const path of ['/export/job/r1', '/export/job/r1/promote', '/export/stage', '/export/stage/x', '/exportx', '/Export',
    '/export.json', '//export', '/render-still']) assert.equal(isRender('POST', path), null, path);
  for (const method of ['GET', 'DELETE']) assert.equal(isRender(method, '/export'), null);
});
