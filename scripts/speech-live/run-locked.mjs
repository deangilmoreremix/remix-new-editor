#!/usr/bin/env node
/** Runs a command while holding the machine-wide Chromium lock (browserLock.mjs): node scripts/speech-live/run-locked.mjs <owner> <cmd> [args...] */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { release, touch } from './browserLock.mjs';

// Same lock directory as browserLock.mjs, polled every second (the shared 10 s poll lets a faster re-acquirer starve a waiter).
const DIR = path.join(os.tmpdir(), 'ss-managed', 'browser.lock');
async function acquireFast(owner) {
  fs.mkdirSync(path.dirname(DIR), { recursive: true });
  for (;;) {
    try { fs.mkdirSync(DIR); fs.writeFileSync(path.join(DIR, 'owner'), `${owner} ${new Date().toISOString()}`); return; } catch { /* held */ }
    try { if (Date.now() - fs.statSync(path.join(DIR, 'owner')).mtimeMs > 45 * 60000) { fs.rmSync(DIR, { recursive: true, force: true }); continue; } } catch { /* owner file not written yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
async function withBrowserLock(owner, fn) { await acquireFast(owner); const beat = setInterval(touch, 60000); try { return await fn(); } finally { clearInterval(beat); release(); } }

const [owner, cmd, ...args] = process.argv.slice(2);
if (!owner || !cmd) { console.error('usage: run-locked.mjs <owner> <cmd> [args...]'); process.exit(2); }
const code = await withBrowserLock(owner, () => new Promise((resolve) => {
  const c = spawn(cmd, args, { stdio: 'inherit' });
  c.on('exit', (k) => resolve(k ?? 1));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => c.kill(sig));
}));
process.exit(code);
