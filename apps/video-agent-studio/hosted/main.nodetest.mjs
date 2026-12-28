import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { editorCommand } from './pool.mjs';
import { readConfig, selfTest, start } from './main.mjs';
import { signSession } from './token.mjs';
import { openUsers } from './users.mjs';

const MAIN = fileURLToPath(new URL('main.mjs', import.meta.url));
const SECRET = 's'.repeat(32);
const ENV = {
  SMARTCUT_SSO_SECRET: SECRET,
  SMARTCUT_PUBLIC_ORIGIN: 'https://cut.test/',
  SMARTCUT_SITE_ORIGINS: 'https://smartvid.test, https://go.smartvid.test',
};
const asRoot = { skip: process.getuid() !== 0 && 'needs root' };

describe('settings', () => {
  it('reads the environment', () => {
    assert.deepEqual(readConfig(ENV), {
      secret: SECRET,
      publicOrigin: 'https://cut.test',
      siteOrigins: ['https://smartvid.test', 'https://go.smartvid.test'],
      dataRoot: '/home/node/.openchatcut',
    });
    assert.equal(readConfig({ ...ENV, SMARTCUT_DATA_ROOT: '/data' }).dataRoot, '/data');
  });

  it('refuses a missing or unsound setting, naming it', () => {
    for (const [name, value] of [
      ['SMARTCUT_SSO_SECRET', undefined], ['SMARTCUT_SSO_SECRET', 's'.repeat(31)],
      ['SMARTCUT_PUBLIC_ORIGIN', undefined], ['SMARTCUT_PUBLIC_ORIGIN', 'cut.test'], ['SMARTCUT_PUBLIC_ORIGIN', 'localhost:5199'],
      ['SMARTCUT_SITE_ORIGINS', ' , '], ['SMARTCUT_SITE_ORIGINS', 'https://smartvid.test,nonsense'],
    ]) assert.throws(() => readConfig({ ...ENV, [name]: value }), new RegExp(name), `${name}=${value}`);
  });

  it('exits with that error, without the secret in it', () => {
    const ran = spawnSync(process.execPath, [MAIN], { env: { ...ENV, SMARTCUT_SSO_SECRET: 'short-secret' }, encoding: 'utf8' });
    assert.equal(ran.status, 1);
    assert.match(ran.stderr, /SmartCut did not start: .*SMARTCUT_SSO_SECRET/);
    assert.doesNotMatch(ran.stderr, /short-secret/);
  });
});

const get = (port, path, headers) => new Promise((resolve, reject) => {
  request({ host: '127.0.0.1', port, path, headers: { host: 'cut.test', ...headers }, agent: false }, (res) => {
    res.resume();
    res.on('end', () => resolve(res.statusCode));
  }).on('error', reject).end();
});

describe('start and stop', asRoot, () => {
  const rootDir = (t) => {
    const base = mkdtempSync(join(tmpdir(), 'sc-main-'));
    chmodSync(base, 0o755); // user IDs pass through it to the data
    t.after(() => rmSync(base, { recursive: true, force: true }));
    return join(base, 'root');
  };

  it('sets the shared editor\'s files aside before it listens', async (t) => {
    const dataRoot = rootDir(t);
    const first = await start({ ...readConfig(ENV), dataRoot }, { port: 0 });
    await first.stop();
    writeFileSync(join(dataRoot, 'shared-project'), 'everyone\'s');
    const running = await start({ ...readConfig(ENV), dataRoot }, { port: 0 });
    t.after(() => running.stop());
    assert.ok(existsSync(join(dataRoot, 'unassigned', 'shared-project')));
    assert.ok(!existsSync(join(dataRoot, 'shared-project')));
    assert.equal(await get(running.gate.address().port, '/health'), 200);
  });

  it('empties what editors left in their tmp folders when the server was last cut off', async (t) => {
    const dataRoot = rootDir(t);
    const first = await start({ ...readConfig(ENV), dataRoot }, { port: 0 });
    await first.stop();
    const { dir } = openUsers(dataRoot).ensure('alice');
    writeFileSync(join(dir, 'tmp', 'bundle'), 'x');
    writeFileSync(join(dir, 'data', 'project'), 'mine');
    const running = await start({ ...readConfig(ENV), dataRoot }, { port: 0 });
    t.after(() => running.stop());
    assert.ok(!existsSync(join(dir, 'tmp', 'bundle')));
    assert.ok(existsSync(join(dir, 'data', 'project')));
  });

  it('starts all the same when the tmp folders cannot be emptied', async (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    const running = await start({ ...readConfig(ENV), dataRoot: rootDir(t) },
      { port: 0, clearTmps: async () => { throw new Error('rm timed out'); } });
    t.after(() => running.stop());
    assert.equal(await get(running.gate.address().port, '/health'), 200);
    assert.match(logged.mock.calls[0].arguments.join(' '), /rm timed out/);
  });

  it('checks before it serves that one user ID cannot read another\'s files, and leaves nothing behind', async (t) => {
    const dataRoot = rootDir(t);
    const running = await start({ ...readConfig(ENV), dataRoot }, { port: 0 });
    await running.stop();
    assert.deepEqual(readdirSync(dataRoot).sort(), ['unassigned', 'users']);
    // Every way in which the server could fail to keep users apart must stop it.
    const asRootInstead = (_uid, args) => [args[0], args.slice(1)];
    const alwaysFirst = (uid, args) => editorCommand(Math.min(uid, 19_998), args);
    const withGroups = (uid, args) => ['/usr/bin/setpriv', [`--reuid=${uid}`, `--regid=${uid}`, '--groups=0', '--', ...args]];
    const cannotRun = () => ['/nowhere/setpriv', []];
    for (const command of [asRootInstead, alwaysFirst, withGroups, cannotRun]) {
      await assert.rejects(selfTest(dataRoot, { command }), /self-test/, command.name);
      await assert.rejects(start({ ...readConfig(ENV), dataRoot }, { port: 0, test: (root) => selfTest(root, { command }) }), /self-test/);
      assert.ok(!existsSync(join(dataRoot, 'self-test')));
    }
    // A disk that keeps neither owners nor modes.
    await assert.rejects(selfTest(dataRoot, { chown: () => {} }), /self-test/);
    await assert.rejects(selfTest(dataRoot, { modes: { folder: 0o755, file: 0o644 } }), /self-test/);
  });

  it('stops an editor that fills the disk, and lets its user back in', { timeout: 30_000 }, async (t) => {
    t.mock.method(console, 'error', () => {});
    const MIB = 1024 ** 2;
    let data = 10 * MIB;
    const started = [];
    const spawn = async (user) => {
      let end;
      const down = new Promise((resolve) => { end = resolve; });
      started.push({ user, killed: false });
      const mine = started.at(-1);
      return { port: 9, secret: 'e', down, exited: down.then(() => true), kill() { mine.killed = true; end(); } };
    };
    const running = await start({ ...readConfig(ENV), dataRoot: rootDir(t) },
      { port: 0, spawn, disk: { usage: async () => ({ data, tmp: 0 }), tickMs: 5, measureMs: 5 } });
    t.after(() => running.stop());
    const open = () => get(running.gate.address().port, '/', { cookie: `__Host-sc_session=${signSession('alice', SECRET, 'https://cut.test')}` });
    await open();
    data = 2048 * MIB;
    while (!started[0].killed) await new Promise((resolve) => setTimeout(resolve, 5));
    await open(); // over the quota, and in again
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(started.length, 2);
    assert.equal(started[1].killed, false);
  });

  for (const signal of ['SIGTERM', 'SIGINT']) {
    it(`stops every editor and exits on ${signal}`, { timeout: 20_000 }, async (t) => {
      const script = `
        import { run } from ${JSON.stringify(MAIN)};
        const spawn = async (user, { publicOrigin }) => {
          let end;
          const down = new Promise((resolve) => { end = resolve; });
          console.log('started', publicOrigin);
          return { port: 9, secret: 'e', down, exited: down.then(() => true), kill() { console.log('killed'); setTimeout(end, 50); } };
        };
        const running = await run(process.env, { port: 0, spawn });
        console.log('port', running.gate.address().port);
      `;
      const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...ENV, SMARTCUT_DATA_ROOT: rootDir(t) }, stdio: ['ignore', 'pipe', 'inherit'],
      });
      t.after(() => child.kill('SIGKILL'));
      let out = '';
      child.stdout.setEncoding('utf8').on('data', (chunk) => { out += chunk; });
      while (!/^port \d+$/m.test(out)) await once(child.stdout, 'data');
      const port = Number(/^port (\d+)$/m.exec(out)[1]);
      // Nothing listens on the fake editor's port, so the answer is 502; the editor was started all the same.
      assert.equal(await get(port, '/', { cookie: `__Host-sc_session=${signSession('alice', SECRET, 'https://cut.test')}` }), 502);
      child.kill(signal);
      const [code] = await once(child, 'close');
      assert.equal(code, 0);
      assert.match(out, /started https:\/\/cut\.test\n/);
      assert.match(out, /^killed$/m);
    });
  }
});
