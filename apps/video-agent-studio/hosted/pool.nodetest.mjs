import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, chownSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { requireSecret } from './editor.mjs';
import { BusyError, createPool, editorEnv, processesOf, reap, spawnEditor } from './pool.mjs';
import { userKey } from './token.mjs';

describe('the pool', () => {
  let spawned, clock, pool, failNext, stuckStart, slowReap, hang;

  // A fake editor process: `die()` is a crash, `kill()` is the pool stopping it. Either ends the process (`down`) at once; `exited`
  // follows when the reap is done, which with `slowReap` is when the test calls `reaped()`.
  const fakeSpawn = async (user, { signal }) => {
    let down, reaped;
    const editor = { user, port: 4000 + spawned.length, secret: `s${spawned.length}`, killed: 0, signal,
      down: new Promise((resolve) => { down = resolve; }), exited: new Promise((resolve) => { reaped = resolve; }) };
    const slow = slowReap;
    editor.reaped = reaped;
    editor.die = () => { down(); if (!slow) reaped(true); };
    editor.kill = () => { editor.killed += 1; editor.die(); };
    spawned.push(editor);
    if (hang) await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    await sleep(5);
    if (failNext) { failNext = false; throw Object.assign(new Error('did not start'), { stuck: stuckStart }); }
    return editor;
  };
  // Whether `promise` has settled by now.
  const settled = async (promise) => {
    let done = false;
    promise.then(() => { done = true; }, () => { done = true; });
    await sleep(20);
    return done;
  };
  const users = { ensure: (sub) => ({ key: userKey(sub), uid: 20000, dir: `/nowhere/${sub}` }) };
  const make = (options) => createPool({ users, spawnEditor: fakeSpawn, now: () => clock, ...options });

  beforeEach(() => {
    spawned = [];
    clock = 0;
    failNext = false;
    stuckStart = false;
    slowReap = false;
    hang = false;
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

  it('keeps a held editor, and gives it a full idle period after the last hold ends', async () => {
    const { key } = await pool.acquire('a');
    const one = pool.hold(key);
    const two = pool.hold(key);
    clock = 1_000_000;
    pool.sweep();
    one();
    one(); // a release counts once
    pool.sweep();
    assert.equal(spawned[0].killed, 0);
    two();
    clock = 1_300_000;
    pool.sweep();
    assert.equal(spawned[0].killed, 0);
    clock = 1_300_001;
    pool.sweep();
    assert.equal(spawned[0].killed, 1);
    pool.hold(key)();
    pool.hold(userKey('nobody'))();
  });

  it('says when a user\'s editor has ended', async () => {
    const { key } = await pool.acquire('a');
    let ended = false;
    pool.down(key).then(() => { ended = true; });
    await sleep(0);
    assert.equal(ended, false);
    spawned[0].die();
    await sleep(0);
    assert.equal(ended, true);
    await pool.down(userKey('nobody'));
  });

  it('a late release of an old hold leaves a newer editor\'s hold alone', async () => {
    const { key } = await pool.acquire('a');
    const stale = pool.hold(key);
    spawned[0].die();
    await sleep(0);
    await pool.acquire('a');
    pool.hold(key);
    stale();
    clock = 1_000_000;
    pool.sweep();
    assert.equal(spawned[1].killed, 0);
  });

  it('keeps the slot of a stopping editor until it is reaped', async () => {
    pool = make({ max: 1 });
    slowReap = true;
    const { key } = await pool.acquire('a');
    pool.release(key);
    assert.equal(spawned[0].killed, 1);
    pool.release(key);
    assert.equal(spawned[0].killed, 1);
    const other = pool.acquire('b');
    assert.equal(await settled(other), false);
    assert.equal(spawned.length, 1);
    spawned[0].reaped(true);
    assert.equal((await other).port, 4001);
  });

  it('a reopen right after a stop or a crash waits for the reap and then lives', async () => {
    for (const end of ['release', 'die']) {
      slowReap = true;
      const first = await pool.acquire(end);
      const old = spawned.at(-1);
      if (end === 'die') { old.die(); await sleep(0); } else pool.release(first.key);
      slowReap = false;
      const reopened = [pool.acquire(end), pool.acquire(end)];
      assert.equal(await settled(reopened[0]), false, end);
      assert.equal(spawned.at(-1), old, end);
      old.reaped(true);
      const [one, two] = await Promise.all(reopened);
      assert.notEqual(one.port, first.port, end);
      assert.equal(one.port, two.port, end);
      assert.equal(spawned.at(-1).killed, 0, end);
      pool.release(one.key);
      await sleep(0);
    }
  });

  it('stopAll waits for the reaps', async () => {
    slowReap = true;
    await pool.acquire('a');
    const stopped = pool.stopAll();
    assert.equal(await settled(stopped), false);
    spawned[0].reaped(true);
    await stopped;
  });

  it('stopAll and release abort a start instead of waiting for it', async () => {
    hang = true;
    const one = assert.rejects(pool.acquire('a'), /aborted/);
    await sleep(0);
    pool.release(userKey('a'));
    await one;
    assert.ok(spawned[0].signal.aborted);
    const two = assert.rejects(pool.acquire('a'), /aborted/);
    await sleep(0);
    await pool.stopAll();
    await two;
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

  it('keeps the slot from everyone while processes of its last user may still run', async () => {
    for (const how of ['after its end', 'after a failed start']) {
      let clear = false;
      const tried = [];
      const p = make({ max: 1, reapAgain: async (user) => { tried.push(user.key); return clear; } });
      slowReap = true;
      let waiting;
      if (how === 'after its end') {
        const { key } = await p.acquire('a');
        p.release(key);
        waiting = p.acquire('b');
        spawned.at(-1).reaped(false);
      } else {
        failNext = true;
        stuckStart = true;
        await assert.rejects(p.acquire('a'), /did not start/);
        waiting = p.acquire('b');
      }
      const before = spawned.length;
      await assert.rejects(waiting, BusyError, how);
      await assert.rejects(p.acquire('a'), BusyError);
      p.sweep();
      await sleep(5);
      await assert.rejects(p.acquire('b'), BusyError);
      assert.ok(tried.length >= 1);
      assert.ok(tried.every((key) => key === userKey('a')));
      clear = true;
      p.sweep();
      await sleep(5);
      slowReap = false;
      await p.acquire('b');
      assert.equal(spawned.length, before + 1);
      await p.stopAll();
    }
  });

  it('stopAll does not wait for processes that cannot be killed', async () => {
    slowReap = true;
    const { key } = await pool.acquire('a');
    pool.release(key);
    spawned[0].reaped(false);
    await pool.stopAll();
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
        UPLOAD_MAX_BYTES: String(1024 ** 3),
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

describe('spawnEditor', { skip: process.getuid() !== 0 && 'needs root' }, () => {
  // Uids nobody else on the machine uses: a reap kills everything a uid owns.
  let nextUid = 29000;
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'sc-pool-'));
    chmodSync(dir, 0o777);
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  // Runs `code` as the editor. `send(x)` in it writes a line to the gate; `note(x)` leaves something for the test to read.
  // `detach()` starts a process in a session of its own, out of reach of the process group kill.
  let n = 0;
  const start = (code, options) => {
    const id = n += 1;
    const uid = options?.uid ?? (nextUid += 1);
    const entry = join(dir, `fake${id}.cjs`);
    writeFileSync(entry, `const fs = require('node:fs');
      const send = (x) => fs.writeSync(3, x + '\\n');
      const note = (x) => fs.writeFileSync(process.env.HOME + '/note${id}', JSON.stringify(x));
      const sleeper = (detached) => require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'],
        { stdio: 'ignore', detached }).pid;
      const detach = () => note([process.pid, sleeper(false), sleeper(true)]);
      ${code}
      setInterval(() => {}, 1000);`);
    chmodSync(entry, 0o644);
    const editor = spawnEditor({ key: `key${id}`, uid, dir }, { publicOrigin: 'http://127.0.0.1', entry, nodeArgs: [], cwd: dir,
      // These fakes share one home, and some start at the same moment; the real clean-up is for one user at a time.
      clearTmp: async () => {}, ...options, uid: undefined });
    return { editor, uid, note: () => JSON.parse(readFileSync(join(dir, `note${id}`), 'utf8')) };
  };
  // Gone, or dead and only waiting to be reaped.
  const dead = (pid) => {
    try { return /^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8')); } catch { return true; }
  };
  const assertAllDead = (started) => {
    const pids = started.note();
    assert.equal(pids.length, 3);
    for (const pid of pids) assert.ok(dead(pid), `${pid} still runs`);
  };
  const noteWritten = async (started) => {
    for (let i = 0; i < 300; i += 1) {
      try { return started.note(); } catch { await sleep(10); }
    }
    throw new Error('the fake editor never started');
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

  it('runs as the user, without the gate\'s supplementary groups', async () => {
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
    await editor.exited;
    for (const line of ['Uid', 'Gid']) assert.match(status, new RegExp(`^${line}:(\\t${started.uid}){4}$`, 'm'));
    assert.match(status, /^Groups:[ \t]*$/m);
    for (const set of ['CapPrm', 'CapEff', 'CapAmb']) assert.match(status, new RegExp(`^${set}:\\t0+$`, 'm'));
    assert.match(status, /^NoNewPrivs:\t1$/m);
  });

  it('cannot start processes without end, nor raise that limit, and is killed before the gate when memory runs out', async () => {
    const started = start(`
      const read = (name) => fs.readFileSync('/proc/self/' + name, 'utf8');
      const raised = require('node:child_process').spawnSync('/usr/bin/prlimit', ['--nproc=100000:100000', 'true']).status;
      note({ limits: read('limits'), oom: Number(read('oom_score_adj')), raised });
      send('{"port":4321}');`);
    const editor = await started.editor;
    const { limits, oom, raised } = started.note();
    editor.kill();
    assert.equal(await editor.exited, true);
    const [, soft, hard] = /^Max processes\s+(\d+)\s+(\d+)/m.exec(limits);
    assert.equal(soft, hard);
    assert.ok(Number(hard) <= 2048, hard);
    assert.notEqual(raised, 0);
    assert.ok(oom >= 500, String(oom));
    assert.ok(Number(readFileSync('/proc/self/oom_score_adj', 'utf8')) < oom);
  });

  it('will not run or reap as root or as the gate itself', async () => {
    for (const uid of [0, -1, 1.5, undefined, process.getuid()]) {
      await assert.rejects(spawnEditor({ uid, dir }, { publicOrigin: 'http://127.0.0.1' }), /uid/, String(uid));
      await assert.rejects(reap(uid), /uid/, String(uid));
    }
  });

  it('kill leaves nothing of the user, also outside its process group, and nothing of others harmed', async () => {
    const bystander = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { uid: 28999, gid: 28999, cwd: '/', stdio: 'ignore' });
    try {
      const started = start(`detach(); send('{"port":4321}');`);
      const editor = await started.editor;
      editor.kill();
      await editor.down;
      await editor.exited;
      assertAllDead(started);
      assert.ok(!dead(bystander.pid));
      editor.kill();
    } finally {
      bystander.kill('SIGKILL');
    }
  });

  it('a crash leaves nothing of the user', async () => {
    const started = start(`detach(); send('{"port":4321}'); setTimeout(() => process.exit(1), 200);`);
    const editor = await started.editor;
    await editor.exited;
    assertAllDead(started);
  });

  it('a start that takes too long leaves nothing of the user', async () => {
    const started = start('detach();', { timeoutMs: 1500 });
    await assert.rejects(started.editor, /did not start in time/);
    assertAllDead(started);
  });

  it('a start that fails leaves nothing of the user', async () => {
    for (const [code, message] of [[`detach(); send('nonsense');`, /bad port/], ['detach(); process.exit(3);', /exited/]]) {
      const started = start(code);
      await assert.rejects(started.editor, message);
      assertAllDead(started);
    }
  });

  it('an aborted start ends at once and leaves nothing of the user', async () => {
    const abort = new AbortController();
    const started = start('detach();', { signal: abort.signal });
    const refused = assert.rejects(started.editor, /stopped/);
    await noteWritten(started);
    abort.abort();
    await refused;
    assertAllDead(started);
    await assert.rejects(start('', { signal: abort.signal }).editor, /stopped/);
  });

  // A process of the user that stops every other process it may signal, as fast as it can.
  const freezer = async (uid) => {
    const child = spawn(process.execPath, ['-e', `if (!process.getuid()) process.exit(1);
      require('node:fs').writeSync(1, '.');
      for (;;) { try { process.kill(-1, 'SIGSTOP'); } catch {} }`], { uid, gid: uid, cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] });
    await new Promise((resolve) => child.stdout.once('data', resolve));
    return child;
  };

  it('a process that freezes others of its user cannot hang the gate or the reap', async () => {
    const uid = nextUid += 1;
    const stopper = await freezer(uid);
    try {
      // Spared by the first direct kills, so that it is there to stop the helper.
      let spared = 0;
      const kill = (pid) => {
        if (pid === stopper.pid && spared < 2) { spared += 1; return; }
        process.kill(pid, 'SIGKILL');
      };
      assert.equal(await reap(uid, { kill, timeoutMs: 300, delayMs: 1 }), true);
      assert.ok(spared >= 1);
      assert.ok(dead(stopper.pid));
    } finally {
      stopper.kill('SIGKILL');
    }
  });

  it('a process that freezes others of its user cannot hang the start of an editor', async () => {
    const uid = nextUid += 1;
    const stopper = await freezer(uid);
    try {
      for (let i = 0; i < 3; i += 1) {
        const started = start(`send('{"port":4321}');`, { uid, timeoutMs: 500, reapUser: async () => true });
        // Frozen, or now and then quick enough to report before it is stopped.
        await started.editor.then((editor) => editor.kill(), (error) => assert.match(error.message, /did not start in time/));
      }
    } finally {
      stopper.kill('SIGKILL');
    }
  });

  it('starts no editor while the user\'s processes cannot be cleared', async () => {
    const started = start(`note(1); send('{"port":4321}');`, { reapUser: async () => false });
    await assert.rejects(started.editor, (error) => /still running/.test(error.message) && error.stuck === true);
    assert.throws(() => started.note(), /ENOENT/);
  });

  it('empties the user\'s tmp after clearing their processes, before the editor starts', async () => {
    const steps = [];
    const uid = nextUid += 1;
    const editor = await start(`send('{"port":4321}');`, {
      uid, reapUser: async () => { steps.push('reap'); return true; }, clearTmp: async (user) => { steps.push(['tmp', user.uid]); },
    }).editor;
    assert.deepEqual(steps.slice(0, 2), ['reap', ['tmp', uid]]);
    editor.kill();
    await editor.exited;
  });

  it('empties tmp again once an editor has ended, before it counts as gone', async () => {
    // An editor that has rendered leaves about 150 MB there, on the durable disk, and its user may not be back for weeks.
    for (const code of [`send('{"port":4321}');`, `process.exit(1);`]) {
      const uid = nextUid += 1;
      const steps = [];
      const started = start(code, {
        uid, reapUser: async () => { steps.push('reap'); return true; }, clearTmp: async () => { await sleep(20); steps.push('tmp'); },
      });
      await started.editor.then(async (editor) => { steps.length = 0; editor.kill(); await editor.exited; }, () => {});
      assert.deepEqual(steps.slice(-2), ['reap', 'tmp'], code);
    }
  });

  it('leaves tmp alone while processes of the user may still run, and is not stopped by a clean-up that fails', async (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    let reaps = 0;
    let cleared = 0;
    const stuck = await start(`send('{"port":4321}');`, {
      reapUser: async () => (reaps += 1) === 1, clearTmp: async () => { cleared += 1; },
    }).editor;
    stuck.kill();
    assert.equal(await stuck.exited, false);
    assert.equal(cleared, 1); // the one before the start
    const failing = await start(`send('{"port":4321}');`, {
      reapUser: async () => true, clearTmp: async () => { if ((cleared += 1) > 2) throw new Error('rm failed'); },
    }).editor;
    failing.kill();
    await failing.exited;
    assert.match(String(logged.mock.calls[0].arguments.join(' ')), /rm failed/);
  });

  it('really empties tmp when not told otherwise', async () => {
    const stale = join(dir, 'tmp', 'stale');
    mkdirSync(join(dir, 'tmp'), { recursive: true });
    writeFileSync(stale, 'x');
    const editor = await start(`send('{"port":4321}');`, { clearTmp: undefined }).editor;
    assert.throws(() => readFileSync(stale), /ENOENT/);
    editor.kill();
    await editor.exited;
  });

  it('clears what is left of the user before starting an editor', async () => {
    const uid = nextUid += 1;
    const leftover = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { uid, gid: uid, cwd: '/', stdio: 'ignore' });
    try {
      const editor = await start(`send('{"port":4321}');`, { uid }).editor;
      assert.ok(dead(leftover.pid));
      editor.kill();
      await editor.exited;
    } finally {
      leftover.kill('SIGKILL');
    }
  });

  it('logs a reap that cannot finish and gives up', async (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    const left = () => [999_999_999]; // no such process
    assert.equal(await reap(28998, { attempts: 3, delayMs: 1, processes: left }), false);
    assert.match(String(logged.mock.calls[0].arguments[0]), /28998/);
  });

  it('counts a failed look at the processes as still running', async (t) => {
    t.mock.method(console, 'error', () => {});
    let looks = 0;
    const processes = () => { looks += 1; throw new Error('EMFILE'); };
    assert.equal(await reap(28998, { attempts: 3, delayMs: 1, processes }), false);
    assert.ok(looks >= 3);
    looks = 0;
    const once = (uid) => { if ((looks += 1) < 3) throw new Error('EMFILE'); return processesOf(uid); };
    assert.equal(await reap(28998, { delayMs: 1, processes: once }), true);
  });

  it('reports a program that cannot be run', async () => {
    await assert.rejects(start('', { cwd: join(dir, 'missing') }).editor);
  });

  it('refuses anything but a sound port, and kills the sender', async () => {
    const bad = ['not json', 'null', '{}', '{"port":0}', '{"port":65536}', '{"port":-1}', '{"port":1.5}', '{"port":"80"}', '[80]'];
    for (const line of [...bad, 'x'.repeat(5000)]) {
      const started = start(`note(process.pid); send(${JSON.stringify(line)});`);
      await assert.rejects(started.editor, /bad port/, line.slice(0, 20));
      assert.ok(dead(started.note()), line.slice(0, 20));
    }
  });

  const until = async (check) => {
    for (let i = 0; i < 300 && !check(); i += 1) await sleep(10);
  };

  it('writes the editor\'s output under the user\'s key, one prefix per line', async () => {
    let text = '';
    const started = start(`process.stdout.write('one\\ntwo\\r\\x1b[2Kforged\\n'); process.stderr.write('oops\\n'); send('{"port":4321}');`,
      { write: (chunk) => { text += chunk; } });
    const editor = await started.editor;
    await until(() => text.includes('oops') && text.includes('forged'));
    editor.kill();
    await editor.exited;
    const lines = text.split('\n').filter(Boolean);
    const key = /^\[key\d+\] /;
    assert.deepEqual(lines.map((line) => line.replace(key, '')).sort(), ['one', 'oops', 'two[2Kforged']);
    assert.ok(lines.every((line) => key.test(line)));
  });

  it('caps the output of a noisy editor without blocking it', async () => {
    let text = '';
    const started = start(`process.stdout.write('x\\n'.repeat(1e6), () => send('{"port":4321}'));`,
      { write: (chunk) => { text += chunk; }, logLimit: 2000 });
    const editor = await started.editor;
    editor.kill();
    await editor.exited;
    assert.ok(text.length < 2300, String(text.length));
    assert.equal(text.match(/output dropped/g).length, 1);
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
