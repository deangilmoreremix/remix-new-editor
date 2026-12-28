// What the users of the hosted SmartCut share: each one's disk quota, the room left on the disk, and the single export slot.

export const USER_QUOTA_BYTES = 1024 ** 3;
const NEW_USER_FREE_BYTES = 1024 ** 3;
/** With less than this free, nobody may add anything: the gate's own files and saved projects need what is left. */
export const LOW_DISK_BYTES = 512 * 1024 ** 2;

export const under = (path, route) => path === route || path.startsWith(`${route}/`);

// The only writes still passed on for a user with no room left: saving projects, the editor tab's own traffic, and deleting. Anything
// else, an editor route added later included, counts as adding media.
const NEEDS_NO_ROOM = ['/api/project-store', '/api/agent-runs', '/api/external-agent', '/llm', '/generate/progress', '/render-still',
  '/api/asr-models/delete', '/api/model-packs/delete', '/api/model-packs/cancel', '/api/keys/test'];
// Spellings that some handler behind a matching prefix might read as another path: those are never exempt.
const ODD_PATH = /[%\\#]|\/\/|(^|\/)\.\.?(\/|$)/;

/** `path` is the request target without its query, as the editor's router sees it: compared as text, case included. */
export function needsRoom(method, path) {
  if (method === 'GET' || method === 'HEAD' || method === 'DELETE') return false;
  if (ODD_PATH.test(path) || path === '/api/external-agent/jianying-export') return true;
  return !NEEDS_NO_ROOM.some((route) => under(path, route));
}

// Two handlers read the path left after their mount as a URL, resolving dot segments and more. This reads it the way they do.
function routed(path, mount, alsoStrips = '') {
  let rest = path.slice(mount.length) || '/';
  if (alsoStrips && rest.startsWith(alsoStrips)) rest = rest.slice(alsoStrips.length) || '/';
  try { return new URL(rest, 'http://localhost').pathname; } catch { return null; } // the handler fails on it too
}

/** 'request' for a render that ends with its request, 'job' for one that goes on after it, null for anything else. */
export function isRender(method, path) {
  if (method !== 'POST') return null;
  if (under(path, '/render-clip') || under(path, '/api/resource-preview/render')) return 'request';
  // A CapCut draft export renders the motion graphics; the AI agent's listening renders the timeline's sound.
  if (under(path, '/api/external-agent')) {
    return routed(path, '/api/external-agent') === '/jianying-export' ? 'request' : null;
  }
  if (under(path, '/api/agent-runs')) {
    return routed(path, '/api/agent-runs', '/api/agent-runs') === '/listen' ? 'request' : null;
  }
  if (!under(path, '/export') || under(path, '/export/stage')) return null;
  if (!under(path, '/export/job')) return 'request';
  return /^\/export\/job\/*$/.test(path) ? 'job' : null;
}

/**
 * `usedBytes(key)` sizes one user's folder. `pollJob(key, renderId, target)` resolves the job's status, or rejects. `hold(key)` keeps
 * an editor from going idle until the returned function is called, and `stopEditor(key)` kills it. `known(sub)` says whether the
 * user already has a folder, `freeBytes()` how much disk is left.
 */
export function createLimits({
  usedBytes, quota = USER_QUOTA_BYTES, pollJob, hold, stopEditor, known, freeBytes, now = Date.now, cacheMs = 10_000,
  pollMs = 10_000, maxMs = 2 * 60 * 60 * 1000, maxPollFailures = 6, maxStillsWaiting = 16,
}) {
  const sizes = new Map(); // user key -> {bytes, at}
  const arriving = new Map(); // user key -> bytes promised to uploads still running
  let slot = null; // the one export or render
  const stills = new Map(); // user key with a still in flight -> those waiting for their turn

  // The walk is synchronous and the user decides how long it takes, so its answer is kept for a while.
  function size(key) {
    let entry = sizes.get(key);
    if (!entry || now() - entry.at > cacheMs) {
      const bytes = usedBytes(key);
      entry = { bytes, at: now() };
      sizes.set(key, entry);
    }
    return entry;
  }

  const promise = (key, bytes) => {
    const total = (arriving.get(key) ?? 0) + bytes;
    if (total > 0) arriving.set(key, total);
    else arriving.delete(key);
  };

  /**
   * Null if this request may not add anything. Otherwise a grant: `take(n)` for each piece of a body without a length, false once
   * it is too much, and `done(kept)` once, when the exchange is over.
   */
  function allowUpload(key, req) {
    const header = req.headers['content-length'];
    const declared = header === undefined ? null : Number(header);
    const used = size(key).bytes;
    const left = quota - used - (arriving.get(key) ?? 0);
    if (left <= 0 || (declared ?? 0) > left) return null;
    let mine = declared ?? 0;
    promise(key, mine);
    let open = true;
    return {
      take(bytes) {
        if (declared !== null) return true; // Node passes on no more than was declared
        if (used + (arriving.get(key) ?? 0) + bytes > quota) return false;
        mine += bytes;
        promise(key, bytes);
        return true;
      },
      done(kept) {
        if (!open) return;
        open = false;
        promise(key, -mine);
        // Counted until the folder is walked again.
        if (kept && sizes.has(key)) sizes.get(key).bytes += mine;
      },
    };
  }

  function free(claim) {
    if (slot !== claim) return;
    slot = null;
    clearTimeout(claim.deadline);
    clearInterval(claim.timer);
    claim.release?.();
  }

  /** Stops the editor too, so that a render nobody can see cannot run beside the next one. */
  function abandon(claim, why) {
    if (slot !== claim) return;
    console.error(`[limits] export of ${claim.key} ${why}; stopping its editor`);
    free(claim);
    stopEditor(claim.key);
  }

  /** Asks after the slot's job, and frees the slot if it has ended. Rejects if the editor gives no answer. */
  async function check(claim) {
    const status = await pollJob(claim.key, claim.renderId, claim.target);
    if (status !== 'queued' && status !== 'running') free(claim);
  }

  /** The export slot for this user, or null if it is taken. */
  async function exportStarted(key) {
    // The last job may have ended since the last poll.
    if (slot?.renderId !== undefined) await check(slot).catch(() => {});
    if (slot) return null;
    const claim = { key };
    slot = claim;
    claim.deadline = setTimeout(() => abandon(claim, 'took too long'), maxMs).unref();
    return {
      /** The render goes on as this job, after its request has ended. */
      job(renderId, target) {
        if (slot !== claim) return;
        claim.renderId = renderId;
        claim.target = target;
        claim.release = hold(key);
        let failures = 0;
        let asking = false;
        claim.timer = setInterval(async () => {
          if (asking) return;
          asking = true;
          try {
            await check(claim);
            failures = 0;
          } catch {
            failures += 1;
            if (failures >= maxPollFailures) abandon(claim, 'could not be asked after');
          }
          asking = false;
        }, pollMs).unref();
      },
      /** True once job() has taken the slot over from the request. */
      isJob: () => claim.renderId !== undefined,
      finish: () => free(claim),
    };
  }

  /**
   * One still at a time for each user: a preview is light beside an export, so it takes no slot, but must not be piled up. Resolves,
   * when it is this request's turn, the function that ends the turn; null if too many are waiting already.
   */
  function stillTurn(key) {
    const turn = () => {
      let over = false;
      return () => {
        if (over) return;
        over = true;
        const next = stills.get(key).shift();
        if (next) next(turn());
        else stills.delete(key);
      };
    };
    const waiting = stills.get(key);
    if (!waiting) { stills.set(key, []); return Promise.resolve(turn()); }
    if (waiting.length >= maxStillsWaiting) return Promise.resolve(null);
    return new Promise((resolve) => waiting.push(resolve));
  }

  return {
    stillTurn,
    admits: (sub) => known(sub) || freeBytes() >= NEW_USER_FREE_BYTES,
    diskLow: () => freeBytes() < LOW_DISK_BYTES,
    allowUpload,
    exportStarted,
    close() { if (slot) free(slot); },
  };
}
