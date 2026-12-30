/**
 * One Chromium at a time on this machine. `mkdir` is atomic, so whoever creates the directory holds the lock.
 *   import { withBrowserLock } from './browserLock.mjs'; await withBrowserLock('agent-a', async () => { ...launch browser... });
 *   node scripts/speech-live/browserLock.mjs status | release
 * A lock whose owner has not touched it for `staleMin` minutes is taken over (the owner crashed).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = path.join(os.tmpdir(), 'ss-managed', 'browser.lock');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function acquire(owner, { waitMin = Number(process.env.SS_LOCK_WAIT_MIN) || 60, staleMin = 45 } = {}) {
  fs.mkdirSync(path.dirname(DIR), { recursive: true });
  const t0 = Date.now();
  for (;;) {
    try { fs.mkdirSync(DIR); fs.writeFileSync(path.join(DIR, 'owner'), `${owner} ${new Date().toISOString()}`); return; } catch { /* held */ }
    try { if (Date.now() - fs.statSync(path.join(DIR, 'owner')).mtimeMs > staleMin * 60000) { fs.rmSync(DIR, { recursive: true, force: true }); continue; } } catch { /* owner file not written yet */ }
    if (Date.now() - t0 > waitMin * 60000) throw new Error(`browser lock still held by: ${status()}`);
    await sleep(Number(process.env.SS_LOCK_POLL_MS) || 10000); // SS_LOCK_POLL_MS=1000 polls as fast as run-locked.mjs, so a waiter is not starved
  }
}
export const touch = () => { try { fs.utimesSync(path.join(DIR, 'owner'), new Date(), new Date()); } catch { /* released */ } };
export const release = () => { fs.rmSync(DIR, { recursive: true, force: true }); };
export const status = () => { try { return fs.readFileSync(path.join(DIR, 'owner'), 'utf8'); } catch { return 'free'; } };
export async function withBrowserLock(owner, fn, opts) {
  await acquire(owner, opts);
  const beat = setInterval(touch, 60000);
  try { return await fn(); } finally { clearInterval(beat); release(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  if (process.argv[2] === 'release') { release(); console.log('released'); } else console.log(status());
}
