// The free audit's web side, mounted by the gateway under /_gate/free-audit (behind the same sign-in as the rest of SmartReports):
//   GET    /_gate/free-audit                 the page
//   POST   /_gate/free-audit/api/jobs        { url, name?, industry?, place?, radiusKm?, fresh? }  start an audit  -> 202 { id } (or { id, cached: true, cachedAt } when this person already has a finished audit of it from the last day)
//   GET    /_gate/free-audit/api/jobs        your recent audits
//   GET    /_gate/free-audit/api/jobs/<id>   progress, then the report
//   GET    /_gate/free-audit/api/jobs/<id>/assets/<name>   a screenshot from one of your audits (desktop-fold.jpg and so on)
//   GET    /_gate/free-audit/api/jobs/<id>/export.<docx|pptx|xlsx>   a Word, PowerPoint or Excel file of one of your audits
//   POST   /_gate/free-audit/api/jobs/<id>/cancel        stop an audit that is waiting or running
//   GET    /_gate/free-audit/api/jobs/<id>/profile       the normalised business profile (each field: value, source, collection time, availability)
//   GET    /_gate/free-audit/api/agency/logo        your agency logo as saved (404 if none; ?info=1 answers { has } instead); PUT (raw PNG, JPEG or WebP, 300 KB at most) checks and re-encodes it; DELETE removes it
//   GET    /_gate/free-audit/api/jobs/<id>/reports       the six reports of one of your audits (titles and formats)
//   GET    /_gate/free-audit/api/jobs/<id>/reports/<audit|competitors|website|opportunities|plan|proposal|all>.<html|docx|pptx|xlsx|pdf>[?agency=&contact=&tagline=&accent=&view=1]
//   GET    /_gate/free-audit/api/jobs/<id>/brand-kit.<html|json>   the brand kit of one of your audits (logo, colours, fonts, words, pictures as the site shows them)
//   GET    /_gate/free-audit/api/jobs/<id>/handoff       the small text-only record another SmartVideo studio may start from (built on the pod, owner only)
//   GET|POST /_gate/free-audit/api/jobs/<id>/recommendations/edit   the recommendations as the rules built them, with your edits; POST saves your edits and the names you sell services under
//   GET    /_gate/free-audit/api/jobs/<id>/package       the marketing package of one of your audits as JSON (plans, SWOT, posts, emails, scripts, proposal)
//   GET    /_gate/free-audit/api/jobs/<id>/package.zip   the same as files: Word proposal, CSV calendars, emails, picture cards, brand kit, QR code, audit page
//   GET    /_gate/free-audit/video?id=<id>   the video report maker (renders in the person's own browser with Remotion's web renderer)
//   GET    /_gate/free-audit/api/jobs/<id>/video-script   the scenes and words of that video
//   POST   /_gate/free-audit/api/jobs/<id>/voiceover      an MP3 voiceover for it, made with the person's own OpenAI key (optional)
//   DELETE /_gate/free-audit/api/jobs/<id>   remove one of your audits
//   GET    /_gate/free-audit/market          the market scan page; its API is under /api/market (POST { place, industry, radiusKm, business }, GET list,
//          GET /api/market/<id>, GET /api/market/<id>/prospects.csv, DELETE /api/market/<id>, GET /api/market/industries)
// An audit takes up to a minute and the Netlify proxy in front of the pod cuts requests at about 26 seconds, so audits run as background jobs and
// the page polls. People only ever see their own audits.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAudit, normalizeUrl, cleanHint } from './audit.mjs';
import { profileCoverage } from './profile/build.mjs';
import { cleanAgency } from './reports/model.mjs';
import { buildHandoff, hostOriginsFrom } from './handoff.mjs';
import { LOGO_MAX_BYTES, LogoRefusal, cleanLogo, processLogo } from './logo.mjs';
import { resolveModels } from './ai-models.mjs';
import { aiInputOf, cleanBrowserAi } from './browser-ai.mjs';
import { suggestedServices } from './proposal/catalog.mjs';
import { cleanProposal, defaultProposal, packageTotals, resolveProposal } from './proposal/proposal.mjs';
import { CURRENCIES, ROI_FIELDS, calcRoi, roiRows } from './proposal/roi.mjs';
import { salesContent, salesText } from './proposal/sales.mjs';
import { BROWSER_AUDIT_LIMIT_MS } from './browser/client.mjs';
import { compareShots } from './compare.mjs';
import { docxBuffer } from './export/docx.mjs';
import { pptxBuffer } from './export/pptx.mjs';
import { xlsxBuffer } from './export/xlsx.mjs';
import { FOLD_IMAGES } from './export/model.mjs';
import { VOICES } from './narrate.mjs';
import { videoScript } from './video-script.mjs';
import { brandKitHtml, buildBrandKit } from './brandkit.mjs';
import { buildPackage, COUNTS } from './package/content.mjs';
import { packageZip } from './package/render.mjs';
import { buildRecommendations } from './recommend.mjs';
import { cleanEdits, cleanServicePrefs } from './recommend-edit.mjs';
import { buildReports, FORMATS as REPORT_FORMATS, HTML_CSP, PdfUnavailable, renderReports, REPORT_IDS, REPORTS } from './reports/index.mjs';
import { INDUSTRIES } from './public/sources.mjs';
import { prospectsCsv } from './market/scan.mjs';
import { StoreError, createMarketStore } from './market/store.mjs';

export const BASE = '/_gate/free-audit';
const ID = /^[a-f0-9]{32}$/;
const ASSET_NAME = /^((desktop|mobile)-(fold|full)|diff-desktop-fold|annotated-(desktop|mobile)-fold)\.jpg$/;
const EXPORTS = {
  docx: { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', build: docxBuffer },
  pptx: { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', build: pptxBuffer },
  xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', build: (r) => xlsxBuffer(r) },
};
const MAX_EXPORTS = 2; // building a file takes a moment of CPU, so only a couple at once
const ASSET_MAX = 2_500_000;
const DAY = 86_400_000;
const ASSET_DIR = new URL('./ui/', import.meta.url);
// The pod's own pages are thin starts (standalone.js) for the one studio in apps/smartreports-brand/studio, which the pod serves under /studio/ (in the image:
// /app/studio, beside /app/free-audit). nav.js is the retired sidebar script for the upstream dashboard; it stays only until the gateway stops injecting it.
const STUDIO_DIR = new URL('../../studio/', import.meta.url);
const ASSETS = {
  '/nav.js': ['nav.js', 'text/javascript; charset=utf-8'],
  '/handoff.js': ['handoff.js', 'text/javascript; charset=utf-8'],
  '/standalone.js': ['standalone.js', 'text/javascript; charset=utf-8'],
  '/standalone.css': ['standalone.css', 'text/css; charset=utf-8'],
};
const STUDIO_TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const ownerOf = (sub) => createHash('sha256').update(String(sub)).digest('hex').slice(0, 16);

class Refusal extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** Runs audits in the background, a couple at a time, and keeps finished ones on disk. */
export function createJobStore({
  dir, run = runAudit, auditOptions = {}, maxRunning = 2, maxQueued = 20, perUserPerHour = 12, perUserActive = 2, jobTimeoutMs = auditOptions.browser ? BROWSER_AUDIT_LIMIT_MS : 150_000,
  retentionMs = 60 * DAY, keep = 300, now = Date.now, narrate = null, cacheMs = 0, market = null,
} = {}) {
  const jobs = new Map();
  const queue = [];
  const recent = new Map(); // owner -> start times
  let running = 0;
  let exporting = 0;
  const ctl = new Map(); // job id -> AbortController, memory only, so cancelling can stop a running audit
  const wake = new Map(); // job id -> function that ends the wait when cancelled
  if (dir) { try { mkdirSync(dir, { recursive: true }); } catch { /* memory only */ } }

  const who = new Map(); // job id -> the signed-in person's id, memory only, so their own key can be used for the narrative
  const memAssets = new Map(); // id -> Map(name -> { buf, type }), used when there is no disk
  const memLogos = new Map(); // owner -> { buf, type, width, height }, used when there is no disk
  const memPrefs = new Map(); // owner -> { <service>: { name?, pitch? } }, used when there is no disk
  const prefsFile = (owner) => join(dir, `prefs-${owner}.json`);
  const logoFile = (owner, w, h, ext) => join(dir, `agency-${owner}-${w}x${h}.${ext}`);
  const logoFiles = (owner) => (dir ? readdirSync(dir).filter((n) => n.startsWith(`agency-${owner}-`) && /\.(png|jpg)$/.test(n)) : []);
  const file = (id) => join(dir, `${id}.json`);
  const assetDir = (id) => join(dir, `${id}.assets`);
  const dropAssets = (id) => { memAssets.delete(id); if (dir) { try { rmSync(assetDir(id), { recursive: true, force: true }); } catch { /* already gone */ } } };
  const summary = (j) => ({ id: j.id, url: j.url, status: j.status, createdAt: j.createdAt, finishedAt: j.finishedAt || null, overall: j.report ? j.report.overall : null, grade: j.report ? j.report.grade : null, host: j.report ? j.report.host : null });

  function persist(j) {
    if (!dir) return;
    try { writeFileSync(file(j.id), JSON.stringify(j), { mode: 0o600 }); prune(); } catch { /* the job still lives in memory */ }
  }

  function prune() {
    if (!dir) return;
    try {
      const files = readdirSync(dir).filter((n) => /^[a-f0-9]{32}\.json$/.test(n)).map((n) => ({ n, t: statSync(join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t);
      files.forEach((f, i) => { if (i >= keep || now() - f.t > retentionMs) { unlinkSync(join(dir, f.n)); jobs.delete(f.n.slice(0, 32)); dropAssets(f.n.slice(0, 32)); } });
    } catch { /* best effort */ }
  }

  function load(id) {
    if (jobs.has(id)) return jobs.get(id);
    if (!dir || !ID.test(id) || !existsSync(file(id))) return null;
    try { const j = JSON.parse(readFileSync(file(id), 'utf8')); jobs.set(id, j); return j; } catch { return null; }
  }

  function readAsset(id, name) {
    const m = memAssets.get(id) && memAssets.get(id).get(name);
    if (m) return m;
    if (!dir) return null;
    try { return { buf: readFileSync(join(assetDir(id), name)), type: 'image/jpeg' }; } catch { return null; }
  }

  function saveAsset(id, name, buf, type) {
    const owner = jobs.get(id);
    if (owner && owner.status === 'cancelled') return false; // a cancelled audit leaves no files behind (the browser may still be answering)
    if (!ASSET_NAME.test(name) || !Buffer.isBuffer(buf) || buf.length > ASSET_MAX) return false;
    if (dir) {
      try { mkdirSync(assetDir(id), { recursive: true, mode: 0o700 }); writeFileSync(join(assetDir(id), name), buf, { mode: 0o600 }); return true; } catch { /* fall back to memory */ }
    }
    if (!memAssets.has(id)) memAssets.set(id, new Map());
    memAssets.get(id).set(name, { buf, type });
    return true;
  }

  /** If this site was audited before by the same person, say how much its first screen changed and keep a picture of the differences. */
  async function compareWithPrevious(j) {
    const r = j.report;
    if (!r || !r.host || !(r.screenshots || []).some((x) => x.name === 'desktop-fold.jpg')) return;
    const prev = [...jobs.values(), ...(dir ? readdirSync(dir).filter((n) => /^[a-f0-9]{32}\.json$/.test(n)).map((n) => load(n.slice(0, 32))) : [])]
      .filter((p) => p && p.id !== j.id && p.owner === j.owner && p.status === 'done' && p.report && p.report.host === r.host && p.createdAt < j.createdAt && (p.report.screenshots || []).some((x) => x.name === 'desktop-fold.jpg'))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    if (!prev) return;
    const before = readAsset(prev.id, 'desktop-fold.jpg');
    const after = readAsset(j.id, 'desktop-fold.jpg');
    if (!before || !after) return;
    const c = await compareShots(before.buf, after.buf);
    const saved = saveAsset(j.id, 'diff-desktop-fold.jpg', c.diff, 'image/jpeg');
    r.changes = { since: prev.createdAt, previousId: prev.id, percent: c.percent, diff: saved ? 'diff-desktop-fold.jpg' : null };
  }

  /** The optional written summary from a language model. Never fails or delays the audit for long; the built-in summary is already in the report. */
  async function addNarrative(j, signal) {
    const sub = who.get(j.id);
    who.delete(j.id);
    if (!narrate || !sub || !j.report || !j.report.summary) return;
    j.stage = 'Writing the summary';
    try {
      const n = await Promise.race([narrate(j.report, sub, signal), new Promise((r) => { const t = setTimeout(() => r(null), 45_000); t.unref(); })]);
      if (n && n.text) {
        j.report.summary.narrative = { text: String(n.text).slice(0, 2000), source: String(n.source || '').slice(0, 80) };
        // The model's one-line reasons for particular recommendations (ids already checked against the list we gave it).
        if (n.why && j.report.recommendations) j.report.recommendations.ai = { source: String(n.source || '').slice(0, 80), why: n.why };
      }
      else if (n && n.note) j.report.summary.narrativeNote = String(n.note).slice(0, 200);
    } catch { /* the built-in summary stands */ }
  }

  async function execute(j) {
    if (j.status === 'cancelled') return;
    j.status = 'running';
    j.progress = 0.02;
    let timer;
    const ac = new AbortController(); ctl.set(j.id, ac);
    try {
      const report = await Promise.race([
        new Promise((_, reject) => { wake.set(j.id, () => reject(new Refusal(499, 'CANCELLED', 'The audit was cancelled.'))); }),
        run(j.url, { ...auditOptions, hint: j.hint, signal: ac.signal, onProgress: (stage, fraction) => { j.stage = stage; j.progress = Math.max(j.progress, fraction); }, saveAsset: (name, buf, type) => saveAsset(j.id, name, buf, type) }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Refusal(504, 'TIMEOUT', 'The audit took too long. The site may be very slow or very large.')), jobTimeoutMs); timer.unref(); }),
      ]);
      if (j.status === 'cancelled') return;
      j.report = report;
      await compareWithPrevious(j).catch(() => {});
      if (j.status === 'cancelled') { j.report = null; return; }
      await addNarrative(j, ac.signal);
      // Cancel is accepted while the summary is being written; it must stay cancelled, not be overwritten with done.
      if (j.status === 'cancelled') { j.report = null; return; }
      j.status = 'done';
      j.progress = 1;
    } catch (e) {
      if (j.status === 'cancelled') return;
      j.status = 'error';
      j.error = e && (e.code === 'BAD_URL' || e.code === 'BLOCKED_ADDRESS' || e.code === 'BLOCKED_PORT' || e.code === 'DNS_FAILED' || e.code === 'HOME_ERROR' || e.code === 'NOT_HTML' || e.code === 'TIMEOUT' || e.code === 'TOO_MANY_REDIRECTS')
        ? e.message : 'The audit could not be completed. Check the address and try again.';
    } finally {
      clearTimeout(timer); ctl.delete(j.id); wake.delete(j.id);
      j.finishedAt = new Date(now()).toISOString();
      persist(j);
    }
  }

  /** Every audit this person owns (newest first), from the data folder and memory. */
  function ownedJobs(owner) {
    const seen = new Map();
    if (dir) { try { for (const n of readdirSync(dir)) if (/^[a-f0-9]{32}\.json$/.test(n)) { const j = load(n.slice(0, 32)); if (j && j.owner === owner) seen.set(j.id, j); } } catch { /* memory only */ } }
    for (const j of jobs.values()) if (j.owner === owner) seen.set(j.id, j);
    return [...seen.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  function pump() {
    while (running < maxRunning && queue.length) {
      const j = queue.shift();
      running++;
      execute(j).finally(() => { running--; pump(); });
    }
  }

  return {
    // opts.hint: the business name, industry, place and radius typed beside the address. opts.fresh: skip the stored answer and audit again.
    submit(sub, input, opts = {}) {
      const owner = ownerOf(sub);
      let url;
      try { url = normalizeUrl(input); } catch (e) { throw new Refusal(400, 'BAD_URL', e.message); }
      const hint = cleanHint(opts.hint);
      const t = now();
      // The same person asking for the same address and details again within the cache window gets the finished audit, not a second crawl.
      if (cacheMs > 0 && !opts.fresh) {
        // All of this person's audits, not just the 25 shown in the history, so an audit from earlier today is still found after many newer ones.
        for (const s of ownedJobs(owner)) {
          if (s.url !== url || s.status !== 'done' || !s.finishedAt || t - Date.parse(s.finishedAt) >= cacheMs) continue;
          if (JSON.stringify(s.hint || cleanHint({})) === JSON.stringify(hint)) return { id: s.id, cached: true, cachedAt: s.finishedAt };
        }
      }
      const times = (recent.get(owner) || []).filter((x) => t - x < 3_600_000);
      if (times.length >= perUserPerHour) throw new Refusal(429, 'RATE_LIMIT', `You can run ${perUserPerHour} audits an hour. Try again a little later.`);
      const active = [...jobs.values()].filter((j) => j.owner === owner && (j.status === 'queued' || j.status === 'running')).length;
      if (active >= perUserActive) throw new Refusal(429, 'TOO_MANY_ACTIVE', 'Two of your audits are still running. Wait for one to finish.');
      if (queue.length >= maxQueued) throw new Refusal(503, 'BUSY', 'The audit service is busy right now. Try again in a minute.');
      times.push(t);
      recent.set(owner, times);
      const j = { id: randomBytes(16).toString('hex'), owner, url, hint, status: 'queued', stage: 'Waiting to start', progress: 0, createdAt: new Date(t).toISOString() };
      jobs.set(j.id, j);
      if (narrate) who.set(j.id, sub);
      queue.push(j);
      pump();
      return { id: j.id };
    },
    get(sub, id) { const j = ID.test(id) ? load(id) : null; return j && j.owner === ownerOf(sub) ? j : null; },
    list(sub) { return ownedJobs(ownerOf(sub)).slice(0, 25).map(summary); },
    /** Stops one of this person's audits that is waiting or running. Returns false for one that is not theirs or already over. */
    cancel(sub, id) {
      const j = this.get(sub, id);
      if (!j || (j.status !== 'queued' && j.status !== 'running')) return false;
      const qi = queue.indexOf(j); if (qi >= 0) queue.splice(qi, 1);
      j.status = 'cancelled'; j.stage = 'Cancelled'; j.finishedAt = new Date(now()).toISOString();
      const ac = ctl.get(id); if (ac) ac.abort();
      const w = wake.get(id); if (w) w();
      who.delete(id);
      persist(j);
      return true;
    },
    remove(sub, id) {
      const j = this.get(sub, id);
      if (!j || j.status === 'running' || j.status === 'queued') return false;
      jobs.delete(id);
      try { if (dir) unlinkSync(file(id)); } catch { /* already gone */ }
      dropAssets(id);
      return true;
    },
    /** The names and pitches this person sells the audit's services under ({ <service as the audit named it>: { name?, pitch? } }). Only ever their own; {} when none. */
    servicePrefsGet(sub) {
      const owner = ownerOf(sub);
      if (memPrefs.has(owner) || !dir) return cleanServicePrefs(memPrefs.get(owner));
      try { return cleanServicePrefs(JSON.parse(readFileSync(prefsFile(owner), 'utf8')).services); } catch { return {}; }
    },
    servicePrefsSave(sub, input) {
      const owner = ownerOf(sub);
      const clean = cleanServicePrefs(input);
      if (dir) { try { writeFileSync(prefsFile(owner), JSON.stringify({ version: 1, services: clean }), { mode: 0o600 }); memPrefs.delete(owner); return clean; } catch { /* kept in memory below */ } }
      memPrefs.set(owner, clean);
      return clean;
    },
    /**
     * The finished audit as this person's own wording leaves it: the rule-built recommendations again, with their edits and service names laid over them, so the
     * reports, proposal, package and screens all agree. With no edits and no names it is the stored report itself. What was observed is never changed.
     */
    effective(sub, j) {
      const r = j && j.report;
      if (!r || !r.recommendations) return r;
      const edits = j.recEdits && Object.keys(j.recEdits).length ? j.recEdits : null;
      const services = this.servicePrefsGet(sub);
      const hasServices = Object.keys(services).length > 0;
      if (!edits && !hasServices) return r;
      let rec;
      try { rec = buildRecommendations(r, { edits: edits || {}, services }); } catch { return r; }
      const visible = new Set(rec.ids || []);
      const oldAi = r.recommendations.ai;
      rec.ai = oldAi && oldAi.why ? { ...oldAi, why: Object.fromEntries(Object.entries(oldAi.why).filter(([id]) => visible.has(id))) } : oldAi || null;
      rec.prefs = { edited: Object.keys(edits || {}).filter((id) => visible.has(id)), hidden: Object.keys(edits || {}).filter((id) => edits[id].hidden), services: Object.keys(services) };
      let summary = r.summary;
      if (hasServices && summary && Array.isArray(summary.opportunities)) summary = { ...summary, opportunities: summary.opportunities.map((o) => { const p = services[o.service]; return p ? { ...o, service: p.name || o.service, pitch: p.pitch || o.pitch } : o; }) };
      return { ...r, recommendations: rec, summary };
    },
    /** What the editor shows: every recommendation the rules built (hidden ones included, so they can come back), with this person's changes and the services' names. */
    recEditView(sub, id) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report || !j.report.recommendations) return null;
      const baseRec = buildRecommendations(j.report);
      const edits = j.recEdits || {}; const prefs = this.servicePrefsGet(sub);
      const items = Object.values(baseRec.sections).flatMap((s) => s.items).map((x) => { const e = edits[x.id] || {}; return { id: x.id, section: x.section, area: x.area, title: x.title, action: x.action, priority: x.priority, impact: x.impact, effort: x.effort, service: x.service, edit: { title: e.title || '', action: e.action || '', priority: e.priority || '', hidden: Boolean(e.hidden) }, evidence: x.evidence.length }; });
      const names = [...new Set(baseRec.services.map((s) => s.service).concat(Object.keys(prefs)))].slice(0, 40);
      const services = names.map((n) => { const s = baseRec.services.find((x) => x.service === n); return { original: n, pitch: (s && s.pitch) || '', name: (prefs[n] && prefs[n].name) || '', ownPitch: (prefs[n] && prefs[n].pitch) || '', inThisAudit: Boolean(s) }; });
      return { items, services };
    },
    /** Saves this audit's recommendation edits and this person's service names, then returns what the editor shows. Only the owner of a finished audit can. */
    recEditSave(sub, id, body) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report || !j.report.recommendations) return null;
      if (body.edits !== undefined) {
        const valid = new Set(Object.values(buildRecommendations(j.report).sections).flatMap((s) => s.items).map((x) => x.id));
        const edits = cleanEdits(body.edits);
        for (const k of Object.keys(edits)) if (!valid.has(k)) delete edits[k]; // an id the audit does not have is not stored
        j.recEdits = edits;
        persist(j);
      }
      if (body.services !== undefined) this.servicePrefsSave(sub, body.services);
      return this.recEditView(sub, id);
    },
    /** This person's agency logo (already checked and re-encoded when it was saved), as { buf, type, ext, width, height }, or null. Only ever their own. */
    logoGet(sub) {
      const owner = ownerOf(sub);
      // A logo kept in memory (the disk was unavailable when it was saved) is the newest one, so it wins over any older file.
      if (memLogos.has(owner) || !dir) return cleanLogo(memLogos.get(owner));
      try {
        const n = logoFiles(owner)[0];
        const m = n && /-(\d+)x(\d+)\.(png|jpg)$/.exec(n);
        return m ? cleanLogo({ buf: readFileSync(join(dir, n)), width: Number(m[1]), height: Number(m[2]) }) : null;
      } catch { return null; }
    },
    /** Checks and re-encodes an uploaded picture and keeps it as this person's logo, replacing any earlier one. Throws LogoRefusal with a readable message. */
    async logoSave(sub, raw) {
      const owner = ownerOf(sub);
      const logo = await processLogo(raw);
      if (dir) {
        try {
          for (const n of logoFiles(owner)) unlinkSync(join(dir, n));
          writeFileSync(logoFile(owner, logo.width, logo.height, logo.type === 'image/png' ? 'png' : 'jpg'), logo.buf, { mode: 0o600 });
          memLogos.delete(owner);
        } catch { memLogos.set(owner, logo); }
      } else memLogos.set(owner, logo);
      return { width: logo.width, height: logo.height, type: logo.type, bytes: logo.buf.length };
    },
    logoRemove(sub) {
      const owner = ownerOf(sub);
      let had = memLogos.delete(owner);
      if (dir) { try { for (const n of logoFiles(owner)) { unlinkSync(join(dir, n)); had = true; } } catch { /* already gone */ } }
      return had;
    },
    /** A screenshot of one of this person's finished audits, as { buf, type }, or null. */
    asset(sub, id, name) {
      const j = this.get(sub, id);
      return j && ASSET_NAME.test(name) ? readAsset(id, name) : null;
    },
    /** A Word, PowerPoint or Excel file of one of this person's finished audits, as { buf, type, name }, or null. */
    async exportFile(sub, id, kind) {
      const j = this.get(sub, id);
      const spec = EXPORTS[kind];
      if (!j || !spec || j.status !== 'done' || !j.report) return null;
      if (exporting >= MAX_EXPORTS) throw new Refusal(503, 'BUSY', 'Another file is being prepared. Try again in a few seconds.');
      exporting++;
      try {
        const images = {};
        for (const n of FOLD_IMAGES) { const a = readAsset(id, n); if (a) images[n] = a.buf; }
        const host = String(j.report.host || 'site').toLowerCase().replace(/[^a-z0-9.-]+/g, '-').slice(0, 60) || 'site';
        return { buf: await spec.build(this.effective(sub, j), images), type: spec.type, name: `smart-reports-${host}.${kind}` };
      } finally { exporting--; }
    },
    // The package is worked out from the finished report only. ROI inputs are optional numbers from the person; roi() clamps anything odd.
    /** One of the six reports (or all of them) in one format, with the agency's own name and colour if given. Built from the finished audit only. */
    /** The person's market scan of the same town and industry as this audit, if they ran one; any failure just means none. */
    marketOf(sub, j) { try { return market ? market(sub, (j.report && j.report.input) || {}) : null; } catch { return null; } },
    async reportFile(sub, id, which, format, agency) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report || !REPORT_FORMATS[format] || (which !== 'all' && !REPORT_IDS.includes(which))) return null;
      if (exporting >= MAX_EXPORTS) throw new Refusal(503, 'BUSY', 'Another file is being prepared. Try again in a few seconds.');
      exporting++;
      try {
        const images = {};
        for (const n of FOLD_IMAGES) { const a = readAsset(id, n); if (a) images[n] = a.buf; }
        const model = buildReports(this.effective(sub, j), { agency, logo: this.logoGet(sub), images, proposal: j.proposal || null, browserAi: j.browserAi || null, market: this.marketOf(sub, j) });
        if (!model) return null;
        // A PDF is printed by the pod's own browser. No browser, or a browser that fails, is said plainly and leaves the other formats alone.
        const browser = auditOptions.browser;
        const print = format === 'pdf' && browser && typeof browser.pdf === 'function' ? (html) => browser.pdf(html) : undefined;
        try { return await renderReports(model, which, format, images, { print }); } catch (e) {
          if (e instanceof PdfUnavailable) throw new Refusal(503, 'PDF_UNAVAILABLE', e.message);
          if (format === 'pdf') throw new Refusal(503, 'PDF_FAILED', 'The PDF could not be made right now. Try again, or open the web page and use Print / save as PDF.');
          throw e;
        }
      } finally { exporting--; }
    },
    /** The proposal for one finished audit: what the person saved (or the audit's own suggestions), what it adds up to, the return illustration and the sales words. */
    proposalView(sub, id, agency) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      const rep = this.effective(sub, j);
      const proposal = resolveProposal(rep, j.proposal);
      const calc = calcRoi(proposal.roi);
      return { saved: Boolean(j.proposal), proposal, defaults: defaultProposal(rep), totals: packageTotals(proposal).map(({ services, ...t }) => ({ ...t, services: services.map((x) => x.id) })), roi: { ...calc, rows: roiRows(calc) }, roiFields: ROI_FIELDS, currencies: CURRENCIES,
        suggested: suggestedServices(rep).map((x) => x.id), sales: salesContent(rep, { proposal, agency: cleanAgency(agency) }) };
    },
    /** Saves what the person typed (cleaned) and returns the new view. Only the owner of a finished audit can. */
    proposalSave(sub, id, body, agency) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      j.proposal = cleanProposal(body);
      persist(j);
      return this.proposalView(sub, id, agency);
    },
    /** The optional Browser AI page's inputs (the audit's own wording and facts) and what the person already added to the reports. Only the owner can ask. */
    aiView(sub, id) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      return { input: aiInputOf(this.effective(sub, j)), saved: j.browserAi || null };
    },
    /** Saves, or removes, the model's results after checking them again here. Returns { view } | { error } | null (no such audit). */
    aiSave(sub, id, body, catalogue) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      const r = cleanBrowserAi(this.effective(sub, j), body, catalogue, now);
      if (r.error) return { error: r.error };
      if (r.remove) delete j.browserAi; else j.browserAi = r.value;
      persist(j);
      return { view: this.aiView(sub, id) };
    },
    /** The small text-only record another SmartVideo studio may start from, built from the saved audit (and the proposal if the person saved one). Only the owner can ask. */
    handoffView(sub, id) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      return buildHandoff(this.effective(sub, j), j.proposal || null, { reportId: id, now: () => new Date(now()).toISOString() });
    },
    salesFile(sub, id, agency) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      const rep = this.effective(sub, j);
      const text = salesText(salesContent(rep, { proposal: resolveProposal(rep, j.proposal), agency: cleanAgency(agency) }));
      return text ? { buf: Buffer.from(text, 'utf8'), type: 'text/plain; charset=utf-8', name: `smartreports-${String(j.report.host || 'site').replace(/[^a-z0-9.-]/gi, '-').slice(0, 60)}-sales-content.txt` } : null;
    },
    /** The brand kit of one finished audit, as a web page or as data: only what the audit found on the website, labelled that way. */
    brandKitFile(sub, id, fmt) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      const kit = buildBrandKit(j.report);
      if (!kit) return null;
      const stem = `smartreports-${String(j.report.host || 'site').replace(/[^a-z0-9.-]/gi, '-').slice(0, 60)}-brand-kit`;
      if (fmt === 'json') return { buf: Buffer.from(`${JSON.stringify(kit, null, 2)}\n`, 'utf8'), type: 'application/json; charset=utf-8', name: `${stem}.json` };
      return { buf: Buffer.from(brandKitHtml(kit), 'utf8'), type: 'text/html; charset=utf-8', name: `${stem}.html` };
    },
    reportList(sub, id) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      const model = buildReports(this.effective(sub, j), { market: this.marketOf(sub, j) });
      if (!model) return null;
      return { business: model.meta.business, score: model.meta.score, grade: model.meta.grade, formats: Object.keys(REPORT_FORMATS).filter((f) => f !== 'pdf' || Boolean(auditOptions.browser && typeof auditOptions.browser.pdf === 'function')), pdf: Boolean(auditOptions.browser && typeof auditOptions.browser.pdf === 'function'), reports: REPORTS.map((r) => ({ id: r.id, number: r.number, title: r.title, about: r.about })) };
    },
    async packageFile(sub, id, kind, inputs) {
      const j = this.get(sub, id);
      if (!j || j.status !== 'done' || !j.report) return null;
      if (kind === 'json') { const pkg = buildPackage(this.effective(sub, j), inputs); return pkg ? { pkg, counts: COUNTS(pkg) } : null; }
      if (exporting >= MAX_EXPORTS) throw new Refusal(503, 'BUSY', 'Another file is being prepared. Try again in a few seconds.');
      exporting++;
      try { const z = await packageZip(this.effective(sub, j), inputs); return z ? { buf: z.buf, name: z.name, type: 'application/zip' } : null; } finally { exporting--; }
    },
    publicView(j, sub) { return j.status === 'done' ? { ...summary(j), stage: 'Done', progress: 1, report: sub === undefined ? j.report : this.effective(sub, j) } : { ...summary(j), stage: j.stage, progress: j.progress, error: j.error || null }; },
  };
}

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => { size += c.length; if (size > limit) { if (!over) { over = true; chunks.length = 0; reject(new Refusal(413, 'TOO_LARGE', 'That file is too large. Use a logo under 300 KB.')); } } else if (!over) chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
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
export function createFreeAuditRoutes({ dir, frameAncestors = "'self'", store, marketStore, marketOptions = {}, marketRun, speak = null, keys = null, remotionLicense = 'free-license', browserAi = {}, now = Date.now, ...storeOptions } = {}) {
  // Finished audits of the same address are reused for a day unless the person asks for a fresh one (cacheMs: 0 turns that off).
  const markets = marketStore || createMarketStore({ dir: dir ? join(dir, 'market') : undefined, scanOptions: marketOptions, now, ...(marketRun ? { run: marketRun } : {}) });
  const jobs = store || createJobStore({ dir, now, cacheMs: DAY, market: (sub, hint) => markets.matchFor(sub, hint), ...storeOptions });
  const files = {};
  for (const [path, [name, type]] of Object.entries(ASSETS)) files[path] = { body: readFileSync(new URL(name, ASSET_DIR)), type };
  // The video maker's script and styles ship with the code; its bundle (video/video.js) is built from video/ by build-video.mjs when the image is built.
  // The optional Browser AI page. Its script, engines and WebAssembly files are built by browser-ai/build-ai.mjs when the image is built; they are only loaded here when the
  // operator has turned it on (a usable model exists), and without them the page says so. Nothing is downloaded from anywhere until a person presses a button on that page.
  const ai = resolveModels(browserAi);
  const aiPage = readFileSync(new URL('ai.html', ASSET_DIR));
  if (ai.models.length) {
    for (const [path, rel, type] of [['/ai.js', 'ai.js', 'text/javascript; charset=utf-8'], ['/ai/engine-transformers.js', 'ai/engine-transformers.js', 'text/javascript; charset=utf-8'], ['/ai/engine-webllm.js', 'ai/engine-webllm.js', 'text/javascript; charset=utf-8'],
      ['/ai/ort/ort-wasm-simd-threaded.mjs', 'ai/ort/ort-wasm-simd-threaded.mjs', 'text/javascript; charset=utf-8'], ['/ai/ort/ort-wasm-simd-threaded.wasm', 'ai/ort/ort-wasm-simd-threaded.wasm', 'application/wasm']]) {
      try { files[path] = { body: readFileSync(new URL(rel, ASSET_DIR)), type }; } catch { /* not built: the page explains */ }
    }
  }
  // The studio's own modules and styles (never its tests, its package file or the React screens that need a bundler).
  try {
    for (const name of readdirSync(fileURLToPath(STUDIO_DIR))) {
      const ext = name.slice(name.lastIndexOf('.'));
      if (STUDIO_TYPES[ext] && statSync(new URL(name, STUDIO_DIR)).isFile()) files[`/studio/${name}`] = { body: readFileSync(new URL(name, STUDIO_DIR)), type: STUDIO_TYPES[ext] };
    }
  } catch { /* the studio folder is missing from this image: the pages say so */ }
  const videoPage = readFileSync(new URL('video.html', ASSET_DIR));
  try { files['/video.js'] = { body: readFileSync(new URL('video/video.js', ASSET_DIR)), type: 'text/javascript; charset=utf-8' }; } catch { /* not built: the page explains */ }
  // Remotion's licence key is not a secret (it is sent to every browser that renders), but it is still only read from the operator's setting.
  const license = /^(free-license|[A-Za-z0-9_-]{8,200})$/.test(String(remotionLicense)) ? String(remotionLicense) : 'free-license';
  const voiceUse = new Map(); // owner -> start times of voiceovers, so one person cannot run up a large bill on their own key by accident
  let voicing = 0;
  // The only windows allowed to receive a handoff: the https origins that may frame this page (never '*').
  const hostOrigins = hostOriginsFrom(frameAncestors);
  const page = Buffer.from(readFileSync(new URL('index.html', ASSET_DIR), 'utf8').replace('<!--host-origins-->', `<meta name="sr-host-origins" content="${hostOrigins.join(' ')}">`));
  const marketPage = readFileSync(new URL('market.html', ASSET_DIR));
  const common = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  // blob: pictures: the screenshots are fetched through the same request path as everything else and shown from a blob address. Scripts stay 'self' only.
  const pageCsp = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors ${frameAncestors}`;
  // The video page renders in the browser: its own script, blob: URLs for the pictures, the voiceover and the finished video, and a blob: worker for decoding.
  // Remotion's web renderer injects inline styles while it draws frames (they change on every run, so they cannot be allow-listed by hash); with
  // script-src limited to our own file and every piece of text drawn as React text, inline styles are the one thing opened up. 'wasm-unsafe-eval' lets
  // the MP3 decoder (WebAssembly) in Remotion's media package start for a voiceover; it allows WebAssembly only, not eval() of text. It also reports each
  // render to Remotion (licence key, this site's host name and whether it worked; no audit data) so the licence can be metered, hence www.remotion.pro.
  const videoCsp = `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' blob: https://www.remotion.pro; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors ${frameAncestors}`;
  // The Browser AI page: its own script, WebAssembly for the models, blob: for their workers, and connections only to this server and to the hosts the operator named for models.
  const aiCsp = `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; connect-src 'self' blob:${ai.hosts.length ? ` ${ai.hosts.join(' ')}` : ''}; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors ${frameAncestors}`;

  const json = (res, status, body) => { const s = JSON.stringify(body); res.writeHead(status, { ...common, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(s), ...(status === 413 ? { Connection: 'close' } : {}) }); res.end(s); };

  async function api(req, res, rest, session) {
    // A form on another site could make the browser send our cookie; it cannot set this header or send JSON.
    const write = req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE';
    if (write && (req.headers['x-requested-with'] !== 'smartreports' || (req.method === 'POST' && !/^application\/json/i.test(String(req.headers['content-type'] || ''))) || (req.method === 'PUT' && !/^application\/octet-stream/i.test(String(req.headers['content-type'] || ''))))) {
      return json(res, 403, { error: 'FORBIDDEN', message: 'Start audits from the SmartReports page.' });
    }
    try {
      if (rest === '/api/agency/logo') {
        if (req.method === 'GET') {
          const l = jobs.logoGet(session.sub);
          if (new URL(req.url, 'http://gateway').searchParams.get('info') === '1') return json(res, 200, { has: Boolean(l), ...(l ? { width: l.width, height: l.height } : {}) });
          if (!l) return json(res, 404, { error: 'NOT_FOUND', message: 'No logo saved.' });
          res.writeHead(200, { ...common, 'Content-Type': l.type, 'Cache-Control': 'private, no-store', 'Content-Length': l.buf.length, 'Content-Disposition': 'inline; filename="logo"' });
          return res.end(l.buf);
        }
        if (req.method === 'PUT') {
          const raw = await readRaw(req, LOGO_MAX_BYTES + 1);
          try { return json(res, 200, { ok: true, logo: await jobs.logoSave(session.sub, raw) }); } catch (e) { if (e instanceof LogoRefusal) return json(res, e.code === 'TOO_LARGE' ? 413 : e.code === 'UNSUPPORTED' ? 415 : 400, { error: e.code, message: e.message }); throw e; }
        }
        if (req.method === 'DELETE') return json(res, 200, { ok: true, removed: jobs.logoRemove(session.sub) });
        return json(res, 405, { error: 'METHOD', message: 'Use GET, PUT or DELETE.' });
      }
      if (rest === '/api/market/industries' && req.method === 'GET') return json(res, 200, { industries: INDUSTRIES });
      if (rest === '/api/market' && req.method === 'POST') {
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal(400, 'BAD_REQUEST', 'Send { "place": "Austin, Texas", "industry": "craft=plumber", "radiusKm": 5 }.'); }
        return json(res, 202, markets.submit(session.sub, body));
      }
      if (rest === '/api/market' && req.method === 'GET') return json(res, 200, { jobs: markets.list(session.sub) });
      const mk = /^\/api\/market\/([a-f0-9]{32})$/.exec(rest);
      if (mk && req.method === 'GET') { const j = markets.get(session.sub, mk[1]); return j ? json(res, 200, markets.publicView(j)) : json(res, 404, { error: 'NOT_FOUND', message: 'No such scan.' }); }
      if (mk && req.method === 'DELETE') return markets.remove(session.sub, mk[1]) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished scan.' });
      const mc = /^\/api\/market\/([a-f0-9]{32})\/prospects\.csv$/.exec(rest);
      if (mc && req.method === 'GET') {
        const j = markets.get(session.sub, mc[1]);
        if (!j || j.status !== 'done' || !j.report) return json(res, 404, { error: 'NOT_FOUND', message: 'No such finished scan.' });
        const csv = Buffer.from(prospectsCsv(j.report), 'utf8');
        res.writeHead(200, { ...common, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="smartreports-prospects.csv"', 'Cache-Control': 'no-store', 'Content-Length': csv.length });
        return res.end(csv);
      }
      if (rest === '/api/jobs' && req.method === 'POST') {
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal(400, 'BAD_REQUEST', 'Send { "url": "example.com" }.'); }
        if (!body || typeof body.url !== 'string') throw new Refusal(400, 'BAD_REQUEST', 'Send { "url": "example.com" }.');
        return json(res, 202, jobs.submit(session.sub, body.url, { hint: { name: body.name, industry: body.industry, place: body.place, radiusKm: body.radiusKm }, fresh: body.fresh === true }));
      }
      if (rest === '/api/jobs' && req.method === 'GET') return json(res, 200, { jobs: jobs.list(session.sub) });
      const m = /^\/api\/jobs\/([a-f0-9]{32})$/.exec(rest);
      if (m && req.method === 'GET') { const j = jobs.get(session.sub, m[1]); return j ? json(res, 200, jobs.publicView(j, session.sub)) : json(res, 404, { error: 'NOT_FOUND', message: 'No such audit.' }); }
      const a = /^\/api\/jobs\/([a-f0-9]{32})\/assets\/([a-z-]+\.jpg)$/.exec(rest);
      if (a && req.method === 'GET') {
        const img = jobs.asset(session.sub, a[1], a[2]);
        if (!img) return json(res, 404, { error: 'NOT_FOUND', message: 'No such screenshot.' });
        res.writeHead(200, { ...common, 'Content-Type': img.type, 'Cache-Control': 'private, max-age=3600', 'Content-Length': img.buf.length });
        return res.end(img.buf);
      }
      const x = /^\/api\/jobs\/([a-f0-9]{32})\/export\.(docx|pptx|xlsx)$/.exec(rest);
      if (x && req.method === 'GET') {
        const f = await jobs.exportFile(session.sub, x[1], x[2]);
        if (!f) return json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
        res.writeHead(200, { ...common, 'Content-Type': f.type, 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store', 'Content-Length': f.buf.length });
        return res.end(f.buf);
      }
      const cx = /^\/api\/jobs\/([a-f0-9]{32})\/cancel$/.exec(rest);
      if (cx && req.method === 'POST') return jobs.cancel(session.sub, cx[1]) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'NOT_FOUND', message: 'No such audit that is still running.' });
      const pf = /^\/api\/jobs\/([a-f0-9]{32})\/profile$/.exec(rest);
      if (pf && req.method === 'GET') {
        const j = jobs.get(session.sub, pf[1]);
        return j && j.status === 'done' && j.report && j.report.profile ? json(res, 200, { profile: j.report.profile, coverage: profileCoverage(j.report.profile) }) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      }
      // The person's own wording for the recommendations (and the names they sell the services under). A write needs the same header as every other write.
      const re = /^\/api\/jobs\/([a-f0-9]{32})\/recommendations\/edit$/.exec(rest);
      if (re && (req.method === 'GET' || req.method === 'POST')) {
        let out;
        if (req.method === 'GET') out = jobs.recEditView(session.sub, re[1]);
        else {
          let body;
          try { body = JSON.parse(await readBody(req, 65536)); } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal(400, 'BAD_REQUEST', 'Send your edits as JSON.'); }
          if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refusal(400, 'BAD_REQUEST', 'Send { "edits": {…}, "services": {…} }.');
          out = jobs.recEditSave(session.sub, re[1], body);
        }
        return out ? json(res, 200, out) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      }
      const pp = /^\/api\/jobs\/([a-f0-9]{32})\/proposal$/.exec(rest);
      if (pp && (req.method === 'GET' || req.method === 'POST')) {
        const q = new URL(req.url, 'http://gateway').searchParams;
        let out;
        if (req.method === 'GET') out = jobs.proposalView(session.sub, pp[1], { name: q.get('agency'), contact: q.get('contact') });
        else {
          let body;
          try { body = JSON.parse(await readBody(req, 65536)); } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal(400, 'BAD_REQUEST', 'Send the proposal as JSON.'); }
          if (!body || typeof body !== 'object' || Array.isArray(body) || (body.proposal !== undefined && (!body.proposal || typeof body.proposal !== 'object' || Array.isArray(body.proposal)))) throw new Refusal(400, 'BAD_REQUEST', 'Send the proposal as JSON.');
          out = jobs.proposalSave(session.sub, pp[1], body.proposal, body.agency);
        }
        return out ? json(res, 200, out) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      }
      const ba = /^\/api\/jobs\/([a-f0-9]{32})\/browser-ai$/.exec(rest);
      if (ba && (req.method === 'GET' || req.method === 'POST')) {
        let out;
        if (req.method === 'GET') out = jobs.aiView(session.sub, ba[1]);
        else {
          let body;
          try { body = JSON.parse(await readBody(req, 65536)); } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal(400, 'BAD_REQUEST', 'Send the result as JSON.'); }
          const r = jobs.aiSave(session.sub, ba[1], body, ai.models);
          if (r && r.error) throw new Refusal(400, 'BAD_REQUEST', r.error);
          out = r && r.view;
        }
        return out ? json(res, 200, out) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      }
      const hv = /^\/api\/jobs\/([a-f0-9]{32})\/handoff$/.exec(rest);
      if (hv && req.method === 'GET') {
        const out = jobs.handoffView(session.sub, hv[1]);
        return out ? json(res, 200, out) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      }
      const bk = /^\/api\/jobs\/([a-f0-9]{32})\/brand-kit\.(html|json)$/.exec(rest);
      if (bk && req.method === 'GET') {
        const f = jobs.brandKitFile(session.sub, bk[1], bk[2]);
        if (!f) return json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
        res.writeHead(200, { ...common, 'Content-Type': f.type, 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store', 'Content-Length': f.buf.length, 'Content-Security-Policy': "default-src 'none'; img-src https: http:; style-src 'unsafe-inline'; sandbox" });
        return res.end(f.buf);
      }
      const sl = /^\/api\/jobs\/([a-f0-9]{32})\/sales\.txt$/.exec(rest);
      if (sl && req.method === 'GET') {
        const q = new URL(req.url, 'http://gateway').searchParams;
        const f = jobs.salesFile(session.sub, sl[1], { name: q.get('agency'), contact: q.get('contact') });
        if (!f) return json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
        res.writeHead(200, { ...common, 'Content-Type': f.type, 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store', 'Content-Length': f.buf.length });
        return res.end(f.buf);
      }
      if (/^\/api\/jobs\/[a-f0-9]{32}\/reports$/.test(rest) && req.method === 'GET') {
        const out = jobs.reportList(session.sub, rest.split('/')[3]);
        return out ? json(res, 200, out) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      }
      const rp = /^\/api\/jobs\/([a-f0-9]{32})\/reports\/([a-z]+)\.(html|docx|pptx|xlsx|pdf)$/.exec(rest);
      if (rp && req.method === 'GET') {
        const q = new URL(req.url, 'http://gateway').searchParams;
        const f = await jobs.reportFile(session.sub, rp[1], rp[2], rp[3], { name: q.get('agency'), contact: q.get('contact'), tagline: q.get('tagline'), accent: q.get('accent') });
        if (!f) return json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit or report.' });
        const inline = rp[3] === 'html' && q.get('view') === '1';
        res.writeHead(200, { ...common, 'Content-Type': f.type, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name}"`, 'Cache-Control': 'no-store', 'Content-Length': f.buf.length, ...(rp[3] === 'html' ? { 'Content-Security-Policy': HTML_CSP } : {}) });
        return res.end(f.buf);
      }
      const pk = /^\/api\/jobs\/([a-f0-9]{32})\/package(\.zip)?$/.exec(rest);
      if (pk && req.method === 'GET') {
        const q = new URL(req.url, 'http://gateway').searchParams;
        const inputs = {}; for (const k of ['visitors', 'conversionPct', 'liftPct', 'closePct', 'saleValue']) if (q.has(k) && q.get(k) !== '') inputs[k] = q.get(k);
        const f = await jobs.packageFile(session.sub, pk[1], pk[2] ? 'zip' : 'json', inputs);
        if (!f) return json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
        if (!pk[2]) return json(res, 200, f);
        res.writeHead(200, { ...common, 'Content-Type': f.type, 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store', 'Content-Length': f.buf.length });
        return res.end(f.buf);
      }
      const vs = /^\/api\/jobs\/([a-f0-9]{32})\/video-script$/.exec(rest);
      if (vs && req.method === 'GET') {
        const j = jobs.get(session.sub, vs[1]);
        const script = j && j.status === 'done' ? videoScript(j.report) : null;
        if (!script) return json(res, 404, { error: 'NOT_FOUND', message: j && j.status === 'done' ? 'This audit has too little in it to make a video.' : 'No such finished audit.' });
        const canVoice = Boolean(speak && keys && keys.get(session.sub));
        return json(res, 200, { script, canVoice, licenseKey: license, voices: VOICES });
      }
      const vo = /^\/api\/jobs\/([a-f0-9]{32})\/voiceover$/.exec(rest);
      if (vo && req.method === 'POST') {
        const j = jobs.get(session.sub, vo[1]);
        const script = j && j.status === 'done' ? videoScript(j.report) : null;
        if (!script) return json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
        if (!speak) throw new Refusal(404, 'NO_VOICE', 'Voiceovers are not switched on for this service.');
        let body = {};
        try { const t = await readBody(req); body = t ? JSON.parse(t) : {}; } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal(400, 'BAD_REQUEST', 'Send { "voice": "alloy" }.'); }
        const owner = ownerOf(session.sub);
        const t0 = now();
        const times = (voiceUse.get(owner) || []).filter((x) => t0 - x < 3_600_000);
        if (times.length >= 10) throw new Refusal(429, 'RATE_LIMIT', 'You can make 10 voiceovers an hour. Try again a little later.');
        if (voicing >= 3) throw new Refusal(503, 'BUSY', 'Other voiceovers are being made. Try again in a few seconds.');
        voicing++;
        try {
          // The words are always the ones built from the audit itself, never text sent by the page.
          const out = await speak(session.sub, script.narration, typeof body.voice === 'string' ? body.voice : 'alloy');
          if (!out || !out.audio) {
            const status = out && out.code === 'NO_KEY' ? 409 : out && out.code === 'REJECTED' ? 401 : out && out.code === 'LIMITED' ? 429 : 502;
            throw new Refusal(status, (out && out.code) || 'FAILED', (out && out.note) || 'The voiceover could not be created.');
          }
          times.push(t0); voiceUse.set(owner, times);
          res.writeHead(200, { ...common, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'Content-Length': out.audio.length });
          return res.end(out.audio);
        } finally { voicing--; }
      }
      if (m && req.method === 'DELETE') return jobs.remove(session.sub, m[1]) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'NOT_FOUND', message: 'No such finished audit.' });
      return json(res, 404, { error: 'NOT_FOUND', message: 'Not found.' });
    } catch (e) {
      if (e instanceof Refusal || e instanceof StoreError) return json(res, e.status, { error: e.code, message: e.message });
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
    } else if (rest === '/market' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { ...common, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': pageCsp, 'Content-Length': marketPage.length });
      res.end(req.method === 'HEAD' ? undefined : marketPage);
    } else if (rest === '/video' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { ...common, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': videoCsp, 'Content-Length': videoPage.length });
      res.end(req.method === 'HEAD' ? undefined : videoPage);
    } else if (rest === '/ai' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { ...common, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': aiCsp, 'Content-Length': aiPage.length });
      res.end(req.method === 'HEAD' ? undefined : aiPage);
    } else if (rest === '/ai-config' && req.method === 'GET') {
      json(res, 200, { hosts: ai.hosts, base: ai.base, models: ai.models, refused: ai.refused, problems: ai.problems, wasmBase: '/_gate/free-audit/ai/ort/', assets: Boolean(files['/ai.js']) });
    } else if (files[rest] && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { ...common, 'Content-Type': files[rest].type, 'Cache-Control': 'private, max-age=300', 'Content-Length': files[rest].body.length });
      res.end(req.method === 'HEAD' ? undefined : files[rest].body);
    } else if (rest.startsWith('/api/')) api(req, res, rest, session);
    else json(res, 404, { error: 'NOT_FOUND', message: 'Not found.' });
    return true;
  }

  return { handle, store: jobs, markets };
}
