// The hosted SmartCut's process: reads its settings, sets aside what the single shared editor left on the disk, and starts the gate.
// Runs as root (under tini), because each user's editor is started under that user's Linux ID.
import { execFile } from 'node:child_process';
import { chmodSync, lchownSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchDisk } from './disk.mjs';
import { createGate } from './gate.mjs';
import { USER_QUOTA_BYTES } from './limits.mjs';
import { createPool, editorCommand, spawnEditor } from './pool.mjs';
import { migrateShared, openUsers } from './users.mjs';

const PORT = 5199;
// One: with two, an export went past 3.5 GB of the server's 4 GB.
const MAX_EDITORS = 1;
const EDITOR_IDLE_MS = 300_000;
const DATA_ROOT = '/home/node/.openchatcut';
// Below the first user's (users.mjs), so nobody's.
const TEST_UIDS = [19_998, 19_999];

/** The settings from the environment. Throws, naming the variable, if one is missing or unsound. */
export function readConfig(env) {
  const secret = env.SMARTCUT_SSO_SECRET ?? '';
  if (secret.length < 32) throw new Error('SMARTCUT_SSO_SECRET must be set to at least 32 characters');
  const origin = (name, value) => {
    let url;
    try { url = new URL(value); } catch { /* reported below */ }
    if (url?.protocol !== 'https:' && url?.protocol !== 'http:') throw new Error(`${name} must be an http(s) address, got "${value}"`);
    return url.origin;
  };
  const sites = (env.SMARTCUT_SITE_ORIGINS ?? '').split(',').map((site) => site.trim()).filter(Boolean);
  if (!sites.length) throw new Error('SMARTCUT_SITE_ORIGINS must list the sites that may open SmartCut, separated by commas');
  return {
    secret,
    publicOrigin: origin('SMARTCUT_PUBLIC_ORIGIN', env.SMARTCUT_PUBLIC_ORIGIN ?? ''),
    siteOrigins: sites.map((site) => origin('SMARTCUT_SITE_ORIGINS', site)),
    dataRoot: env.SMARTCUT_DATA_ROOT || DATA_ROOT,
  };
}

/**
 * Rejects unless a process started the way an editor is really runs as its own user ID, without rights, and cannot read what belongs
 * to another ID on the data disk, or the gate's environment, which holds the secret. All of the users' privacy rests on that.
 */
export async function selfTest(root, {
  command = editorCommand, chown = lchownSync, modes = { folder: 0o700, file: 0o600 }, timeoutMs = 20_000,
} = {}) {
  const [owner, other] = TEST_UIDS;
  const fail = (why) => { throw new Error(`self-test: ${why}`); };
  const dir = join(root, 'self-test');
  const secret = 'only-for-its-owner';
  // What `uid` can say about itself, then what it reads of `path`, if anything.
  const readAs = (uid, path) => new Promise((resolve) => {
    execFile(...command(uid, ['/bin/sh', '-c',
      'echo "ids $(id -u) $(id -g) $(id -G)"; grep -E "^(CapEff|NoNewPrivs):" /proc/self/status; cat -- "$1" 2>/dev/null; echo end',
      'sh', path]), { env: { PATH: process.env.PATH }, cwd: '/', timeout: timeoutMs, killSignal: 'SIGKILL' },
    (error, out) => resolve(error ? `failed: ${error.message}` : out));
  });
  const bare = (uid) => `ids ${uid} ${uid} ${uid}\nNoNewPrivs:\t1\nCapEff:\t0000000000000000\n`;
  const sorted = (text) => text.replace(/^(CapEff:.*\n)(NoNewPrivs:.*\n)/m, '$2$1');
  rmSync(dir, { recursive: true, force: true });
  try {
    // As in a user's folder: closed itself, with files that are closed too. Beside it, a closed file in an open folder.
    mkdirSync(join(dir, 'closed'), { recursive: true });
    writeFileSync(join(dir, 'closed', 'file'), secret);
    writeFileSync(join(dir, 'file'), secret);
    chmodSync(dir, 0o755);
    chmodSync(join(dir, 'closed', 'file'), 0o644);
    chmodSync(join(dir, 'file'), modes.file);
    chmodSync(join(dir, 'closed'), modes.folder);
    for (const path of [['closed', 'file'], ['closed'], ['file']]) chown(join(dir, ...path), owner, owner);
    for (const path of [join(dir, 'closed', 'file'), join(dir, 'file')]) {
      const own = sorted(await readAs(owner, path));
      if (own !== `${bare(owner)}${secret}end\n`) fail(`a user ID could not be switched to, or could not read its own file: ${own}`);
      const others = sorted(await readAs(other, path));
      if (others !== `${bare(other)}end\n`) fail(`one user ID can read another's file, or could not be switched to: ${others}`);
    }
    if (sorted(await readAs(other, `/proc/${process.pid}/environ`)) !== `${bare(other)}end\n`) fail('a user ID can read the gate\'s environment');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Says in the log whether the kernel stops a user from making a link to another's file. */
function logHardlinks() {
  let value = 'unknown';
  try { value = readFileSync('/proc/sys/fs/protected_hardlinks', 'utf8').trim(); } catch { /* said as unknown */ }
  console[value === '1' ? 'log' : 'error'](`[gate] fs.protected_hardlinks is ${value}${value === '1' ? '' : '; it must be 1'}`);
}

/** Starts the gate and resolves `{gate, stop()}` once it listens. `stop` resolves when no editor is left. */
export async function start(
  { secret, publicOrigin, siteOrigins, dataRoot },
  { port = PORT, spawn = spawnEditor, clearTmps = (users) => users.clearTmps(), test = selfTest, disk } = {},
) {
  // Before anything that could start an editor: no user may see what the shared editor left.
  const moved = migrateShared(dataRoot);
  if (moved.length) console.log(`[gate] moved ${moved.length} entries of the shared editor to unassigned/`);
  const users = openUsers(dataRoot);
  await test(dataRoot);
  console.log('[gate] self-test passed: user IDs are kept apart');
  logHardlinks();
  // Only to free disk space, and each editor start empties its own user's tmp, so a failure here does not keep the server down.
  await clearTmps(users).catch((error) => console.error('[gate] could not empty the tmp folders:', error.message));
  const lowest = new Map(); // for watchDisk, across the editors of one user
  const pool = createPool({
    users, max: MAX_EDITORS, idleMs: EDITOR_IDLE_MS,
    async spawnEditor(user, options) {
      const end = await watchDisk(user, { quota: USER_QUOTA_BYTES, lowest, stop: (key) => pool.release(key), ...disk });
      try {
        const editor = await spawn(user, { publicOrigin, ...options });
        editor.down.then(end);
        return editor;
      } catch (error) {
        end();
        throw error;
      }
    },
  });
  const gate = createGate({ secret, publicOrigin, siteOrigins, pool, users, quota: USER_QUOTA_BYTES });
  await new Promise((resolve, reject) => {
    gate.once('error', reject);
    gate.listen(port, '0.0.0.0', () => { gate.off('error', reject); resolve(); });
  });
  return {
    gate,
    async stop() {
      gate.close();
      gate.closeAllConnections();
      await pool.stopAll();
    },
  };
}

/** start(), then stops every editor and exits on SIGTERM or SIGINT. */
export async function run(env, options) {
  if (process.getuid() !== 0) throw new Error('SmartCut must start as root, to run each user\'s editor under its own user ID');
  const running = await start(readConfig(env), options);
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      running.stop().then(() => process.exit(0), (error) => {
        console.error('[gate] could not stop cleanly:', error?.message ?? error);
        process.exit(1);
      });
    });
  }
  console.log(`[gate] listening on port ${running.gate.address().port}`);
  return running;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.env).catch((error) => {
    console.error(`SmartCut did not start: ${error.message}`);
    process.exit(1);
  });
}
