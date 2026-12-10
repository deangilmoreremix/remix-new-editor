/* global Buffer, URL */
// Stand-in backend for the Video Outreach scale test. Test only: nothing here talks to a real service.
//
//   - Every request that is not to the local test origin is BLOCKED and recorded (`blocked`). The test fails if there is one,
//     so a paid provider (voice, lip-sync, screenshots, Supabase, Clerk) can never be reached from this run.
//   - /api/outreach/site-shot  -> a real picture of a made-up website, drawn by a second browser page (counted per site).
//   - /api/agent-audio         -> a short generated tone, as if the voice provider had answered (counted per greeting).
//   - api.muapi.ai lip-sync    -> the recording itself, as if lip-sync had answered (counted).
//   - src/lib/hybrid-supabase.js is replaced by an in-memory storage + table stand-in (counted).
import fs from 'node:fs';

const ok = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** A short 16 kHz mono tone as a WAV file (the "spoken greeting"). */
export function toneWav(seconds = 1.4, hz = 330) {
  const rate = 16000; const n = Math.floor(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 9000), 44 + i * 2);
  return buf;
}

const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** The module the studio imports for storage and its database: the same names, kept in memory in the page. */
const SUPABASE_STUB = `
const db = window.__stubDb || (window.__stubDb = { tables: {}, uploads: 0, rpcs: [] });
const put = async (file) => {
  db.uploads += 1;
  const r = await fetch('/__stub/upload?name=' + encodeURIComponent(file.name || 'file') + '&type=' + encodeURIComponent(file.type || ''), { method: 'POST', body: file });
  return (await r.json()).url;
};
class Query {
  constructor(table) { this.table = table; this.op = 'select'; this.rows = []; this.preds = []; this.wantRow = false; }
  upsert(rows, opts = {}) { this.op = 'upsert'; this.rows = Array.isArray(rows) ? rows : [rows]; this.conflict = String(opts.onConflict || 'id').split(','); return this; }
  insert(rows) { this.op = 'insert'; this.rows = Array.isArray(rows) ? rows : [rows]; return this; }
  update(vals) { this.op = 'update'; this.vals = vals; return this; }
  delete() { this.op = 'delete'; return this; }
  select() { return this; }
  eq(col, val) { this.preds.push((x) => x[col] === val); return this; }
  neq(col, val) { this.preds.push((x) => x[col] !== val); return this; }
  in(col, vals) { this.preds.push((x) => (vals || []).includes(x[col])); return this; }
  is(col, val) { this.preds.push((x) => (x[col] ?? null) === val); return this; }
  gt(col, val) { this.preds.push((x) => x[col] > val); return this; }
  gte(col, val) { this.preds.push((x) => x[col] >= val); return this; }
  lt(col, val) { this.preds.push((x) => x[col] < val); return this; }
  lte(col, val) { this.preds.push((x) => x[col] <= val); return this; }
  // Shaping calls the studio makes on reads: kept as no-ops (the test reads the stored rows directly).
  order() { return this; }
  limit() { return this; }
  range() { return this; }
  not() { return this; }
  or() { return this; }
  ilike() { return this; }
  like() { return this; }
  match() { return this; }
  contains() { return this; }
  single() { this.wantRow = true; return this; }
  maybeSingle() { this.wantRow = true; return this; }
  async run() {
    const t = db.tables[this.table] || (db.tables[this.table] = []);
    const hit = (x) => this.preds.every((f) => f(x));
    let out = [];
    if (this.op === 'upsert') {
      for (const r of this.rows) {
        const at = t.findIndex((x) => this.conflict.every((c) => x[c] === r[c]));
        const row = { view_count: 0, updated_at: new Date().toISOString(), slug: null, privacy: 'public', revision: 1, ...(at >= 0 ? t[at] : {}), ...r };
        if (at >= 0) t[at] = row; else t.push(row);
        out.push(row);
      }
    } else if (this.op === 'insert') {
      for (const r of this.rows) { const row = { id: r.id || 'row-' + t.length, ...r }; t.push(row); out.push(row); }
    } else if (this.op === 'update') {
      for (const x of t) if (hit(x)) { Object.assign(x, this.vals); out.push(x); }
    } else if (this.op === 'delete') {
      db.tables[this.table] = t.filter((x) => !hit(x));
    } else out = t.filter(hit);
    return { data: this.wantRow ? (out[0] || null) : out, error: null };
  }
  then(res, rej) { return this.run().then(res, rej); }
}
const client = {
  from: (table) => new Query(table),
  rpc: async (name, args) => { db.rpcs.push([name, args]); return { data: name === 'set_video_slug' || name === 'claim_business_slug' ? (args.p_slug || null) : null, error: null }; },
  storage: { from: () => ({ upload: async (path, file) => { await put(file); return { error: null }; }, getPublicUrl: () => ({ data: { publicUrl: location.origin + '/__stub/files/unused' } }) }) },
};
export const hybridSupabase = { supabase: client, refreshUserHeader: async () => {}, from: client.from, rpc: client.rpc, storage: client.storage };
export const supabase = hybridSupabase;
export const isSupabaseConfigured = () => true;
export const getSupabaseUrl = () => location.origin + '/__stub';
export const getSupabaseAnonKey = () => 'stub';
export const getUserKey = async () => (window.Clerk && window.Clerk.user && window.Clerk.user.id) || 'anonymous';
export const uploadFileToStorage = put;
export default hybridSupabase;
`;

/**
 * @param {import('@playwright/test').BrowserContext} context
 * @param {{ origin: string, recording: string, siteBrowserPage: import('@playwright/test').Page }} opts
 *   recording: path of the test recording (a small video file served as the sender's recording / lip-synced result).
 */
export async function installBackend(context, { origin, recording, siteBrowserPage }) {
  const files = new Map(); // name -> { body, type }
  const stats = {
    blocked: [], siteShots: [], siteShotErrors: [], tts: [], lipsync: [], uploads: 0, requestsByPath: {},
  };
  const siteCache = new Map();
  // Things a test can change while it runs: a broken website that starts working, and how many lip-sync requests fail next.
  const control = { fixedHosts: new Set(), lipsyncFailures: 0 };

  const addFile = (name, body, type) => { files.set(name, { body, type }); return `${origin}/__stub/files/${name}`; };
  const fallbackAudioUrl = addFile('fallback.wav', toneWav(1.2, 220), 'audio/wav');
  const recordingUrl = addFile('recording.webm', fs.readFileSync(recording), 'video/webm');

  // 1. Nothing leaves this machine. Registered first, so every specific route below wins over it.
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin === origin) return route.continue();
    stats.blocked.push(`${route.request().method()} ${u.origin}${u.pathname}`);
    return route.abort('blockedbyclient');
  });

  // 2. Storage: uploads land in memory and are served back from the test origin.
  await context.route('**/__stub/upload**', async (route) => {
    const u = new URL(route.request().url());
    const name = u.searchParams.get('name') || 'file';
    const ext = (name.match(/\.([A-Za-z0-9]{1,5})$/) || [])[1] || 'bin';
    stats.uploads += 1;
    const url = addFile(`up-${stats.uploads}.${ext}`, route.request().postDataBuffer() || Buffer.alloc(0), u.searchParams.get('type') || 'application/octet-stream');
    return ok(route, { url });
  });
  await context.route('**/__stub/files/**', (route) => {
    const f = files.get(new URL(route.request().url()).pathname.split('/').pop());
    if (!f) return route.fulfill({ status: 404, body: 'not found' });
    // Like real storage: byte ranges are served, so a browser can seek inside a video instead of downloading it again.
    const headers = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(route.request().headers().range || '');
    if (m && f.body.length) {
      const start = m[1] === '' ? Math.max(0, f.body.length - Number(m[2])) : Number(m[1]);
      const end = m[1] === '' || m[2] === '' ? f.body.length - 1 : Math.min(Number(m[2]), f.body.length - 1);
      if (start <= end && start < f.body.length) {
        return route.fulfill({ status: 206, contentType: f.type, body: f.body.subarray(start, end + 1), headers: { ...headers, 'content-range': `bytes ${start}-${end}/${f.body.length}` } });
      }
    }
    return route.fulfill({ status: 200, contentType: f.type, body: f.body, headers });
  });

  // 3. Database and storage client: swap the module (Vite serves each source file on its own).
  await context.route('**/src/lib/hybrid-supabase.js**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: SUPABASE_STUB }));

  // 4. Website capture: one real picture per site, drawn locally. broken-* fail, login-* are content restricted.
  await context.route('**/api/outreach/site-shot', async (route) => {
    let body = {};
    try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* empty */ }
    const target = body.url || body.map || '';
    const host = (() => { try { return new URL(/^https?:/i.test(target) ? target : `https://${target}`).hostname; } catch { return String(target); } })();
    if (/^broken/.test(host) && !control.fixedHosts.has(host)) { stats.siteShotErrors.push(host); return ok(route, { error: 'Could not load that page' }, 502); }
    if (/^login/.test(host)) { stats.siteShotErrors.push(host); return ok(route, { error: 'Page is content restricted.', code: 'CONTENT_RESTRICTED' }, 422); }
    if (!siteCache.has(host)) {
      stats.siteShots.push(host);
      const h = hue(host);
      await siteBrowserPage.setContent(`<body style="margin:0;font-family:Arial;background:hsl(${h} 55% 94%)"><div style="height:90px;background:hsl(${h} 60% 35%);color:#fff;font-size:34px;line-height:90px;padding:0 48px">${host}</div><h1 style="font-size:64px;color:hsl(${h} 60% 25%);padding:40px 48px;margin:0">Welcome to ${host}</h1><p style="font-size:26px;padding:0 48px;color:#334">We help teams ship faster. Pricing · Customers · Docs · Contact</p></body>`);
      const png = await siteBrowserPage.screenshot({ type: 'png' });
      siteCache.set(host, addFile(`site-${host.replace(/[^a-z0-9.-]/gi, '_')}.png`, png, 'image/png'));
    }
    return ok(route, { url: target, imageUrl: siteCache.get(host), logoUrl: null, cached: false });
  });

  // 5. Greeting voice: a generated tone instead of a paid speech request.
  await context.route('**/api/agent-audio', async (route) => {
    let body = {};
    try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* empty */ }
    if (body.action === 'submit' && body.kind === 'tts') {
      stats.tts.push(String(body.text || ''));
      return ok(route, { ok: true, status: 'done', url: addFile(`tts-${stats.tts.length}.wav`, toneWav(1.4, 260 + (stats.tts.length % 9) * 20), 'audio/wav') });
    }
    return ok(route, { ok: false, error: { message: `unexpected audio request (${body.action}/${body.kind})` } }, 400);
  });

  // 6a. Lip-sync goes through the app's own MuAPI proxy: one POST to submit, then POSTs to poll. The recording comes back as the
  // "lip-synced" video. control.lipsyncFailures makes the next requests fail, like a busy model.
  await context.route('**/functions/v1/muapi-proxy', async (route) => {
    let body = {};
    try { body = JSON.parse(route.request().postData() || '{}'); } catch { /* empty */ }
    if (body.generationType === 'poll') return ok(route, { status: 'completed', outputs: [recordingUrl] });
    stats.lipsync.push(String(body.endpoint || 'lipsync'));
    if (control.lipsyncFailures > 0) { control.lipsyncFailures -= 1; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'model busy' }) }); }
    return ok(route, { request_id: `req-${stats.lipsync.length}` });
  });

  // 6b. Lip-sync (the user's own MuAPI key in real life): the recording comes back as the "lip-synced" video.
  await context.route('**/api.muapi.ai/**', async (route) => {
    const u = new URL(route.request().url());
    if (route.request().method() === 'POST') {
      stats.lipsync.push(u.pathname);
      return ok(route, { request_id: `req-${stats.lipsync.length}`, status: 'completed', outputs: [recordingUrl], output: { video_url: recordingUrl } });
    }
    return ok(route, { status: 'completed', outputs: [recordingUrl], output: { video_url: recordingUrl } });
  });

  return { stats, control, recordingUrl, fallbackAudioUrl, files, addFile };
}
