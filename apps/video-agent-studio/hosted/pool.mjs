// One editor process per signed-in user, under that user's Linux ID, at most `max` at a time. A running editor executes its user's code,
// so nothing it sends is believed without checking.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { userKey } from './token.mjs';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = fileURLToPath(new URL('editor.mjs', import.meta.url));
const MAX_MESSAGE = 1024;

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
    BROWSER: 'none',
    SC_EDITOR_SECRET: secret,
  };
}

/**
 * Starts one editor and resolves `{port, secret, kill(), exited}` when it listens. The editor reports its port as one JSON line on fd 3.
 * That is a plain pipe on purpose: Node's own IPC channel throws inside the parent on a malformed message, which would let a user
 * crash the gate. A start that fails, takes too long or sends anything else is killed and rejects.
 */
export async function spawnEditor(user, { publicOrigin, timeoutMs = 60_000, entry = ENTRY, nodeArgs = ['--import', 'tsx'], cwd = APP_DIR }) {
  const { uid } = user;
  if (!Number.isSafeInteger(uid) || uid <= 0) throw new Error(`Not a user uid: ${uid}`);
  const secret = randomBytes(32).toString('base64url');
  // With uid and gid set, Node also drops every supplementary group. Detached: its own process group, so its renderers die with it.
  const child = spawn(process.execPath, [...nodeArgs, entry], {
    cwd, uid, gid: uid, detached: true, env: editorEnv(user, secret, publicOrigin), stdio: ['ignore', 'inherit', 'inherit', 'pipe'],
  });
  if (child.pid === undefined) throw await new Promise((resolve) => child.once('error', resolve));

  const killGroup = () => {
    try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  };
  let gone = false;
  const exited = new Promise((resolve) => child.once('exit', () => {
    gone = true;
    killGroup(); // whatever it had started
    resolve();
  }));
  // Once it has exited its process group number is free for reuse, so never signal it again.
  const kill = () => { if (!gone) killGroup(); };

  const channel = child.stdio[3];
  let timer;
  try {
    const port = await new Promise((resolve, reject) => {
      let text = '';
      timer = setTimeout(() => reject(new Error('The editor did not start in time')), timeoutMs);
      exited.then(() => reject(new Error('The editor exited while starting')));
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
    return { port, secret, kill, exited };
  } catch (error) {
    kill();
    throw error;
  } finally {
    clearTimeout(timer);
    channel.destroy(); // nothing more is read from the editor
  }
}

/**
 * `users` is openUsers() and `spawnEditor(user)` resolves `{port, secret, kill(), exited}`.
 * An editor stops after `idleMs` without an acquire(), unless it is held.
 */
export function createPool({ users, spawnEditor, max = 2, idleMs = 300_000, now = Date.now, sweepMs = 10_000 }) {
  const entries = new Map(); // user key -> {ready, editor, lastUsed, holds, cancelled}
  let closed = false;

  const drop = (key, entry) => { if (entries.get(key) === entry) entries.delete(key); };

  // A starting editor cannot be killed yet. It keeps its slot until it has started, and is killed then.
  function release(key) {
    const entry = entries.get(key);
    if (!entry) return;
    if (!entry.editor) { entry.cancelled = true; return; }
    entries.delete(key);
    entry.editor.kill();
  }

  function sweep() {
    for (const [key, { editor, holds, lastUsed }] of entries) {
      if (editor && !holds && now() - lastUsed > idleMs) release(key);
    }
  }
  const timer = setInterval(sweep, sweepMs).unref();

  async function start(sub, key, entry) {
    try {
      const editor = await spawnEditor(users.ensure(sub));
      if (entry.cancelled) {
        editor.kill();
        throw new Error('The editor was stopped while starting');
      }
      entry.editor = editor;
      entry.lastUsed = now();
      // A dead editor's port can be taken by anyone, so forget it the moment it exits.
      editor.exited.then(() => drop(key, entry));
      return { port: editor.port, secret: editor.secret, key };
    } catch (error) {
      drop(key, entry);
      throw error;
    }
  }

  function acquire(sub) {
    if (closed) return Promise.reject(new Error('The pool is stopped'));
    const key = userKey(sub);
    let entry = entries.get(key);
    if (entry?.cancelled) return entry.ready.catch(() => {}).then(() => acquire(sub));
    if (!entry) {
      if (entries.size >= max) sweep();
      if (entries.size >= max) return Promise.reject(new BusyError());
      // In the map before anything is awaited, so parallel requests share this start.
      entry = { editor: null, holds: 0, lastUsed: now(), cancelled: false };
      entries.set(key, entry);
      entry.ready = start(sub, key, entry);
    }
    entry.lastUsed = now();
    return entry.ready;
  }

  return {
    acquire,
    release,
    sweep,
    hold(key) {
      const entry = entries.get(key);
      if (entry) entry.holds += 1;
    },
    unhold(key) {
      const entry = entries.get(key);
      if (!entry?.holds) return;
      entry.holds -= 1;
      entry.lastUsed = now();
    },
    /** Kills every editor. Resolves once the ones still starting are dead too. */
    async stopAll() {
      closed = true;
      clearInterval(timer);
      const pending = [...entries.values()].map((entry) => entry.ready);
      for (const key of [...entries.keys()]) release(key);
      await Promise.allSettled(pending);
    },
  };
}
