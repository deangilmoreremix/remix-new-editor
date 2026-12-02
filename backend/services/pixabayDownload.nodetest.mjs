import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import axios from 'axios';
import router, { MAX_DOWNLOAD_BYTES } from './pixabayProxyService.js';

const app = express();
app.use('/api/pixabay', router);
const server = app.listen(0);
const base = () => `http://127.0.0.1:${server.address().port}/api/pixabay/download`;
const get = (url) => fetch(`${base()}?url=${encodeURIComponent(url)}`);

let calls = 0;
const realAdapter = axios.defaults.adapter;
const stub = (impl) => { axios.defaults.adapter = async (config) => { calls += 1; return impl(config); }; };
test.after(() => { axios.defaults.adapter = realAdapter; server.close(); });

test('copies a cdn.pixabay.com file', async () => {
  stub((config) => ({ data: Buffer.from([1, 2, 3]), status: 200, statusText: 'OK', headers: { 'content-type': 'image/jpeg' }, config }));
  const r = await get('https://cdn.pixabay.com/photo/a.jpg');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3]);
});

test('copies pixabay.com/get/ photos but no other pixabay.com path', async () => {
  stub((config) => ({ data: Buffer.from([9]), status: 200, statusText: 'OK', headers: { 'content-type': 'image/jpeg' }, config }));
  assert.equal((await get('https://pixabay.com/get/abc_1280.jpg')).status, 200);
  for (const u of ['https://pixabay.com/images/download/x.jpg', 'https://pixabay.com/api/?key=1', 'https://pixabay.com/getx/a.jpg']) {
    assert.equal((await get(u)).status, 400, u);
  }
});

test('refuses other hosts, http and junk without calling upstream', async () => {
  calls = 0;
  for (const u of ['https://evil.com/a.jpg', 'http://cdn.pixabay.com/a.jpg', 'https://cdn.pixabay.com.evil.com/a.jpg', 'nope', '']) {
    assert.equal((await get(u)).status, 400, u);
  }
  assert.equal(calls, 0);
});

test('reports a file over the size limit', async () => {
  stub(() => { throw new Error(`maxContentLength size of ${MAX_DOWNLOAD_BYTES} exceeded`); });
  assert.equal((await get('https://cdn.pixabay.com/v.mp4')).status, 413);
});

test('reports a file over the size limit by axios error code, whatever the message says', async () => {
  stub(() => { const e = new Error('body too big'); e.code = 'ERR_BAD_RESPONSE'; throw e; });
  assert.equal((await get('https://cdn.pixabay.com/v.mp4')).status, 413);
});

test('reports an upstream failure', async () => {
  stub(() => { const e = new Error('nope'); e.response = { status: 404 }; throw e; });
  assert.equal((await get('https://cdn.pixabay.com/a.jpg')).status, 502);
});
