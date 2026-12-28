// One editor process per signed-in user, under that user's Linux ID, at most `max` at a time. A running editor executes its user's code,
// so nothing it sends is believed without checking.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { userKey } from './token.mjs';
import { USER_QUOTA_BYTES } from './limits.mjs';
import { emptyTmp } from './users.mjs';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = fileURLToPath(new URL('editor.mjs', import.meta.url));
const MAX_MESSAGE = 1024;
const SETPRIV = '/usr/bin/setpriv';
const PRLIMIT = '/usr/bin/prlimit';
// Processes and threads of one user together. An export was seen to use about 200 on 2 CPUs; more CPUs mean more threads.
const MAX_PROCESSES = 2048;
// 0 is the gate's own, 1000 the most: when memory runs out, the kernel ends something of an editor and not the gate.
const OOM_SCORE = 800;

// Run `args` as the user, with no supplementary groups and no way to gain rights from a program. setpriv is started as root and
// changes user only after the exec, so the gate's spawn() never waits on a child that the user can already signal: a process of the
// user could stop it and freeze the gate.
const asUser = (uid, args) => [SETPRIV, [`--reuid=${uid}`, `--regid=${uid}`, '--clear-groups', '--no-new-privs', '--', ...args]];

/**
 * The command that runs `args` as an editor's process: as the user, and under limits set by root before the change of user, which the
 * user cannot raise. Each step replaces the one before it, so it is one process throughout.
 */
export function editorCommand(uid, args) {
  const [program, rest] = asUser(uid, args);
  return ['/bin/sh', ['-c', `echo ${OOM_SCORE} 2>/dev/null >/proc/self/oom_score_adj; exec "$@"`, 'sh',
    PRLIMIT, `--nproc=${MAX_PROCESSES}:${MAX_PROCESSES}`, '--', program, ...rest]];
}

export class BusyError extends Error {
  name = 'BusyError';
  constructor() { super('The editor is busy, try again in a few minutes'); }
}

/** Everything an editor may know. Built from nothing, so none of the gate's secrets reach it. */
export function editorEnv({ dir }, secret, publicOrigin) {
  return {
    PATH: process.env.PATH,
    HOME: dir,
    TMPDIR: join(dir, 'tmp'),
    OPENCHATCUT_DATA_DIR: join(dir, 'data'),
    OPENCHATCUT_SETTINGS_FILE: join(dir, 'settings.env'),
    OPENCHATCUT_EDITOR_URL: publicOrigin,
    OPENCHATCUT_MAX_ACTIVE_EXPORTS: '1',
    UPLOAD_MAX_BYTES: String(USER_QUOTA_BYTES), // upstream's own is 20 GiB for each upload or import from an address
    BROWSER: 'none',
    SC_EDITOR_SECRET: secret,
  };
}

// Never root, and never the gate's own uid: reap() kills everything the uid owns.
function assertUserUid(uid) {
  if (!Number.isSafeInteger(uid) || uid <= 0 || uid === process.getuid()) throw new Error(`Not a user uid: ${uid}`);
}

/** The pids of the uid's processes that can still run. Throws if they cannot be listed. */
export function processesOf(uid) {
  return readdirSync('/proc').filter((pid) => {
    if (!/^\d+$/.test(pid)) return false;
    let status;
    try { status = readFileSync(`/proc/${pid}/status`, 'utf8'); } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ESRCH') return false; // it has just ended
      throw error;
    }
    const ids = /^Uid:\s+(.*)$/m.exec(status)?.[1].split(/\s+/);
    // A process shown as a zombie can still have running threads.
    return ids?.includes(String(uid)) && !(/^State:\s+[ZX]/m.test(status) && /^Threads:\s+1$/m.test(status));
  }).map(Number);
}

const killPid = (pid) => process.kill(pid, 'SIGKILL');

// `kill -9 -1` as the user reaches all its processes at once, also ones forked since they were listed. The user can stop the process
// that does it, so it gets `timeoutMs` and is then killed.
function killAllAs(uid, timeoutMs) {
  return new Promise((resolve) => {
    let helper;
    try {
      helper = spawn(...asUser(uid, ['/bin/sh', '-c', 'kill -9 -1']), { env: {}, cwd: '/', stdio: 'ignore' });
    } catch { resolve(); return; } // counted as a failed attempt
    const done = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(() => { helper.kill('SIGKILL'); done(); }, timeoutMs);
    helper.once('exit', done).once('error', done);
  });
}

/**
 * Kills every process of a user, including ones that left the editor's process group with setsid. Each attempt first kills them one by
 * one as root, which the user cannot stop or block, then all at once as the user. Resolves true once none is left, or logs and
 * resolves false after `attempts`. A look at the processes that fails counts as some being left.
 */
export async function reap(uid, { attempts = 50, delayMs = 100, timeoutMs = 1000, processes = processesOf, kill = killPid } = {}) {
  assertUserUid(uid);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      for (const pid of processes(uid)) {
        try { kill(pid); } catch { /* already gone */ }
      }
    } catch { /* the kill below needs no list */ }
    await killAllAs(uid, timeoutMs);
    try { if (!processes(uid).length) return true; } catch { /* try again */ }
    await sleep(delayMs);
  }
  console.error(`[pool] processes of uid ${uid} may still be running after ${attempts} attempts to kill them`);
  return false;
}

// An editor's output goes to the gate's log, marked with its user and at most `limit` characters per window. It is always read, so
// an editor is never blocked, and control characters are removed so that it cannot pass its lines off as someone else's.
function relayOutput(streams, key, write, limit, windowMs) {
  let since = 0;
  let used = 0;
  let full = false;
  const relay = (chunk) => {
    if (Date.now() - since >= windowMs) { since = Date.now(); used = 0; full = false; }
    if (full) return;
    let out = '';
    for (const line of chunk.split('\n')) {
      const clean = line.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
      if (!clean) continue;
      const marked = `[${key}] ${clean}\n`;
      if (used + marked.length > limit) {
        full = true;
        out += `[${key}] output dropped\n`;
        break;
      }
      used += marked.length;
      out += marked;
    }
    if (out) write(out);
  };
  for (const stream of streams) stream.setEncoding('utf8').on('error', () => {}).on('data', relay);
}

/**
 * Starts one editor and resolves `{port, secret, kill(), down, exited}` when it listens. `down` resolves when the editor process
 * has ended. `exited` resolves true once nothing of its user is left running and its tmp is emptied, or false if that could not be
 * brought about. A start that fails, takes too long, is aborted through `signal` or sends anything unsound is killed, and rejects
 * after the same clean-up; the error's `stuck` is true if processes of the user may still run.
 *
 * Nothing is started until no process of the user is left (`reapUser`), whatever an earlier reap ended with; the user's tmp folder
 * is then emptied (`clearTmp`), as it is again after the editor's end.
 *
 * The editor reports its port as one JSON line on fd 3. That is a plain pipe on purpose: Node's own IPC channel throws inside the
 * parent on a malformed message, which would let a user crash the gate.
 */
export async function spawnEditor(user, {
  publicOrigin, signal, timeoutMs = 60_000, entry = ENTRY, nodeArgs = ['--import', 'tsx'], cwd = APP_DIR,
  write = (text) => process.stdout.write(text), logLimit = 65_536, logWindowMs = 10_000, reapUser = reap, clearTmp = emptyTmp,
}) {
  const { key, uid } = user;
  assertUserUid(uid);
  const aborted = () => new Error('The editor was stopped while starting');
  if (signal?.aborted) throw aborted();
  if (!await reapUser(uid)) throw Object.assign(new Error(`Processes of uid ${uid} are still running`), { stuck: true });
  // Only now that nothing of the user runs. What an earlier editor left there would count against the quota for good.
  await clearTmp(user);
  if (signal?.aborted) throw aborted();
  const secret = randomBytes(32).toString('base64url');
  // Detached: its own process group.
  const child = spawn(...editorCommand(uid, [process.execPath, ...nodeArgs, entry]), {
    cwd, detached: true, env: editorEnv(user, secret, publicOrigin), stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
  });
  if (child.pid === undefined) throw await new Promise((resolve) => child.once('error', resolve));
  relayOutput([child.stdout, child.stderr], key, write, logLimit, logWindowMs);

  const killGroup = () => {
    try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  };
  let gone = false;
  const down = new Promise((resolve) => child.once('exit', () => {
    gone = true;
    killGroup(); // at once; reap() then catches what left the group
    resolve();
  }));
  // Emptied again once nothing of the user is left: a rendering editor leaves about 150 MB there, on the durable disk.
  const exited = down.then(() => reapUser(uid)).then(async (clear) => {
    if (clear) await clearTmp(user).catch((error) => console.error(`[pool] could not empty the tmp of ${key}:`, error.message));
    return clear;
  });
  // Once it has exited its process group number is free for reuse, so never signal it again.
  const kill = () => { if (!gone) killGroup(); };

  const channel = child.stdio[3];
  let timer;
  let onAbort;
  try {
    const port = await new Promise((resolve, reject) => {
      let text = '';
      timer = setTimeout(() => reject(new Error('The editor did not start in time')), timeoutMs);
      onAbort = () => reject(aborted());
      signal?.addEventListener('abort', onAbort);
      down.then(() => reject(new Error('The editor exited while starting')));
      channel.setEncoding('utf8').on('error', () => {}).on('data', (chunk) => {
        text += chunk;
        const end = text.indexOf('\n');
        if (end < 0 && text.length <= MAX_MESSAGE) return;
        let message;
        try { if (end >= 0 && end <= MAX_MESSAGE) message = JSON.parse(text.slice(0, end)); } catch { /* reported below */ }
        const sent = message?.port;
        if (Number.isInteger(sent) && sent >= 1 && sent <= 65535) resolve(sent);
        else reject(new Error('The editor reported a bad port'));
      });
    });
    if (gone) throw new Error('The editor exited while starting');
    return { port, secret, kill, down, exited };
  } catch (error) {
    kill();
    error.stuck = !await exited;
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    channel.destroy(); // nothing more is read from the editor
  }
}

/**
 * `users` is openUsers(). `spawnEditor(user, {signal})` resolves `{port, secret, kill(), down, exited}` as above, and rejects, once
 * cleaned up, when `signal` aborts. An editor stops after `idleMs` without an acquire(), unless it is held. A stopping editor is not
 * handed out, but keeps its slot until `exited`; if processes of its user may still run after that, until `reapAgain(user)`, tried on
 * every sweep, resolves true. Meanwhile everyone is told that the editor is busy.
 */
export function createPool({
  users, spawnEditor, max = 2, idleMs = 300_000, now = Date.now, sweepMs = 10_000, reapAgain = ({ uid }) => reap(uid),
}) {
  const entries = new Map(); // user key -> {ready, editor, lastUsed, holds, stopping, stuck, abort, gone, drop, settle}
  let closed = false;

  function stop(entry) {
    if (entry.stopping) return;
    entry.stopping = true;
    if (entry.editor) entry.editor.kill();
    else entry.abort.abort();
  }

  async function clean(entry) {
    if (entry.cleaning) return;
    entry.cleaning = true;
    if (await reapAgain(entry.stuck).catch(() => false)) entry.drop();
    entry.cleaning = false;
  }

  function sweep() {
    for (const entry of entries.values()) {
      if (entry.stuck) clean(entry);
      if (entry.editor && !entry.holds && now() - entry.lastUsed > idleMs) stop(entry);
    }
  }
  const timer = setInterval(sweep, sweepMs).unref();

  async function start(sub, key, entry) {
    let user;
    // After the end: the slot goes to the next user, or to nobody.
    const over = (clear) => {
      if (clear) { entry.drop(); return; }
      entry.stopping = true;
      entry.stuck = user;
      entry.settle();
    };
    try {
      user = users.ensure(sub);
      const editor = await spawnEditor(user, { signal: entry.abort.signal });
      entry.editor = editor;
      // A dead editor's port can be taken by anyone, so stop handing it out the moment it ends.
      editor.down.then(() => { entry.stopping = true; });
      editor.exited.then(over);
      if (entry.stopping) {
        editor.kill();
        await editor.exited;
        throw new Error('The editor was stopped while starting');
      }
      entry.lastUsed = now();
      return { port: editor.port, secret: editor.secret, key };
    } catch (error) {
      if (!entry.editor) over(!error.stuck); // spawnEditor has tried to clean up before rejecting
      throw error;
    }
  }

  function acquire(sub) {
    if (closed) return Promise.reject(new Error('The pool is stopped'));
    const key = userKey(sub);
    let entry = entries.get(key);
    if (entry?.stuck) return Promise.reject(new BusyError());
    if (entry?.stopping) return entry.gone.then(() => acquire(sub));
    if (!entry) {
      if (entries.size >= max) {
        sweep();
        const leaving = [...entries.values()].filter((other) => other.stopping && !other.stuck);
        if (!leaving.length) return Promise.reject(new BusyError());
        return Promise.race(leaving.map((other) => other.gone)).then(() => acquire(sub));
      }
      // In the map before anything is awaited, so parallel requests share this start.
      entry = { editor: null, holds: 0, lastUsed: now(), stopping: false, stuck: null, abort: new AbortController() };
      entry.gone = new Promise((resolve) => {
        entry.settle = resolve;
        entry.drop = () => {
          if (entries.get(key) === entry) entries.delete(key);
          resolve();
        };
      });
      entries.set(key, entry);
      entry.ready = start(sub, key, entry);
    }
    entry.lastUsed = now();
    return entry.ready;
  }

  return {
    acquire,
    sweep,
    release(key) {
      const entry = entries.get(key);
      if (entry) stop(entry);
    },
    /** Resolves when this user's editor process has ended; at once if there is none. */
    down(key) {
      return entries.get(key)?.editor?.down ?? Promise.resolve();
    },
    /** Keeps this user's editor from going idle until the returned function is called. It only ever releases its own hold. */
    hold(key) {
      const entry = entries.get(key);
      if (!entry) return () => {};
      entry.holds += 1;
      let held = true;
      return () => {
        if (!held) return;
        held = false;
        entry.holds -= 1;
        entry.lastUsed = now();
      };
    },
    /** Kills every editor, aborting those still starting. Resolves when nothing of them is left that can be killed. */
    async stopAll() {
      closed = true;
      clearInterval(timer);
      const all = [...entries.values()];
      all.forEach(stop);
      await Promise.all(all.map((entry) => entry.gone));
    },
  };
}
