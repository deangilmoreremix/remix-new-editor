// Each SmartCut user gets a permanent Linux user ID and a folder only that ID can read. The gate runs as root and owns everything here
// except the inside of <root>/users/<key>, which belongs to its user and must be treated as hostile (links, odd names).
import { execFile } from 'node:child_process';
import { chmodSync, closeSync, fsyncSync, lchownSync, lstatSync, mkdirSync, opendirSync, openSync, readdirSync, readFileSync, renameSync,
  rmSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { userKey } from './token.mjs';

const KEEP = new Set(['users', 'unassigned', 'registry.json']);
const KEY = /^[0-9a-f]{32}$/;

const statOf = (path) => lstatSync(path, { throwIfNoEntry: false });

/** Makes `path` a real directory (never a link to one) and returns it. */
function directory(path) {
  if (!statOf(path)) mkdirSync(path, { recursive: true, mode: 0o700 });
  if (!lstatSync(path).isDirectory()) throw new Error(`${path} is not a directory`);
  return path;
}

/** The registry as a Map of user key to uid. Anything doubtful throws: numbering again would give one user another's files. */
function readRegistry(file, usersDir, baseUid) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (error) {
    if (error.code !== 'ENOENT' || readdirSync(usersDir).length) throw new Error(`Cannot read ${file}: ${error.message}`, { cause: error });
    return new Map();
  }
  let users;
  try { users = JSON.parse(text).users; } catch { /* reported below */ }
  const entries = users && typeof users === 'object' && !Array.isArray(users) ? Object.entries(users) : null;
  const sound = entries?.every(([key, uid]) => KEY.test(key) && Number.isSafeInteger(uid) && uid >= baseUid)
    && new Set(entries.map(([, uid]) => uid)).size === entries.length;
  if (!sound) throw new Error(`${file} is corrupt; repair or restore it`);
  const map = new Map(entries);
  // An older copy of the registry would hand out the uid of a user it has forgotten.
  const forgotten = readdirSync(usersDir).find((name) => !map.has(name));
  if (forgotten !== undefined) throw new Error(`${file} has no entry for users/${forgotten}; repair or restore it`);
  return map;
}

// Written aside, flushed, then renamed over the old one, so a killed process cannot leave half a registry.
function writeRegistry(file, users) {
  const temp = `${file}.tmp`;
  rmSync(temp, { force: true });
  const fd = openSync(temp, 'wx', 0o600);
  try {
    writeFileSync(fd, JSON.stringify({ users: Object.fromEntries(users) }));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temp, file);
}

// The user can change the tree while it is walked: what has gone, or is no longer a folder, counts as nothing.
const GONE = new Set(['ENOENT', 'ENOTDIR']);

// The walk blocks the gate, and its user decides how much there is to walk, so it is bounded. A tree past a bound counts as endless.
const WALK_ENTRIES = 50_000;
const WALK_MS = 2000;

function bytesIn(path, budget) {
  let dir;
  try {
    const stat = lstatSync(path);
    if (!stat.isDirectory()) return stat.size;
    // Names as bytes: a name that is not UTF-8 would otherwise not be found again, and so not counted. Read one at a time: a
    // single folder may hold more names than there is time to list.
    dir = opendirSync(path, { encoding: 'buffer' });
    let sum = 0;
    for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
      budget.entries -= 1;
      if (budget.entries < 0 || Date.now() > budget.until) return Infinity;
      sum += bytesIn(Buffer.concat([Buffer.from(path), Buffer.from('/'), entry.name]), budget);
      if (sum === Infinity) break;
    }
    return sum;
  } catch (error) {
    if (GONE.has(error.code)) return 0;
    if (error.code === 'ENAMETOOLONG') return Infinity; // too deep to count, so over any quota
    throw error;
  } finally {
    dir?.closeSync();
  }
}

/**
 * Removes everything in a user's tmp folder, where an editor that was killed leaves its half-made files. Only call this while none
 * of the user's processes run. The work is root's, in a folder the user controls, so it is left to `rm`, which removes links without
 * following them and copes with names and depths that Node's own removal does not.
 */
export async function emptyTmp({ dir, uid }, chown = lchownSync) {
  const tmp = join(dir, 'tmp');
  await remove([tmp]);
  mkdirSync(tmp, { mode: 0o700 });
  chown(tmp, uid, uid);
}

const remove = (paths, timeout = 60_000) => promisify(execFile)('/bin/rm', ['-rf', '--', ...paths], { timeout });

export function openUsers(root, { chown = lchownSync, baseUid = 20000 } = {}) {
  const usersDir = join(root, 'users');
  // User IDs may pass through these two to their own folder, but not list them.
  for (const path of [root, usersDir]) chmodSync(directory(path), 0o711);
  const file = join(root, 'registry.json');
  if (statOf(file)?.isFile()) chmodSync(file, 0o600);
  const users = readRegistry(file, usersDir, baseUid);

  return {
    ensure(sub) {
      const key = userKey(sub);
      let uid = users.get(key);
      if (uid === undefined) {
        uid = [...users.values()].reduce((next, used) => Math.max(next, used + 1), baseUid);
        // Saved before the folder exists, so a folder never has a uid the registry has forgotten.
        writeRegistry(file, new Map(users).set(key, uid));
        users.set(key, uid);
      }
      const dir = directory(join(usersDir, key));
      chmodSync(dir, 0o700);
      // The user can change what is inside `dir`, so nothing here may follow a link (hence lchown, and no chmod).
      for (const sub of ['data', 'tmp']) chown(directory(join(dir, sub)), uid, uid);
      chown(dir, uid, uid);
      return { key, uid, dir };
    },

    usedBytes(key, { maxEntries = WALK_ENTRIES, maxMs = WALK_MS } = {}) {
      if (!KEY.test(key)) throw new Error('Not a user key');
      return bytesIn(join(usersDir, key), { entries: maxEntries, until: Date.now() + maxMs });
    },

    has: (sub) => users.has(userKey(sub)),

    /**
     * Removes every user's tmp folder: what is left if the server is cut off. Only call this before any editor starts. The server
     * is not listening yet, so it gets little time.
     */
    async clearTmps() {
      if (users.size) await remove([...users.keys()].map((key) => join(usersDir, key, 'tmp')), 10_000);
    },

    freeBytes() {
      const { bavail, bsize } = statfsSync(root);
      return bavail * bsize;
    },
  };
}

/** Moves what the single shared editor left in `root` to a folder no user can read. Returns the names moved. Run before any editor starts. */
export function migrateShared(root) {
  mkdirSync(root, { recursive: true });
  const aside = directory(join(root, 'unassigned'));
  chmodSync(aside, 0o700);
  const names = readdirSync(root).filter((name) => !KEEP.has(name));
  for (const name of names) {
    // rename() would replace a file from an earlier run, so take a free name.
    let to = join(aside, name);
    for (let n = 1; statOf(to); n += 1) to = join(aside, `${name}.${n}`);
    renameSync(join(root, name), to);
  }
  return names;
}
