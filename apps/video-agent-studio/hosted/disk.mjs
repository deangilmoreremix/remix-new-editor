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
// An editor writes this much by being open.
const CRUMBS = 2 * MIB;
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
 * can come in and delete. `lowest` is shared by all watches: the smallest that each user's folder has been while over the quota, so
 * that starting the editor again gives no new room. Resolves the function that ends the watch.
 */
export async function watchDisk({ key, dir }, {
  quota, stop, lowest = new Map(), usage = folderUsage, tickMs = 1000, measureMs = 10_000,
  free = async (path) => { const { bavail, bsize } = await statfs(path); return bavail * bsize; },
}) {
  const [first, freeAtStart] = await Promise.all([usage(dir), free(dir)]);
  let least = first.data;
  let mostFree = freeAtStart;
  let freeAtLook = freeAtStart;
  let lookedAt = Date.now();
  let checking = false;
  let looking = false;
  let over = false;
  remember(first.data);

  function remember(data) {
    if (data <= quota) lowest.delete(key);
    else if (data !== Infinity) lowest.set(key, Math.min(data, lowest.get(key) ?? data));
  }
  function halt(what, left) {
    end();
    console.error(`[disk] stopping the editor of ${key}: ${what}, ${Math.round(left / MIB)} MiB free`);
    stop(key);
  }

  /** The free space alone, which is quick to ask: a disk that this editor fills is seen even while its folder is being measured. */
  async function check() {
    const left = await free(dir);
    if (over) return;
    mostFree = Math.max(mostFree, left);
    const gone = mostFree - left;
    if (left < LOW_DISK_BYTES && gone > TMP_ROOM + SLACK) { halt(`${Math.round(gone / MIB)} MiB of the disk gone`, left); return; }
    if (looking || (Date.now() - lookedAt < measureMs && freeAtLook - left < RUSH)) return;
    looking = true;
    look(left).catch(report).finally(() => { looking = false; });
  }

  async function look(left) {
    const { data, tmp } = await usage(dir);
    if (over) return;
    lookedAt = Date.now();
    freeAtLook = left;
    least = Math.min(least, data);
    const tmpOver = Math.max(0, tmp - TMP_ROOM);
    const full = data + tmpOver > quota || left < LOW_DISK_BYTES;
    // From the smallest it has been, in this run or an earlier one. Someone who was stopped for adding is above that already, and is
    // left alone while they add nothing to speak of.
    const most = Math.max(Math.min(least, lowest.get(key) ?? least) + SLACK, least + CRUMBS);
    // A folder that cannot be counted is judged by the space that has gone from the disk.
    const added = data === Infinity ? mostFree - left > TMP_ROOM + SLACK : data > most || tmpOver > 0;
    remember(data);
    if (full && added) halt(`${Math.round((data + tmp) / MIB)} MiB used`, left);
  }

  const report = (error) => console.error(`[disk] could not measure the folder of ${key}:`, error.message);
  const timer = setInterval(() => {
    if (checking) return;
    checking = true;
    check().catch(report).finally(() => { checking = false; });
  }, tickMs).unref();
  function end() {
    over = true;
    clearInterval(timer);
  }
  return end;
}
