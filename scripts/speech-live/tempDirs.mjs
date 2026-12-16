/**
 * Managed temp space for browser tests. Everything the Smart Speech tests
 * create lives under ONE root; cleanup only ever touches that root, checked by
 * resolved path, and refuses symlinks. There is no general-purpose delete here.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MANAGED_ROOT = path.join(os.tmpdir(), 'ss-managed');
const inside = (p) => { const r = path.resolve(p); return r !== MANAGED_ROOT && r.startsWith(MANAGED_ROOT + path.sep); };

export const freeMB = (dir = os.tmpdir()) => { try { const s = fs.statfsSync(dir); return Math.floor((s.bavail * s.bsize) / 1048576); } catch { return null; } };

/** Throws when free space is below what the next step needs (plus 1 GB headroom). */
export const assertFreeMB = (needMB, what = 'this step', dir = os.tmpdir()) => {
  const free = freeMB(dir);
  if (free !== null && free < needMB + 1024) throw new Error(`Not enough disk for ${what}: needs about ${needMB} MB plus 1 GB headroom, ${free} MB free. Run: node scripts/speech-live/tempDirs.mjs clean`);
  return free;
};

export const managedDir = (name) => { fs.mkdirSync(MANAGED_ROOT, { recursive: true }); return fs.mkdtempSync(path.join(MANAGED_ROOT, `${name}-`)); };

export const removeManaged = (dir) => { if (!inside(dir)) throw new Error(`Refusing to delete outside ${MANAGED_ROOT}: ${dir}`); try { if (fs.lstatSync(dir).isSymbolicLink()) return false; } catch { return false; } fs.rmSync(dir, { recursive: true, force: true }); return true; };

/** Remove managed dirs not touched for `olderThanMin` minutes. Returns the names removed. */
export const cleanManaged = (olderThanMin = 30) => {
  if (!fs.existsSync(MANAGED_ROOT)) return [];
  const cutoff = Date.now() - olderThanMin * 60000, gone = [];
  for (const n of fs.readdirSync(MANAGED_ROOT)) { const p = path.join(MANAGED_ROOT, n); try { if (fs.lstatSync(p).mtimeMs < cutoff && removeManaged(p)) gone.push(n); } catch { /* in use */ } }
  return gone;
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const cmd = process.argv[2];
  if (cmd === 'clean') { const before = freeMB(); const gone = cleanManaged(Number(process.argv[3] ?? 0)); console.log(`removed ${gone.length} managed dir(s); free ${before} -> ${freeMB()} MB`); }
  else console.log(`managed root ${MANAGED_ROOT}; free ${freeMB()} MB`);
}
