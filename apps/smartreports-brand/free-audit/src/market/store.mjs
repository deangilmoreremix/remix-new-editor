// Runs market scans in the background, one or two at a time, and keeps finished ones on disk for 60 days. People only ever see their own scans.
// A scan can take most of a minute (the public map servers allow one request a second), and the Netlify proxy in front of the pod cuts requests at
// about 26 seconds, so a scan is a job the page polls, like a site audit.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ScanError, normalizeScan, runMarketScan } from './scan.mjs';

const ID = /^[a-f0-9]{32}$/;
const DAY = 86_400_000;
const ownerOf = (sub) => createHash('sha256').update(String(sub)).digest('hex').slice(0, 16);

/** An error the web layer can show as is: a status, a short code and a message written for the person. */
export class StoreError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function createMarketStore({
  dir, run = runMarketScan, scanOptions = {}, maxRunning = 2, maxQueued = 10, perUserPerHour = 10, perUserActive = 1, jobTimeoutMs = 150_000,
  retentionMs = 60 * DAY, keep = 200, now = Date.now,
} = {}) {
  const jobs = new Map();
  const queue = [];
  const recent = new Map();
  let running = 0;
  if (dir) { try { mkdirSync(dir, { recursive: true }); } catch { /* memory only */ } }
  const file = (id) => join(dir, `${id}.json`);
  const summary = (j) => ({
    id: j.id, place: j.input.place, industry: j.input.industry.plural, radiusKm: j.input.radiusKm, status: j.status, createdAt: j.createdAt, finishedAt: j.finishedAt || null,
    score: j.report && j.report.opportunity ? j.report.opportunity.score : null, label: j.report && j.report.opportunity ? j.report.opportunity.label : null,
  });

  const normPlace = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  /** Every job of this person that is still held, from disk and memory. */
  function ownedJobs(sub) {
    const owner = ownerOf(sub); const seen = new Map();
    if (dir) { try { for (const n of readdirSync(dir)) if (/^[a-f0-9]{32}\.json$/.test(n)) { const j = load(n.slice(0, 32)); if (j && j.owner === owner) seen.set(j.id, j); } } catch { /* memory only */ } }
    for (const j of jobs.values()) if (j.owner === owner) seen.set(j.id, j);
    return [...seen.values()];
  }

  function persist(j) {
    if (!dir) return;
    try { writeFileSync(file(j.id), JSON.stringify(j), { mode: 0o600 }); prune(); } catch { /* the job still lives in memory */ }
  }
  function prune() {
    if (!dir) return;
    try {
      const files = readdirSync(dir).filter((n) => /^[a-f0-9]{32}\.json$/.test(n)).map((n) => ({ n, t: statSync(join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t);
      files.forEach((f, i) => { if (i >= keep || now() - f.t > retentionMs) { unlinkSync(join(dir, f.n)); jobs.delete(f.n.slice(0, 32)); } });
    } catch { /* best effort */ }
  }
  function load(id) {
    if (jobs.has(id)) return jobs.get(id);
    if (!dir || !ID.test(id) || !existsSync(file(id))) return null;
    try { const j = JSON.parse(readFileSync(file(id), 'utf8')); jobs.set(id, j); return j; } catch { return null; }
  }

  async function execute(j) {
    j.status = 'running'; j.progress = 0.02;
    let timer;
    try {
      j.report = await Promise.race([
        run(j.input, { ...scanOptions, now, onProgress: (stage, fraction) => { j.stage = stage; j.progress = Math.max(j.progress, fraction); } }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new StoreError(504, 'TIMEOUT', 'The scan took too long. Try a smaller radius.')), jobTimeoutMs); timer.unref(); }),
      ]);
      j.status = 'done'; j.stage = 'Done'; j.progress = 1;
    } catch (e) {
      j.status = 'error';
      j.error = e instanceof StoreError || e instanceof ScanError ? e.message : 'The scan could not be completed. Try again in a minute.';
    } finally {
      clearTimeout(timer);
      j.finishedAt = new Date(now()).toISOString();
      persist(j);
    }
  }
  function pump() {
    while (running < maxRunning && queue.length) {
      const j = queue.shift();
      running++;
      execute(j).finally(() => { running--; pump(); });
    }
  }

  return {
    submit(sub, input) {
      let spec;
      try { spec = normalizeScan(input); } catch (e) { throw new StoreError(400, 'BAD_INPUT', e.message); }
      const owner = ownerOf(sub); const t = now();
      const times = (recent.get(owner) || []).filter((x) => t - x < 3_600_000);
      if (times.length >= perUserPerHour) throw new StoreError(429, 'RATE_LIMIT', `You can run ${perUserPerHour} market scans an hour. Try again a little later.`);
      const active = [...jobs.values()].filter((j) => j.owner === owner && (j.status === 'queued' || j.status === 'running')).length;
      if (active >= perUserActive) throw new StoreError(429, 'TOO_MANY_ACTIVE', 'Your last scan is still running. Wait for it to finish.');
      if (queue.length >= maxQueued) throw new StoreError(503, 'BUSY', 'The scan service is busy right now. Try again in a minute.');
      times.push(t); recent.set(owner, times);
      const j = { id: randomBytes(16).toString('hex'), owner, input: spec, status: 'queued', stage: 'Waiting to start', progress: 0, createdAt: new Date(t).toISOString() };
      jobs.set(j.id, j); queue.push(j); pump();
      return { id: j.id };
    },
    get(sub, id) { const j = ID.test(id) ? load(id) : null; return j && j.owner === ownerOf(sub) ? j : null; },
    list(sub) {
      return ownedJobs(sub).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 25).map(summary);
    },
    /** The person's newest finished scan of the same town and industry as an audit, or null. Matching is by the town they typed and the industry they chose, never a guess. */
    matchFor(sub, hint) {
      const tag = hint && hint.industry; const want = normPlace(hint && hint.place);
      if (!tag || !want) return null;
      const hit = ownedJobs(sub).filter((j) => j.status === 'done' && j.report && j.input && j.input.industry && j.input.industry.tag === tag && normPlace(j.input.place) === want)
        .sort((a, b) => (String(b.finishedAt || b.createdAt) < String(a.finishedAt || a.createdAt) ? -1 : 1))[0];
      return hit ? { id: hit.id, place: hit.input.place, industry: hit.input.industry.plural, radiusKm: hit.input.radiusKm, finishedAt: hit.finishedAt || null, report: hit.report } : null;
    },
    remove(sub, id) {
      const j = this.get(sub, id);
      if (!j || j.status === 'running' || j.status === 'queued') return false;
      jobs.delete(id);
      try { if (dir) unlinkSync(file(id)); } catch { /* already gone */ }
      return true;
    },
    publicView(j) { return j.status === 'done' ? { ...summary(j), stage: 'Done', progress: 1, report: j.report } : { ...summary(j), stage: j.stage, progress: j.progress, error: j.error || null }; },
  };
}
