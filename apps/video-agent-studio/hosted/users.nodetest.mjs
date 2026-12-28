import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs, { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { userKey } from './token.mjs';
import { emptyTmp, migrateShared, openUsers } from './users.mjs';

const mode = (p) => lstatSync(p).mode & 0o777;
const read = (p) => readFileSync(p, 'utf8');

let base, root, chowned;
const chown = (path, uid, gid) => chowned.push([path, uid, gid]);
const open = (opts) => openUsers(root, { chown, ...opts });

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'sc-users-'));
  root = join(base, 'root');
  chowned = [];
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('user folders', () => {
  it('creates a private folder with data and tmp, owned by the user', () => {
    const u = open().ensure('a');
    assert.deepEqual(u, { key: userKey('a'), uid: 20000, dir: join(root, 'users', userKey('a')) });
    for (const p of [u.dir, join(u.dir, 'data'), join(u.dir, 'tmp')]) {
      assert.equal(mode(p), 0o700, p);
      assert.ok(chowned.some(([path, uid, gid]) => path === p && uid === u.uid && gid === u.uid), p);
    }
    assert.equal(mode(root), 0o711);
    assert.equal(mode(join(root, 'users')), 0o711);
    assert.equal(mode(join(root, 'registry.json')), 0o600);
  });

  it('closes a root and users folder that were more open', () => {
    mkdirSync(join(root, 'users'), { recursive: true });
    chmodSync(root, 0o777);
    chmodSync(join(root, 'users'), 0o755);
    open();
    assert.equal(mode(root), 0o711);
    assert.equal(mode(join(root, 'users')), 0o711);
  });

  it('keeps a user\'s uid after reopening and never shares one', () => {
    const first = open();
    const a = first.ensure('a');
    const b = first.ensure('b');
    assert.notEqual(a.uid, b.uid);
    assert.notEqual(a.dir, b.dir);
    writeFileSync(join(a.dir, 'data', 'project'), 'mine');
    const again = open();
    assert.deepEqual(again.ensure('b'), b);
    assert.deepEqual(again.ensure('a'), a);
    assert.equal(again.ensure('c').uid, 20002);
    assert.equal(read(join(a.dir, 'data', 'project')), 'mine');
  });

  it('takes the first uid from baseUid', () => {
    assert.equal(open({ baseUid: 30000 }).ensure('a').uid, 30000);
  });

  it('stops on a corrupt registry and leaves it as it was', () => {
    open().ensure('a');
    const file = join(root, 'registry.json');
    const key = userKey('a');
    for (const bad of ['', '{', 'null', '[]', '{}', '{"users":[]}', `{"users":{"${key}":0}}`, `{"users":{"${key}":"20000"}}`,
      `{"users":{"${key}":20000,"${userKey('b')}":20000}}`, '{"users":{"../x":20000}}']) {
      writeFileSync(file, bad);
      assert.throws(() => open(), /registry\.json/, bad);
      assert.equal(read(file), bad);
    }
  });

  it('stops on an unreadable registry', () => {
    mkdirSync(join(root, 'registry.json'), { recursive: true });
    assert.throws(() => open());
  });

  it('stops when the registry is gone but user folders remain', () => {
    open().ensure('a');
    rmSync(join(root, 'registry.json'));
    assert.throws(() => open(), /registry\.json/);
  });

  it('stops on a stale registry that has forgotten a user folder', () => {
    const users = open();
    users.ensure('a');
    const file = join(root, 'registry.json');
    const stale = read(file);
    users.ensure('b');
    writeFileSync(file, stale);
    assert.throws(() => open(), /registry\.json/);
    assert.equal(read(file), stale);
  });

  it('closes a registry that was more open', () => {
    open().ensure('a');
    const file = join(root, 'registry.json');
    chmodSync(file, 0o644);
    open();
    assert.equal(mode(file), 0o600);
  });

  it('is not stopped by what a killed write leaves behind', () => {
    open().ensure('a');
    writeFileSync(join(root, 'registry.json.tmp'), '{"us');
    assert.equal(open().ensure('b').uid, 20001);
  });

  it('refuses a data or tmp that the user turned into a link', () => {
    const users = open();
    const { dir } = users.ensure('a');
    const outside = join(base, 'outside');
    mkdirSync(outside);
    for (const sub of ['data', 'tmp']) {
      rmSync(join(dir, sub), { recursive: true });
      symlinkSync(outside, join(dir, sub));
      chowned = [];
      assert.throws(() => users.ensure('a'), new RegExp(sub));
      assert.ok(!chowned.some(([p]) => p === outside || p === join(dir, sub)));
      rmSync(join(dir, sub));
      users.ensure('a');
    }
  });

  it('refuses a users folder that is a link', () => {
    mkdirSync(join(base, 'outside'));
    mkdirSync(root);
    symlinkSync(join(base, 'outside'), join(root, 'users'));
    assert.throws(() => open(), /users/);
  });

  it('counts the bytes of one user without following links', () => {
    const users = open();
    const a = users.ensure('a');
    const b = users.ensure('b');
    assert.equal(users.usedBytes(a.key), 0);
    writeFileSync(join(a.dir, 'settings.env'), 'x'.repeat(10));
    mkdirSync(join(a.dir, 'data', 'media'));
    writeFileSync(join(a.dir, 'data', 'media', 'v'), 'x'.repeat(100));
    writeFileSync(join(b.dir, 'data', 'v'), 'x'.repeat(1000));
    assert.equal(users.usedBytes(a.key), 110);
    symlinkSync(b.dir, join(a.dir, 'tmp', 'link'));
    assert.equal(users.usedBytes(a.key), 110 + Buffer.byteLength(b.dir));
    assert.equal(users.usedBytes(userKey('nobody')), 0);
    assert.throws(() => users.usedBytes('..'));
  });

  it('counts a tree deeper than a path can be as endless', () => {
    const users = open();
    const a = users.ensure('a');
    // Only reachable with relative steps, as a hostile user would make it.
    execFileSync('/bin/sh', ['-c', 'i=0; while [ $i -lt 25 ]; do mkdir "$0" && cd -P "$0" || exit 1; i=$((i+1)); done', 'd'.repeat(200)],
      { cwd: join(a.dir, 'data') });
    try {
      assert.equal(users.usedBytes(a.key), Infinity);
    } finally {
      execFileSync('rm', ['-rf', a.dir]);
    }
  });

  it('counts a folder that turns into a file mid-walk as gone', (t) => {
    const users = open();
    const a = users.ensure('a');
    const gone = join(a.dir, 'data', 'gone');
    for (const call of ['lstatSync', 'readdirSync']) {
      mkdirSync(gone);
      const real = fs[call];
      t.mock.method(fs, call, (path, ...rest) => {
        if (String(path) === gone) throw Object.assign(new Error('not a directory'), { code: 'ENOTDIR' });
        return real(path, ...rest);
      });
      syncBuiltinESMExports();
      try {
        assert.equal(users.usedBytes(a.key), 0, call);
      } finally {
        t.mock.restoreAll();
        syncBuiltinESMExports();
        rmSync(gone, { recursive: true });
      }
    }
  });

  it('counts files whose names are not valid UTF-8', () => {
    const users = open();
    const a = users.ensure('a');
    writeFileSync(Buffer.concat([Buffer.from(join(a.dir, 'data') + '/'), Buffer.from([0xff])]), 'x'.repeat(7));
    assert.equal(users.usedBytes(a.key), 7);
  });

  it('gives up on a tree too large to walk, and counts it as endless', () => {
    const users = open();
    const a = users.ensure('a');
    for (let i = 0; i < 10; i += 1) writeFileSync(join(a.dir, 'data', `f${i}`), 'x');
    assert.equal(users.usedBytes(a.key), 10);
    assert.equal(users.usedBytes(a.key, { maxEntries: 5 }), Infinity);
    assert.equal(users.usedBytes(a.key, { maxMs: -1 }), Infinity);
  });

  it('empties a user\'s tmp without following links', async () => {
    const chowned = [];
    const users = open();
    const a = users.ensure('a');
    const tmp = join(a.dir, 'tmp');
    const outside = join(base, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'kept'), 'x');
    writeFileSync(join(a.dir, 'data', 'kept'), 'x');
    symlinkSync(outside, join(tmp, 'dir'));
    symlinkSync(join(outside, 'kept'), join(tmp, 'file'));
    mkdirSync(join(tmp, 'sub', 'deeper'), { recursive: true });
    symlinkSync(outside, join(tmp, 'sub', 'deeper', 'dir'));
    writeFileSync(Buffer.concat([Buffer.from(`${tmp}/`), Buffer.from([0xff])]), 'x');
    execFileSync('/bin/sh', ['-c', 'i=0; while [ $i -lt 25 ]; do mkdir "$0" && cd -P "$0" || exit 1; i=$((i+1)); done', 'd'.repeat(200)],
      { cwd: tmp });
    await emptyTmp(a, (...args) => chowned.push(args));
    assert.deepEqual(readdirSync(tmp), []);
    assert.deepEqual(chowned, [[tmp, a.uid, a.uid]]);
    assert.deepEqual(readdirSync(outside), ['kept']);
    assert.deepEqual(readdirSync(join(a.dir, 'data')), ['kept']);

    rmSync(tmp, { recursive: true });
    symlinkSync(outside, tmp);
    await emptyTmp(a, () => {});
    assert.ok(lstatSync(tmp).isDirectory());
    assert.deepEqual(readdirSync(outside), ['kept']);
  });

  it('knows who is new, and how much disk is free', () => {
    const users = open();
    assert.equal(users.has('a'), false);
    users.ensure('a');
    assert.equal(users.has('a'), true);
    assert.equal(open().has('a'), true);
    assert.ok(users.freeBytes() > 0);
  });
});

describe('moving the shared data aside', () => {
  const put = (name, text) => writeFileSync(join(root, name), text);
  const unassigned = (...p) => join(root, 'unassigned', ...p);

  it('moves everything but users, unassigned and the registry, once', () => {
    open().ensure('a');
    mkdirSync(join(root, 'projects', 'p1'), { recursive: true });
    put('projects/p1/doc', 'doc');
    put('settings.env', 'KEY=1');
    put('.hidden', 'h');
    assert.deepEqual(migrateShared(root).sort(), ['.hidden', 'projects', 'settings.env']);
    assert.deepEqual(readdirSync(root).sort(), ['registry.json', 'unassigned', 'users']);
    assert.equal(mode(unassigned()), 0o700);
    assert.equal(read(unassigned('projects', 'p1', 'doc')), 'doc');
    assert.equal(read(unassigned('settings.env')), 'KEY=1');
    assert.deepEqual(migrateShared(root), []);
    assert.equal(open().ensure('a').uid, 20000);
  });

  it('works on a root that does not exist yet', () => {
    assert.deepEqual(migrateShared(root), []);
    assert.equal(open().ensure('a').uid, 20000);
  });

  it('closes an unassigned folder that was more open', () => {
    mkdirSync(unassigned(), { recursive: true });
    chmodSync(unassigned(), 0o755);
    assert.deepEqual(migrateShared(root), []);
    assert.equal(mode(unassigned()), 0o700);
  });

  it('never overwrites what an earlier run moved', () => {
    mkdirSync(join(root, 'empty'), { recursive: true });
    put('db', 'first');
    migrateShared(root);
    mkdirSync(join(root, 'empty'));
    put('db', 'second');
    assert.deepEqual(migrateShared(root).sort(), ['db', 'empty']);
    put('db', 'third');
    migrateShared(root);
    assert.deepEqual(['db', 'db.1', 'db.2'].map((n) => read(unassigned(n))), ['first', 'second', 'third']);
    assert.ok(existsSync(unassigned('empty.1')));
  });

  it('moves a link itself and leaves its target alone', () => {
    const outside = join(base, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'f'), 'keep');
    mkdirSync(root);
    symlinkSync(outside, join(root, 'link'));
    symlinkSync(join(base, 'gone'), join(root, 'broken'));
    const before = mode(outside);
    assert.deepEqual(migrateShared(root).sort(), ['broken', 'link']);
    assert.ok(lstatSync(unassigned('link')).isSymbolicLink());
    assert.ok(lstatSync(unassigned('broken')).isSymbolicLink());
    assert.equal(read(join(outside, 'f')), 'keep');
    assert.equal(mode(outside), before);
  });

  it('refuses an unassigned that is a link or a file, moving nothing', () => {
    const outside = join(base, 'outside');
    mkdirSync(outside);
    mkdirSync(root);
    put('db', 'data');
    symlinkSync(outside, unassigned());
    assert.throws(() => migrateShared(root), /unassigned/);
    rmSync(unassigned());
    put('unassigned', 'file');
    assert.throws(() => migrateShared(root), /unassigned/);
    assert.equal(read(join(root, 'db')), 'data');
    assert.deepEqual(readdirSync(outside), []);
  });
});
