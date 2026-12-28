import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { folderUsage, watchDisk } from './disk.mjs';

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sc-disk-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ['data', 'tmp']) mkdirSync(join(dir, name));
  return dir;
}

test('a folder\'s size is what it takes on the disk, tmp apart, links not followed', async (t) => {
  const dir = folder(t);
  const outside = folder(t);
  writeFileSync(join(outside, 'big'), Buffer.alloc(8 * MIB, 1));
  symlinkSync(outside, join(dir, 'data', 'link'));
  writeFileSync(join(dir, 'data', 'a\nb'), Buffer.alloc(2 * MIB, 1));
  linkSync(join(dir, 'data', 'a\nb'), join(dir, 'data', 'again'));
  writeFileSync(join(dir, 'tmp', 'bundle'), Buffer.alloc(3 * MIB, 1));
  spawnSync('truncate', ['-s', '1T', join(dir, 'data', 'sparse')]);
  const { data, tmp } = await folderUsage(dir);
  assert.ok(data >= 2 * MIB && data < 2.2 * MIB, String(data));
  assert.ok(tmp >= 3 * MIB && tmp < 3.2 * MIB, String(tmp));
  rmSync(join(dir, 'tmp'), { recursive: true });
  assert.equal((await folderUsage(dir)).tmp, 0);
});

test('a folder that cannot be counted in time is endless', async (t) => {
  const dir = folder(t);
  const slow = join(dir, 'slow');
  writeFileSync(slow, '#!/bin/sh\nexec sleep 30\n', { mode: 0o755 });
  assert.equal((await folderUsage(dir, { timeoutMs: 100, program: slow })).data, Infinity);
  assert.equal((await folderUsage('/nowhere/at/all')).data, Infinity);
});

/** Watches a made-up folder. `now` is what it holds; `look()` waits until it has been measured again. */
async function watched(t, start, options) {
  const now = { data: 0, tmp: 0, free: 5 * GIB, ...start };
  let measured = 0;
  const stopped = [];
  t.mock.method(console, 'error', () => {});
  const end = await watchDisk({ key: 'k', dir: '/d' }, {
    quota: GIB, tickMs: 2, measureMs: 2, free: async () => now.free, stop: (key) => stopped.push(key),
    usage: async () => { measured += 1; return { data: now.data, tmp: now.tmp }; }, ...options,
  });
  t.after(end);
  return { now, stopped, end, count: () => measured, look: async () => { for (const from = measured; measured < from + 3 && !stopped.length;) await sleep(2); } };
}

test('an editor that takes its user\'s folder over the quota is stopped, once', async (t) => {
  const { now, stopped, look, count } = await watched(t);
  now.data = GIB;
  await look();
  assert.deepEqual(stopped, []);
  now.data = GIB + 1;
  await look();
  assert.deepEqual(stopped, ['k']);
  const after = count();
  await sleep(20);
  assert.equal(count(), after);
});

test('a user already over the quota can come in and delete, but not add', async (t) => {
  const { now, stopped, look } = await watched(t, { data: 3 * GIB });
  now.data += 5 * MIB; // projects are still saved
  now.tmp = 160 * MIB; // and previews rendered
  await look();
  now.data = 2 * GIB;
  await look();
  assert.deepEqual(stopped, []);
  now.data += 20 * MIB; // what was deleted is not room to fill again
  await look();
  assert.deepEqual(stopped, ['k']);
});

test('tmp counts beyond what a render needs', async (t) => {
  const { now, stopped, look } = await watched(t, { data: 900 * MIB });
  now.tmp = 256 * MIB;
  await look();
  assert.deepEqual(stopped, []);
  now.tmp = 500 * MIB;
  await look();
  assert.deepEqual(stopped, ['k']);
});

test('on a nearly full disk an editor that adds is stopped, one that does not is left alone', async (t) => {
  const quiet = await watched(t, { free: 100 * MIB, data: 10 * MIB });
  await quiet.look();
  assert.deepEqual(quiet.stopped, []);
  quiet.now.data += 20 * MIB;
  await quiet.look();
  assert.deepEqual(quiet.stopped, ['k']);
});

test('disk space that goes quickly is looked into at once', async (t) => {
  const { now, stopped } = await watched(t, {}, { measureMs: 1e9 });
  await sleep(20);
  now.data = 2 * GIB;
  await sleep(20);
  assert.deepEqual(stopped, []);
  now.free -= 200 * MIB;
  await sleep(50);
  assert.deepEqual(stopped, ['k']);
});

test('a folder that cannot be counted is judged by the disk space that goes', async (t) => {
  const { now, stopped, look } = await watched(t, { data: Infinity });
  await look();
  assert.deepEqual(stopped, []);
  now.free -= 300 * MIB;
  await look();
  assert.deepEqual(stopped, ['k']);
});

test('one measurement at a time, none after the end, and a failed look is not the end', async (t) => {
  let running = 0;
  let most = 0;
  let looks = 0;
  const { end } = await watched(t, {}, {
    usage: async () => {
      running += 1;
      most = Math.max(most, running);
      looks += 1;
      await sleep(10);
      running -= 1;
      if (looks === 2) throw new Error('no');
      return { data: 0, tmp: 0 };
    },
  });
  while (looks < 5) await sleep(5);
  assert.equal(most, 1);
  end();
  await sleep(20);
  const after = looks;
  await sleep(30);
  assert.equal(looks, after);
});
