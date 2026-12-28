// Watches what a running editor writes. The quota in limits.mjs counts what users send; an editor also fetches, renders and runs its
// user's code, and only its folder shows how much of that stays. Nothing here holds up the gate.
import { execFile } from 'node:child_process';
import { statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { LOW_DISK_BYTES } from './limits.mjs';

const MIB = 1024 ** 2;
// Rendering needs room in tmp (a bundle of about 150 MB, and the film itself). It is emptied when the editor ends.
const TMP_ROOM = 256 * MIB;
// Saving projects and settings, and deleting, write a little too.
const SLACK = 16 * MIB;
// Disk space that goes this quickly is not left until the next measurement.
const RUSH = 128 * MIB;

/** `{data, tmp}`: bytes on the disk of a user's folder without its tmp, and of its tmp. `data` is Infinity if it cannot be counted. */
export function folderUsage(dir, { timeoutMs = 10_000, program = '/usr/bin/du' } = {}) {
  const tmp = join(dir, 'tmp');
  return new Promise((resolve) => {
    // du counts nothing twice, so the second total leaves out the first. It follows no links, and reports what vanishes meanwhile as
    // an error beside its totals.
    execFile(program, ['-s', '-0', '--block-size=1', '--', tmp, dir], { timeout: timeoutMs, killSignal: 'SIGKILL', env: { LC_ALL: 'C' } },
      (_error, out) => {
        const totals = new Map(String(out).split('\0').filter(Boolean).map((line) => {
          const at = line.indexOf('\t');
          return [line.slice(at + 1), Number(line.slice(0, at))];
        }));
        resolve({ data: totals.get(dir) ?? Infinity, tmp: totals.get(tmp) ?? 0 });
      });
  });
}

/**
 * Measures the folder of `user` before its editor starts, then again and again, and calls `stop(key)` once if the editor adds to it
 * while the folder is over `quota` or the disk is nearly full. What was there at the start is never the reason: a user over the quota
 * can come in and delete. Resolves the function that ends the watch.
 */
export async function watchDisk({ key, dir }, {
  quota, stop, usage = folderUsage, tickMs = 1000, measureMs = 10_000,
  free = async (path) => { const { bavail, bsize } = await statfs(path); return bavail * bsize; },
}) {
  const [first, freeAtStart] = await Promise.all([usage(dir), free(dir)]);
  let least = first.data;
  let freeAtLook = freeAtStart;
  let lookedAt = Date.now();
  let looking = false;
  let over = false;

  async function look() {
    const left = await free(dir);
    if (Date.now() - lookedAt < measureMs && freeAtLook - left < RUSH) return;
    const { data, tmp } = await usage(dir);
    if (over) return;
    lookedAt = Date.now();
    freeAtLook = left;
    least = Math.min(least, data);
    const tmpOver = Math.max(0, tmp - TMP_ROOM);
    const full = data + tmpOver > quota || left < LOW_DISK_BYTES;
    // A folder that cannot be counted is judged by the space that has gone from the disk.
    const added = data === Infinity ? freeAtStart - left > TMP_ROOM + SLACK : data - least > SLACK || tmpOver > 0;
    if (!full || !added) return;
    end();
    console.error(`[disk] stopping the editor of ${key}: ${Math.round((data + tmp) / MIB)} MiB used, ${Math.round(left / MIB)} MiB free`);
    stop(key);
  }

  const timer = setInterval(() => {
    if (looking) return;
    looking = true;
    look().catch((error) => console.error(`[disk] could not measure the folder of ${key}:`, error.message)).finally(() => { looking = false; });
  }, tickMs).unref();
  function end() {
    over = true;
    clearInterval(timer);
  }
  return end;
}
