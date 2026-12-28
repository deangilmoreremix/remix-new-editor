// The hosted SmartCut's process: reads its settings, sets aside what the single shared editor left on the disk, and starts the gate.
// Runs as root (under tini), because each user's editor is started under that user's Linux ID.
import { fileURLToPath } from 'node:url';
import { createGate } from './gate.mjs';
import { createPool, spawnEditor } from './pool.mjs';
import { migrateShared, openUsers } from './users.mjs';

const PORT = 5199;
// One: with two, an export went past 3.5 GB of the server's 4 GB.
const MAX_EDITORS = 1;
const EDITOR_IDLE_MS = 300_000;
const USER_QUOTA_BYTES = 1024 ** 3;
const DATA_ROOT = '/home/node/.openchatcut';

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

/** Starts the gate and resolves `{gate, stop()}` once it listens. `stop` resolves when no editor is left. */
export async function start(
  { secret, publicOrigin, siteOrigins, dataRoot },
  { port = PORT, spawn = spawnEditor, clearTmps = (users) => users.clearTmps() } = {},
) {
  // Before anything that could start an editor: no user may see what the shared editor left.
  const moved = migrateShared(dataRoot);
  if (moved.length) console.log(`[gate] moved ${moved.length} entries of the shared editor to unassigned/`);
  const users = openUsers(dataRoot);
  // Only to free disk space, and each editor start empties its own user's tmp, so a failure here does not keep the server down.
  await clearTmps(users).catch((error) => console.error('[gate] could not empty the tmp folders:', error.message));
  const pool = createPool({
    users, max: MAX_EDITORS, idleMs: EDITOR_IDLE_MS,
    spawnEditor: (user, options) => spawn(user, { publicOrigin, ...options }),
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
