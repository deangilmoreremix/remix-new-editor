import assert from 'node:assert/strict';
import { chmodSync, chownSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { requireSecret } from './editor.mjs';
import { BusyError, createPool, editorEnv, spawnEditor } from './pool.mjs';
import { userKey } from './token.mjs';

describe('the pool', () => {
  let spawned, clock, pool, failNext;

  // A fake editor process: `die()` is a crash, `kill()` is the pool stopping it.
  const fakeSpawn = async (user) => {
    let die;
    const exited = new Promise((resolve) => { die = resolve; });
    const editor = { user, port: 4000 + spawned.length, secret: `s${spawned.length}`, killed: 0, die, exited };
    editor.kill = () => { editor.killed += 1; die(); };
    spawned.push(editor);
    await sleep(5);
    if (failNext) { failNext = false; throw new Error('did not start'); }
    return editor;
  };
  const users = { ensure: (sub) => ({ key: userKey(sub), uid: 20000, dir: `/nowhere/${sub}` }) };
  const make = (options) => createPool({ users, spawnEditor: fakeSpawn, now: () => clock, ...options });

  beforeEach(() => {
    spawned = [];
    clock = 0;
    failNext = false;
    pool = make();
  });

  it('starts one editor for parallel requests from one user', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => pool.acquire('a')));
    assert.equal(spawned.length, 1);
    assert.deepEqual(spawned[0].user, users.ensure('a'));
    for (const r of results) assert.deepEqual(r, { port: 4000, secret: 's0', key: userKey('a') });
    assert.equal((await pool.acquire('a')).port, 4000);
    assert.equal(spawned.length, 1);
  });

  it('refuses a third user, even while the first two are still starting', async () => {
    const first = [pool.acquire('a'), pool.acquire('b')];
    await assert.rejects(pool.acquire('c'), BusyError);
    await Promise.all(first);
    await assert.rejects(pool.acquire('c'), { name: 'BusyError', message: 'The editor is busy, try again in a few minutes' });
    assert.equal(spawned.length, 2);
    assert.equal((await pool.acquire('a')).port, 4000);
  });

  it('stops an idle editor and frees its slot', async () => {
    await pool.acquire('a');
    clock = 200_000;
    await pool.acquire('b');
    clock = 300_000;
    pool.sweep();
    assert.equal(spawned[0].killed, 0);
    clock = 300_001;
    pool.sweep();
    assert.equal(spawned[0].killed, 1);
    assert.equal(spawned[1].killed, 0);
    await pool.acquire('c');
    assert.equal(spawned.length, 3);
  });

  it('frees an idle slot for a new user without waiting for the sweep', async () => {
    await pool.acquire('a');
    await pool.acquire('b');
    clock = 300_001;
    await pool.acquire('c');
    assert.equal(spawned[0].killed, 1);
  });

  it('sweeps by itself', async () => {
    const p = make({ sweepMs: 5 });
    await p.acquire('a');
    clock = 300_001;
    await sleep(30);
    assert.equal(spawned[0].killed, 1);
    p.stopAll();
  });

  it('keeps a held editor, and gives it a full idle period after unhold', async () => {
    const { key } = await pool.acquire('a');
    pool.hold(key);
    pool.hold(key);
    clock = 1_000_000;
    pool.sweep();
    pool.unhold(key);
    pool.sweep();
    assert.equal(spawned[0].killed, 0);
    pool.unhold(key);
    pool.unhold(key); // one too many does no harm
    clock = 1_300_000;
    pool.sweep();
    assert.equal(spawned[0].killed, 0);
    clock = 1_300_001;
    pool.sweep();
    assert.equal(spawned[0].killed, 1);
    pool.hold(key);
    pool.unhold(key);
    pool.hold(userKey('nobody'));
  });

  it('starts afresh after an editor dies and leaves the other alone', async () => {
    await pool.acquire('a');
    await pool.acquire('b');
    spawned[0].die();
    await sleep(0);
    assert.equal((await pool.acquire('a')).port, 4002);
    assert.equal((await pool.acquire('b')).port, 4001);
    assert.equal(spawned.length, 3);
    assert.equal(spawned[1].killed, 0);
  });

  it('frees the slot of a dead editor at once', async () => {
    await pool.acquire('a');
    await pool.acquire('b');
    spawned[0].die();
    await sleep(0);
    await pool.acquire('c');
  });

  it('frees the slot when a start fails', async () => {
    failNext = true;
    const both = [pool.acquire('a'), pool.acquire('a')];
    await Promise.all(both.map((p) => assert.rejects(p, /did not start/)));
    assert.equal(spawned.length, 1);
    await pool.acquire('b');
    await pool.acquire('a');
  });

  it('frees the slot when the user cannot be set up', async () => {
    const p = make({ max: 1, users: { ensure: (sub) => { if (sub === 'a') throw new Error('no folder'); return users.ensure(sub); } } });
    await assert.rejects(p.acquire('a'), /no folder/);
    await p.acquire('b');
  });

  it('release stops one editor, also one that is still starting', async () => {
    const { key } = await pool.acquire('a');
    pool.release(key);
    assert.equal(spawned[0].killed, 1);
    const starting = pool.acquire('a');
    await sleep(0);
    pool.release(key);
    await assert.rejects(starting);
    assert.equal(spawned[1].killed, 1);
    assert.equal((await pool.acquire('a')).port, 4002);
    pool.release(userKey('nobody'));
  });

  it('stopAll stops every editor, held or starting', async () => {
    const { key } = await pool.acquire('a');
    pool.hold(key);
    const starting = pool.acquire('b');
    const refused = assert.rejects(starting);
    await sleep(0);
    pool.stopAll();
    await refused;
    assert.deepEqual(spawned.map((e) => e.killed), [1, 1]);
    await assert.rejects(pool.acquire('a'), /stopped/);
    assert.equal(spawned.length, 2);
  });
});

describe('the editor environment', () => {
  const user = { key: 'k', uid: 20000, dir: '/data/users/k' };

  it('is built from nothing', () => {
    process.env.SMARTCUT_SSO_SECRET = 'x'.repeat(40);
    process.env.OPENAI_API_KEY = 'sk-test';
    try {
      const env = editorEnv(user, 'sec', 'https://cut.example');
      assert.deepEqual(env, {
        PATH: process.env.PATH,
        HOME: '/data/users/k',
        TMPDIR: '/data/users/k/tmp',
        OPENCHATCUT_DATA_DIR: '/data/users/k/data',
        OPENCHATCUT_SETTINGS_FILE: '/data/users/k/settings.env',
        OPENCHATCUT_EDITOR_URL: 'https://cut.example',
        OPENCHATCUT_MAX_ACTIVE_EXPORTS: '1',
        BROWSER: 'none',
        SC_EDITOR_SECRET: 'sec',
      });
      assert.ok(!Object.keys(env).some((k) => k.startsWith('SMARTCUT_') || k.endsWith('_API_KEY')));
    } finally {
      delete process.env.SMARTCUT_SSO_SECRET;
      delete process.env.OPENAI_API_KEY;
    }
  });
});

describe('spawnEditor', () => {
  const root = process.getuid() === 0;
  const uid = root ? 20000 : process.getuid();
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'sc-pool-'));
    chmodSync(dir, 0o755);
    if (root) chownSync(dir, uid, uid);
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  // Runs `code` as the editor. `send(x)` in it writes a line to the gate; `note(x)` leaves something for the test to read.
  let n = 0;
  const start = (code, options) => {
    const entry = join(dir, `fake${n += 1}.cjs`);
    writeFileSync(entry, `const fs = require('node:fs');
      const send = (x) => fs.writeSync(3, x + '\\n');
      const note = (x) => fs.writeFileSync(process.env.HOME + '/note${n}', JSON.stringify(x));
      ${code}
      setInterval(() => {}, 1000);`);
    chmodSync(entry, 0o644);
    const editor = spawnEditor({ uid, dir }, { publicOrigin: 'http://127.0.0.1', entry, nodeArgs: [], cwd: dir, ...options });
    return { editor, note: () => JSON.parse(readFileSync(join(dir, `note${entry.match(/fake(\d+)/)[1]}`), 'utf8')) };
  };
  // Gone, or dead and only waiting to be reaped.
  const dead = async (pid) => {
    for (let i = 0; i < 200; i += 1) {
      try { if (/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8'))) return true; } catch { return true; }
      await sleep(10);
    }
    return false;
  };

  it('returns the port and a new secret each time', async () => {
    const code = 'note(process.env.SC_EDITOR_SECRET); send(JSON.stringify({ port: 4321 }));';
    const one = start(code);
    const two = start(code);
    const [a, b] = await Promise.all([one.editor, two.editor]);
    assert.equal(a.port, 4321);
    assert.equal(a.secret, one.note());
    assert.match(a.secret, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(a.secret, b.secret);
    a.kill();
    b.kill();
    await Promise.all([a.exited, b.exited]);
  });

  it('runs as the user, without the gate\'s supplementary groups', { skip: !root && 'needs root' }, async () => {
    const groups = process.getgroups();
    process.setgroups([0, 4, 27]);
    let started;
    try {
      started = start(`note(fs.readFileSync('/proc/self/status', 'utf8')); send('{"port":4321}');`);
    } finally {
      process.setgroups(groups);
    }
    const editor = await started.editor;
    const status = started.note();
    editor.kill();
    assert.match(status, /^Uid:\t20000\t20000\t20000\t20000$/m);
    assert.match(status, /^Gid:\t20000\t20000\t20000\t20000$/m);
    assert.match(status, /^Groups:[ \t]*$/m);
  });

  it('will not run an editor as root', async () => {
    await assert.rejects(spawnEditor({ uid: 0, dir }, { publicOrigin: 'http://127.0.0.1' }), /uid/);
  });

  const withChild = `const child = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
    note([process.pid, child.pid]);`;

  it('kill takes the whole process group', async () => {
    const started = start(`${withChild} send('{"port":4321}');`);
    const editor = await started.editor;
    editor.kill();
    await editor.exited;
    for (const pid of started.note()) assert.ok(await dead(pid), `${pid} still runs`);
    editor.kill();
  });

  it('an editor that dies takes its children with it', async () => {
    const started = start(`${withChild} send('{"port":4321}'); setTimeout(() => process.exit(1), 100);`);
    const editor = await started.editor;
    await editor.exited;
    for (const pid of started.note()) assert.ok(await dead(pid), `${pid} still runs`);
  });

  it('gives up on a slow start and kills the group', async () => {
    const started = start(withChild, { timeoutMs: 1500 });
    await assert.rejects(started.editor, /did not start in time/);
    for (const pid of started.note()) assert.ok(await dead(pid), `${pid} still runs`);
  });

  it('refuses an editor that exits before it is ready', async () => {
    await assert.rejects(start('process.exit(3);').editor, /exited/);
  });

  it('reports a program that cannot be run', async () => {
    await assert.rejects(start('', { cwd: join(dir, 'missing') }).editor);
  });

  it('refuses anything but a sound port, and kills the sender', async () => {
    const bad = ['not json', 'null', '{}', '{"port":0}', '{"port":65536}', '{"port":-1}', '{"port":1.5}', '{"port":"80"}', '[80]'];
    for (const line of [...bad, 'x'.repeat(5000)]) {
      const started = start(`note(process.pid); send(${JSON.stringify(line)});`);
      await assert.rejects(started.editor, /bad port/, line.slice(0, 20));
      assert.ok(await dead(started.note()), line.slice(0, 20));
    }
  });
});

describe('the editor\'s secret check', () => {
  let server, port, seen;
  before(async () => {
    server = createServer((req, res) => { seen = req.headers; res.end('ok'); });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
    requireSecret(server, 'right-secret');
    // Added afterwards, as a plugin might: still covered.
    server.on('upgrade', (req, socket) => { seen = req.headers; socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n'); });
  });
  after(() => server.close());

  const status = (headers) => new Promise((resolve, reject) => {
    request({ port, host: '127.0.0.1', headers }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
  });
  const upgrade = (header) => new Promise((resolve, reject) => {
    let text = '';
    const socket = connect(port, '127.0.0.1', () => socket.write(`GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n${header}\r\n`));
    socket.on('data', (d) => { text += d; }).on('end', () => resolve(Number(text.split(' ')[1]))).on('error', reject);
  });

  it('403 without the header or with a wrong one', async () => {
    seen = undefined;
    for (const headers of [{}, { 'x-sc-editor': '' }, { 'x-sc-editor': 'wrong-secret' }, { 'x-sc-editor': 'right-secretx' }]) {
      assert.equal(await status(headers), 403, JSON.stringify(headers));
    }
    assert.equal(await upgrade(''), 403);
    assert.equal(await upgrade('x-sc-editor: nope\r\n'), 403);
    assert.equal(seen, undefined);
  });

  it('passes with it, and does not hand the secret on', async () => {
    assert.equal(await status({ 'x-sc-editor': 'right-secret' }), 200);
    assert.equal(seen['x-sc-editor'], undefined);
    assert.equal(await upgrade('x-sc-editor: right-secret\r\n'), 101);
    assert.equal(seen['x-sc-editor'], undefined);
  });
});
