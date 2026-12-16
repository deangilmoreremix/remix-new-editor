// The free audit's web side, mounted by the gateway under /_gate/free-audit (behind the same sign-in as the rest of Phantom Reach):
//   GET    /_gate/free-audit                 the page
//   POST   /_gate/free-audit/api/jobs        { url }  start an audit        -> 202 { id }
//   GET    /_gate/free-audit/api/jobs        your recent audits
//   GET    /_gate/free-audit/api/jobs/<id>   progress, then the report
//   DELETE /_gate/free-audit/api/jobs/<id>   remove one of your audits
// An audit takes up to a minute and the Netlify proxy in front of the pod cuts requests at about 26 seconds, so audits run as background jobs and
// the page polls. People only ever see their own audits.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runAudit, normalizeUrl } from './audit.mjs';

export const BASE = '/_gate/free-audit';
const ID = /^[a-f0-9]{32}$/;
const DAY = 86_400_000;
const ASSET_DIR = new URL('./ui/', import.meta.url);
const ASSETS = {
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/nav.js': ['nav.js', 'text/javascript; charset=utf-8'],
};

const ownerOf = (sub) => createHash('sha256').update(String(sub)).digest('hex').slice(0, 16);

class Refusal extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** Runs audits in the background, a couple at a time, and keeps finished ones on disk. */
export function createJobStore({
  dir, run = runAudit, auditOptions = {}, maxRunning = 2, maxQueued = 20, perUserPerHour = 12, perUserActive = 2, jobTimeoutMs = 150_000,
  retentionMs = 60 * DAY, keep = 300, now = Date.now,
} = {}) {
  const jobs = new Map();
  const queue = [];
  const recent = new Map(); // owner -> start times
  let running = 0;
  if (dir) { try { mkdirSync(dir, { recursive: true }); } catch { /* memory only */ } }

  const file = (id) => join(dir, `${id}.json`);
  const summary = (j) => ({ id: j.id, url: j.url, status: j.status, createdAt: j.createdAt, finishedAt: j.finishedAt || null, overall: j.report ? j.report.overall : null, grade: j.report ? j.report.grade : null, host: j.report ? j.report.host : null });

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
    j.status = 'running';
    j.progress = 0.02;
    let timer;
    try {
      const report = await Promise.race([
        run(j.url, { ...auditOptions, onProgress: (stage, fraction) => { j.stage = stage; j.progress = Math.max(j.progress, fraction); } }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Refusal(504, 'TIMEOUT', 'The audit took too long. The site may be very slow or very large.')), jobTimeoutMs); timer.unref(); }),
      ]);
      j.report = report;
      j.status = 'done';
      j.progress = 1;
    } catch (e) {
      j.status = 'error';
      j.error = e && (e.code === 'BAD_URL' || e.code === 'BLOCKED_ADDRESS' || e.code === 'BLOCKED_PORT' || e.code === 'DNS_FAILED' || e.code === 'HOME_ERROR' || e.code === 'NOT_HTML' || e.code === 'TIMEOUT' || e.code === 'TOO_MANY_REDIRECTS')
        ? e.message : 'The audit could not be completed. Check the address and try again.';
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
      const owner = ownerOf(sub);
      let url;
      try { url = normalizeUrl(input); } catch (e) { throw new Refusal(400, 'BAD_URL', e.message); }
      const t = now();
      const times = (recent.get(owner) || []).filter((x) => t - x < 3_600_000);
      if (times.length >= perUserPerHour) throw new Refusal(429, 'RATE_LIMIT', `You can run ${perUserPerHour} audits an hour. Try again a little later.`);
      const active = [...jobs.values()].filter((j) => j.owner === owner && (j.status === 'queued' || j.status === 'running')).length;
      if (active >= perUserActive) throw new Refusal(429, 'TOO_MANY_ACTIVE', 'Two of your audits are still running. Wait for one to finish.');
      if (queue.length >= maxQueued) throw new Refusal(503, 'BUSY', 'The audit service is busy right now. Try again in a minute.');
      times.push(t);
      recent.set(owner, times);
      const j = { id: randomBytes(16).toString('hex'), owner, url, status: 'queued', stage: 'Waiting to start', progress: 0, createdAt: new Date(t).toISOString() };
      jobs.set(j.id, j);
      queue.push(j);
      pump();
      return { id: j.id };
    },
    get(sub, id) { const j = ID.test(id) ? load(id) : null; return j && j.owner === ownerOf(sub) ? j : null; },
    list(sub) {
      const owner = ownerOf(sub);
      const seen = new Map();
      if (dir) { try { for (const n of readdirSync(dir)) if (/^[a-f0-9]{32}\.json$/.test(n)) { const j = load(n.slice(0, 32)); if (j && j.owner === owner) seen.set(j.id, j); } } catch { /* memory only */ } }
      for (const j of jobs.values()) if (j.owner === owner) seen.set(j.id, j);
      return [...seen.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 25).map(summary);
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

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let over = false;
    // Past the limit the rest is read and thrown away (not kept), so the answer can still be sent; the 413 carries Connection: close.
    req.on('data', (c) => { size += c.length; if (size > limit) { if (!over) { over = true; chunks.length = 0; reject(new Refusal(413, 'TOO_LARGE', 'That request is too large.')); } } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Builds the handler the gateway calls for everything under /_gate/free-audit. Returns { handle(req, res, session) -> boolean, store }. */
export function createFreeAuditRoutes({ dir, frameAncestors = "'self'", store, ...storeOptions } = {}) {
  const jobs = store || createJobStore({ dir, ...storeOptions });
  const files = {};
  for (const [path, [name, type]] of Object.entries(ASSETS)) files[path] = { body: readFileSync(new URL(name, ASSET_DIR)), type };
  const page = readFileSync(new URL('index.html', ASSET_DIR));
  const common = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  const pageCsp = `default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors ${frameAncestors}`;

  const json = (res, status, body) => { const s = JSON.stringify(body); res.writeHead(status, { ...common, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(s), ...(status === 413 ? { Connection: 'close' } : {}) }); res.end(s); };

  async function api(req, res, rest, session) {
    // A form on another site could make the browser send our cookie; it cannot set this header or send JSON.
    const write = req.method === 'POST' || req.method === 'DELETE';
    if (write && (req.headers['x-requested-with'] !== 'phantomreach' || (req.method === 'POST' && !/^application\/json/i.test(String(req.headers['content-type'] || ''))))) {
      return json(res, 403, { error: 'FORBIDDEN', message: 'Start audits from the Phantom Reach page.' });
    }
    try {
      if (rest === '/api/jobs' && req.method === 'POST') {
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal(400, 'BAD_REQUEST', 'Send { "url": "example.com" }.'); }
        if (!body || typeof body.url !== 'string') throw new Refusal(400, 'BAD_REQUEST', 'Send { "url": "example.com" }.');
        return json(res, 202, jobs.submit(session.sub, body.url));
      }
      if (rest === '/api/jobs' && req.method === 'GET') return json(res, 200, { jobs: jobs.list(session.sub) });
      const m = /^\/api\/jobs\/([a-f0-9]{32})$/.exec(rest);
      if (m && req.method === 'GET') { const j = jobs.get(session.sub, m[1]); return j ? json(res, 200, jobs.publicView(j)) : json(res, 404, { error: 'NOT_FOUND', message: 'No such audit.' }); }
      if (m && req.method === 'DELETE') return jobs.remove(session.sub, m[1]) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      return json(res, 404, { error: 'NOT_FOUND', message: 'Not found.' });
    } catch (e) {
      if (e instanceof Refusal) return json(res, e.status, { error: e.code, message: e.message });
      return json(res, 500, { error: 'INTERNAL', message: 'Something went wrong. Try again.' });
    }
  }

  function handle(req, res, session) {
    const { pathname } = new URL(req.url, 'http://gateway');
    if (pathname !== BASE && !pathname.startsWith(`${BASE}/`)) return false;
    const rest = pathname.slice(BASE.length) || '/';
    if (rest === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { ...common, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': pageCsp, 'Content-Length': page.length });
      res.end(req.method === 'HEAD' ? undefined : page);
    } else if (files[rest] && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { ...common, 'Content-Type': files[rest].type, 'Cache-Control': 'private, max-age=300', 'Content-Length': files[rest].body.length });
      res.end(req.method === 'HEAD' ? undefined : files[rest].body);
    } else if (rest.startsWith('/api/')) api(req, res, rest, session);
    else json(res, 404, { error: 'NOT_FOUND', message: 'Not found.' });
    return true;
  }

  return { handle, store: jobs };
}
