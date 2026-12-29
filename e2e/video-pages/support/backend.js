/* global Buffer, URL, Headers, Response */
/**
 * Stand-in backend for the Video Pages browser checks. NOT production.
 *
 * One in-memory store plays three external services so the app's own code runs unchanged in Chromium:
 *   - Supabase PostgREST (tables + RPCs) with the row-level rules the app relies on (owner = JWT `sub`, anon sees live published pages only)
 *   - the Netlify functions the pages code calls: landing-pages-server (the REAL `handle()` from netlify/functions, with a real
 *     supabase-js client whose fetch is this same store), supabase-token (mints an unsigned test JWT)
 *   - the lead-capture edge function, re-implemented in Node from the SAME helpers the Deno function imports
 *     (supabase/functions/lead-capture/logic.ts) following its landing-page branch (index.ts, `body.pageId` path)
 *   - the website discovery worker (/api/personalization/discover-assets): returns whatever the test seeds
 * Clerk is faked in the page (window.Clerk). Nothing here talks to a real service.
 */
import { createClient } from '@supabase/supabase-js';
import { createServer } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The app's server-side modules use Vite-only imports (import.meta.glob), so they are loaded through a Vite SSR loader (no port opened).
const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
let ssr = null;
async function loadServerModules() {
  if (!ssr) ssr = createServer({ root: ROOT, configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  const vite = await ssr;
  const server = await vite.ssrLoadModule('/netlify/functions/landing-pages-server.js');
  const lead = await vite.ssrLoadModule('/supabase/functions/lead-capture/logic.ts');
  const templates = await vite.ssrLoadModule('/src/lib/landingPages/templates.js');
  return { handle: server.handle, resetCapabilityCache: server.resetCapabilityCache, ...lead, templates };
}
export async function closeServerModules() { if (ssr) { const v = await ssr; ssr = null; await v.close(); } }

/**
 * supabase-js uploads a File/Blob as multipart/form-data. Real storage keeps the file itself, so the stand-in unwraps it the same way
 * (the file part's bytes and its own content type); anything that is not multipart is kept as sent.
 */
export function unwrapUpload(contentType, body) {
  const m = /multipart\/form-data;\s*boundary=("?)([^";]+)\1/i.exec(contentType || '');
  if (!m || !body?.length) return { type: contentType || 'application/octet-stream', body: body || Buffer.alloc(0) };
  const delim = Buffer.from(`--${m[2]}`);
  let at = body.indexOf(delim); let found = null;
  while (at !== -1) {
    const start = at + delim.length;
    if (body.subarray(start, start + 2).toString() === '--') break;
    const next = body.indexOf(delim, start);
    if (next === -1) break;
    const part = body.subarray(start + 2, next - 2);   // drop the CRLF after the boundary and the CRLF before the next one
    const split = part.indexOf('\r\n\r\n');
    const head = part.subarray(0, split).toString();
    if (/filename=|content-type:/i.test(head) || !found) found = { type: /content-type:\s*([^\r\n]+)/i.exec(head)?.[1]?.trim() || 'application/octet-stream', body: part.subarray(split + 4) };
    at = next;
  }
  return found || { type: contentType, body };
}

export const SUPABASE_URL = 'https://fake-supabase.test';
export const ANON_KEY = 'anon-test';
export const SERVICE_KEY = 'service-test';

const OWNER_TABLES = { landing_pages: 'clerk_user_id', landing_page_contacts: 'clerk_user_id', video_leads: 'clerk_user_id', published_videos: 'clerk_user_id', landing_page_library_items: 'clerk_user_id' };
// Optional migrations, all NOT applied unless a test switches them on (backend.features): the page's slug column (20261227000000), the private-page
// read rule (20261227010000) and the owner library table (20261226000000). Off = the database answers exactly as it does without the migration.
const RESERVED = ['api', 'admin', 'studio', 'p', 'sign-in', 'sign-up', 'login', 'logout', 'dashboard', 'pricing', 'academy', 'static', 'assets', 'public', 'new', 'edit', 'embed', 'preview', 'www', 'app', 'help', 'support', 'null', 'undefined'];
const ABSENT_TABLES = new Set(['landing_page_private']); // migration 20261223110000 is not applied

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const testJwt = (sub) => `${b64({ alg: 'none' })}.${b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const subOf = (auth) => {
  const t = String(auth || '').replace(/^Bearer\s+/i, '');
  if (t === SERVICE_KEY) return { service: true };
  if (!t || t === ANON_KEY) return { sub: null };
  try { return { sub: JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).sub || null }; } catch { return { sub: null }; }
};

const num = (v) => (v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v);
const cmp = (a, b) => (a === b ? 0 : a > b ? 1 : -1);
function matcher(key, spec) {
  const dot = spec.indexOf('.');
  const op = spec.slice(0, dot); const raw = spec.slice(dot + 1);
  const val = (row) => key.split('->').reduce((o, k) => (o == null ? o : o[k.replace(/>/g, '')]), row);
  switch (op) {
    case 'eq': return (r) => String(val(r)) === raw;
    case 'neq': return (r) => String(val(r)) !== raw;
    case 'is': return (r) => (raw === 'null' ? val(r) == null : String(val(r)) === raw);
    case 'ilike': return (r) => String(val(r) ?? '').toLowerCase() === raw.toLowerCase();
    case 'in': { const set = new Set(raw.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''))); return (r) => set.has(String(val(r))); }
    case 'gte': return (r) => val(r) != null && cmp(val(r), num(raw)) >= 0;
    case 'lte': return (r) => val(r) != null && cmp(val(r), num(raw)) <= 0;
    case 'gt': return (r) => val(r) != null && cmp(val(r), num(raw)) > 0;
    case 'lt': return (r) => val(r) != null && cmp(val(r), num(raw)) < 0;
    default: return () => true;
  }
}

export async function createBackend({ now = () => Date.now() } = {}) {
  const { handle, resetCapabilityCache, sanitizeData, sanitizeSource, looksAutomated, pageRequiredProblem, pageEmailProblem, emailKeyOf, pageTakesLeads, templates } = await loadServerModules();
  const features = { slugs: false, privateOn: false, library: false };
  const t = { landing_page_library_items: [], landing_pages: [], landing_page_contacts: [], video_leads: [], published_videos: [], landing_page_form_settings: [], landing_page_interactions: [], page_events: [] };
  const log = []; // every request, for assertions
  const discovery = { jobs: new Map(), next: null, calls: [] };
  const files = new Map(); // storage bucket `uploads`: path -> { type, body: Buffer }
  let counter = 0;

  const live = (p) => p.published === true && !(p.go_live_at && Date.parse(p.go_live_at) > now()) && !(p.expires_at && Date.parse(p.expires_at) <= now());
  const isPrivate = (p) => features.privateOn && p.config?.publish?.visibility === 'private'; // policy: published AND live AND NOT private (migration 20261227010000)
  const visible = (table, row, who) => {
    if (who.service) return true;
    if (table === 'landing_pages') return who.sub ? row.clerk_user_id === who.sub || (live(row) && !isPrivate(row)) : live(row) && !isPrivate(row);
    const col = OWNER_TABLES[table];
    if (col) return !!who.sub && row[col] === who.sub;
    if (table === 'landing_page_form_settings') return !!who.sub && t.landing_pages.some((p) => p.id === row.page_id && p.clerk_user_id === who.sub);
    return !!who.service;
  };
  const writable = (table, row, who) => {
    if (who.service) return true;
    const col = OWNER_TABLES[table];
    if (col) return !!who.sub && row[col] === who.sub;
    if (table === 'landing_page_form_settings') return visible(table, row, who);
    return false;
  };
  const pick = (row, select) => {
    if (!select || select === '*') return row;
    const cols = select.replace(/\([^)]*\)/g, '').split(',').map((s) => s.trim()).filter(Boolean);
    return Object.fromEntries(cols.map((c) => [c, row[c]]));
  };
  const json = (status, body, extra = {}) => ({ status, headers: { 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
  const pgErr = (status, code, message) => json(status, { code, message, details: null, hint: null });

  function rest(method, url, headers, bodyText) {
    const u = new URL(url);
    const who = subOf(headers.authorization || headers.Authorization);
    const path = u.pathname.replace(/^\/rest\/v1\//, '');
    log.push({ method, path, who: who.service ? 'service' : who.sub || 'anon' });
    const body = bodyText ? JSON.parse(bodyText) : null;
    if (path.startsWith('rpc/')) return rpc(path.slice(4), body || {}, who);
    if (ABSENT_TABLES.has(path)) return pgErr(404, 'PGRST205', `Could not find the table 'public.${path}' in the schema cache`);
    if (path === 'landing_page_library_items' && !features.library) return pgErr(404, 'PGRST205', `Could not find the table 'public.${path}' in the schema cache`);
    if (path === 'landing_pages' && !features.slugs && (/(^|[,(])slug([,)]|$)/.test(u.searchParams.get('select') || '') || u.searchParams.has('slug') || (body && (Array.isArray(body) ? body : [body]).some((r) => r && 'slug' in r)))) return pgErr(400, '42703', 'column landing_pages.slug does not exist');
    if (!t[path]) return pgErr(404, 'PGRST205', `Could not find the table 'public.${path}' in the schema cache`);
    const rows = t[path];
    const filters = [];
    let order = null; let limit = null; let select = '*'; let onConflict = null;
    for (const [k, v] of u.searchParams) {
      if (k === 'select') select = v; else if (k === 'order') order = v; else if (k === 'limit') limit = Number(v); else if (k === 'on_conflict') onConflict = v;
      else if (k === 'offset' || k === 'columns') continue; else filters.push(matcher(k, v));
    }
    const prefer = String(headers.prefer || headers.Prefer || '');
    const wantRows = /return=representation/.test(prefer);
    const single = /vnd\.pgrst\.object/.test(headers.accept || headers.Accept || '');
    const respond = (list, status = 200) => {
      const out = list.map((r) => pick(r, select));
      if (single) return out.length === 1 ? json(status, out[0]) : pgErr(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned');
      return json(status, out);
    };
    const selected = () => {
      let r = rows.filter((row) => visible(path, row, who) && filters.every((f) => f(row)));
      if (order) { const [c, dir] = order.split('.'); r = [...r].sort((a, b) => cmp(a[c], b[c]) * (dir === 'desc' ? -1 : 1)); }
      return limit != null ? r.slice(0, limit) : r;
    };
    if (method === 'GET' || method === 'HEAD') return respond(selected());
    if (method === 'DELETE') {
      const hit = selected().filter((r) => writable(path, r, who));
      hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
      return wantRows ? respond(hit) : json(204, null);
    }
    if (method === 'PATCH') {
      const hit = selected().filter((r) => writable(path, r, who));
      if (path === 'landing_pages' && body && body.slug) {
        // landing_pages_slug_format / _not_reserved / _lower_uniq (migration 20261227000000)
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(body.slug) || body.slug.length < 3 || body.slug.length > 60 || RESERVED.includes(body.slug)) return pgErr(400, '23514', 'new row for relation "landing_pages" violates check constraint "landing_pages_slug_format"');
        if (rows.some((r) => String(r.slug || '').toLowerCase() === body.slug && !hit.includes(r))) return pgErr(409, '23505', 'duplicate key value violates unique constraint "landing_pages_slug_lower_uniq"');
      }
      hit.forEach((r) => Object.assign(r, body, { ...(rows === t.landing_pages ? { updated_at: new Date(now()).toISOString() } : {}) }));
      return wantRows ? respond(hit) : json(204, null);
    }
    if (method === 'POST') {
      const list = Array.isArray(body) ? body : [body];
      const made = [];
      for (const input of list) {
        const row = { created_at: new Date(now()).toISOString(), ...input };
        const col = OWNER_TABLES[path];
        if (col && !row[col]) row[col] = who.sub || (who.service ? null : 'anonymous');
        if (path === 'landing_pages') Object.assign(row, { published: row.published ?? false, view_count: 0, updated_at: row.created_at, go_live_at: row.go_live_at ?? null, expires_at: row.expires_at ?? null });
        if (!writable(path, row, who) && !who.service) return pgErr(403, '42501', `new row violates row-level security policy for table "${path}"`);
        const key = onConflict ? onConflict.split(',') : (rows.some((r) => 'id' in row && r.id === row.id) ? ['id'] : null);
        const dup = key && rows.find((r) => key.every((k) => r[k] === row[k]));
        if (dup) {
          if (/ignore-duplicates/.test(prefer)) continue;
          if (/merge-duplicates/.test(prefer)) { Object.assign(dup, row); made.push(dup); continue; }
          return pgErr(409, '23505', 'duplicate key value violates unique constraint');
        }
        if (path === 'video_leads' && row.email_key && rows.some((r) => r.project_id === row.project_id && r.email_key === row.email_key)) return pgErr(409, '23505', 'duplicate key value violates unique constraint "video_leads_email_key"');
        rows.push(row); made.push(row);
      }
      return wantRows ? respond(made, 201) : json(201, null);
    }
    return pgErr(405, 'PGRST000', 'method');
  }

  function rpc(name, a) {
    const page = (id) => t.landing_pages.find((p) => p.id === id);
    switch (name) {
      case 'landing_page_availability': {
        const p = page(a.p_page_id);
        if (!p || !p.published) return json(200, []);
        const status = p.go_live_at && Date.parse(p.go_live_at) > now() ? 'scheduled' : p.expires_at && Date.parse(p.expires_at) <= now() ? 'expired' : 'live';
        return json(200, [{ status, message: p.expired_message || '', redirect_url: p.expired_redirect_url || '' }]);
      }
      case 'record_page_event': {
        const p = page(a.page_id);
        if (p && live(p)) { t.page_events.push({ page_id: a.page_id, kind: a.kind, contact_id: a.contact_id || null, at: now() }); if (a.kind === 'view') p.view_count = (p.view_count || 0) + 1; }
        return json(200, null);
      }
      case 'record_page_interaction': {
        // mirrors public.record_page_interaction (supabase/migrations/20261216090000): live pages only, a fixed kind list (no `lead`),
        // stored detail keys, one row per (page, event id)
        const p = page(a.p_page_id);
        if (!p || !live(p) || !/^[A-Za-z0-9_-]{6,40}$/.test(a.p_session || '') || !Array.isArray(a.p_events) || !a.p_events.length || a.p_events.length > 20) return json(200, []);
        const KINDS = ['view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'like', 'watch', 'seek', 'cue_shown', 'cue_click', 'form_start', 'scroll_25', 'scroll_50', 'scroll_75', 'scroll_100', 'booking_click', 'ab_exposure'];
        const ids = [];
        for (const e of a.p_events) {
          if (!e || typeof e !== 'object' || !KINDS.includes(e.kind)) continue;
          const eventId = /^[A-Za-z0-9_-]{6,40}$/.test(e.eventId || '') ? e.eventId : null;
          if (eventId && t.landing_page_interactions.some((r) => r.page_id === a.p_page_id && r.event_id === eventId)) continue;
          const detail = {};
          if (/^[A-Za-z0-9_-]{1,60}$/.test(e.componentId || '')) detail.componentId = e.componentId;
          if (/^[A-Za-z0-9_-]{1,40}$/.test(e.clipId || '')) detail.clipId = e.clipId;
          for (const k of ['value', 'from', 'to']) if (/^\d{1,5}(\.\d)?$/.test(String(e[k] ?? ''))) detail[k] = Math.min(86400, Number(e[k]));
          t.landing_page_interactions.push({ page_id: a.p_page_id, session_id: a.p_session, event_id: eventId, contact_id: a.p_contact_id || null, kind: e.kind, detail, device: ['mobile', 'tablet', 'desktop'].includes(e.device) ? e.device : null, source: e.source || null, variant: e.variant || null, ts: new Date(now() - Math.min(3600, (Number(e.ago) || 0) / 1000) * 1000).toISOString() });
          if (eventId) ids.push(eventId);
        }
        return json(200, ids);
      }
      case 'rate_limit_check': return json(200, { allowed: true });
      case 'landing_page_private_enforced': return features.privateOn ? json(200, true) : pgErr(404, 'PGRST202', 'Could not find the function public.landing_page_private_enforced');
      case 'record_page_heat': case 'page_heat_clicks': case 'page_heat_scroll': case 'page_heat_watch': case 'page_heat_by_contact': case 'page_events_by_contact': return json(200, []);
      case 'page_stats': {
        // mirrors public.page_stats over the stored coarse events (record_page_event)
        const ev = t.page_events.filter((e) => e.page_id === a.page_id); const n = (k) => ev.filter((e) => e.kind === k).length;
        return json(200, [{ views: n('view'), plays: n('play'), completes: n('complete'), cta_clicks: n('cta_click'), leads: n('lead'), likes: n('like'), unique_contacts: new Set(ev.filter((e) => e.contact_id).map((e) => e.contact_id)).size }]);
      }
      case 'page_funnel_stats': return json(200, {});
      case 'landing_page_contact_tokens': return json(200, {});
      default: return pgErr(404, 'PGRST202', `Could not find the function public.${name}`);
    }
  }

  /** supabase-js client with service-role rights whose network is this store (what the Netlify function would hold). */
  const serviceClient = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (url, init = {}) => {
        const h = Object.fromEntries(new Headers(init.headers).entries());
        const r = rest(init.method || 'GET', String(url), h, init.body ? String(init.body) : null);
        return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers });
      },
    },
  });

  async function pagesServer(req) {
    const body = JSON.parse(req.postData() || '{}');
    const auth = req.headers().authorization || '';
    const token = auth.replace(/^Bearer\s+/i, '');
    const userId = body.action && ['revoke', 'restore', 'regenerate', 'variant', 'save', 'interactions', 'library', 'capabilities', 'owner', 'events'].includes(body.action) && token.startsWith('clerk-session:') ? token.slice('clerk-session:'.length) : null;
    resetCapabilityCache();   // the stand-in database changes under the 60 second cache when a test switches a feature
    const out = await handle(body, { db: serviceClient, userId, addressKey: '203.0.113.9' });
    return { status: out.statusCode, headers: out.headers, body: out.body };
  }

  /** lead-capture, landing-page branch (supabase/functions/lead-capture/index.ts, `body.pageId`), same helpers. */
  function leadCapture(req) {
    const j = (status, body) => json(status, body, { 'access-control-allow-origin': '*' });
    let body; try { body = JSON.parse(req.postData() || '{}'); } catch { return j(400, { ok: false, error: 'Invalid JSON' }); }
    // owner list (index.ts `action === "list"`): the caller's own leads only, through the same row rules as the table
    if (body.action === 'list') {
      const who = subOf(req.headers().authorization);
      if (!who.sub) return j(200, { ok: true, leads: [] });
      const leads = t.video_leads.filter((r) => r.clerk_user_id === who.sub && (!body.projectId || r.project_id === body.projectId)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .map(({ id, data, created_at, clip_id, kind, source }) => ({ id, data, created_at, clip_id, kind, source }));
      return j(200, { ok: true, leads });
    }
    const pageId = String(body.pageId ?? '');
    if (!/^[A-Za-z0-9_-]{8,32}$/.test(pageId)) return j(404, { ok: false, error: 'Unknown page' });
    if (looksAutomated(body.signals)) return j(200, { ok: true, stored: true });
    const data = sanitizeData(body.data);
    if (!Object.keys(data).length) return j(400, { ok: false, error: 'Empty submission' });
    const issue = pageEmailProblem(data, body.kind);
    if (issue) return j(400, { ok: false, error: issue });
    const p = t.landing_pages.find((x) => x.id === pageId && x.published === true);
    if (!p || !live(p)) return j(404, { ok: false, error: 'Unknown page' });
    if (!pageTakesLeads(p.config)) return j(400, { ok: false, error: 'This page has no form' });
    const requiredIssue = pageRequiredProblem(data, p.config, body.kind);
    if (requiredIssue) return j(400, { ok: false, error: requiredIssue });
    const contactId = typeof body.contactId === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(body.contactId) ? body.contactId : null;
    const key = emailKeyOf(data);
    const submissionId = sanitizeSource(body.source).submissionId || null;
    if (submissionId && t.video_leads.some((r) => r.source?.submissionId === submissionId)) return j(200, { ok: true, stored: true, duplicate: true });
    if (key && t.video_leads.some((r) => r.project_id === pageId && r.email_key === key)) return j(200, { ok: true, stored: true, duplicate: true });
    const src = body.source && typeof body.source === 'object' ? body.source : {};
    t.video_leads.push({ id: `lead${++counter}`, clerk_user_id: p.clerk_user_id, project_id: pageId, clip_id: 'landing-page', kind: body.kind || 'lead-form', data, email_key: key || null,
      source: { page: typeof src.page === 'string' ? src.page.slice(0, 512) : null, published: true, landingPage: true, contactId, ...(submissionId ? { submissionId } : {}) }, created_at: new Date(now()).toISOString() });
    // the real function also writes the page's coarse 'lead' count with the service role, once the lead row is stored (the browser can no longer send it)
    t.page_events.push({ page_id: pageId, kind: 'lead', contact_id: contactId || null, at: now() });
    // the real function's server-only `lead` visit event, written only after the lead row was stored (index.ts, after afterResponse)
    if (typeof body.session === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(body.session)) t.landing_page_interactions.push({ page_id: pageId, session_id: body.session, event_id: null, contact_id: contactId, kind: 'lead', detail: {}, device: null, source: null, variant: null, ts: new Date(now()).toISOString() });
    return j(200, { ok: true, stored: true });
  }

  /** Wire every stand-in onto a Playwright page/context. */
  async function install(target) {
    await target.route((u) => u.origin === SUPABASE_URL, async (route) => {
      const req = route.request();
      const h = req.headers();
      const pathname = new URL(req.url()).pathname;
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' };
      if (pathname.startsWith('/functions/v1/lead-capture')) { const r = leadCapture(req); return route.fulfill({ status: r.status, headers: { ...r.headers, ...cors }, body: r.body }); }
      const pub = /^\/storage\/v1\/object\/public\/uploads\/(.+)$/.exec(pathname);
      if (pub) {
        const f = files.get(decodeURIComponent(pub[1]));
        if (!f) return route.fulfill({ status: 404, headers: cors, body: '{"error":"not_found"}' });
        const range = h.range && /bytes=(\d+)-(\d*)/.exec(h.range);
        if (range) { const a = Number(range[1]); const z = range[2] ? Number(range[2]) : f.body.length - 1; return route.fulfill({ status: 206, headers: { ...cors, 'content-type': f.type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${z}/${f.body.length}` }, body: f.body.subarray(a, z + 1) }); }
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': f.type, 'accept-ranges': 'bytes', 'content-length': String(f.body.length) }, body: f.body });
      }
      const up = /^\/storage\/v1\/object\/uploads\/(.+)$/.exec(pathname);
      if (up && req.method() === 'POST') {
        const who = subOf(h.authorization);
        const path = decodeURIComponent(up[1]);
        if (!who.sub) return route.fulfill({ status: 403, headers: cors, contentType: 'application/json', body: JSON.stringify({ statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }) });
        if (files.has(path)) return route.fulfill({ status: 409, headers: cors, contentType: 'application/json', body: JSON.stringify({ statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }) });
        files.set(path, unwrapUpload(h['content-type'], req.postDataBuffer()));
        return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ Key: `uploads/${path}`, Id: path }) });
      }
      if (pathname.startsWith('/rest/v1/')) {
        const r = rest(req.method(), req.url(), h, req.postData());
        return route.fulfill({ status: r.status, headers: { ...r.headers, ...cors }, body: r.body ?? '' });
      }
      return route.fulfill({ status: 404, headers: cors, body: '{}' });
    });
    await target.route(/\/\.netlify\/functions\/landing-pages-server/, async (route) => {
      const r = await pagesServer(route.request());
      route.fulfill({ status: r.status, headers: r.headers, body: r.body });
    });
    await target.route(/\/\.netlify\/functions\/supabase-token/, async (route) => {
      const m = /Bearer clerk-session:(.+)$/.exec(route.request().headers().authorization || '');
      if (!m) return route.fulfill({ status: 401, body: '{}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: testJwt(m[1]), expires_in: 3600 }) });
    });
    await target.route(/\/api\/personalization\/discover-assets/, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      discovery.calls.push({ method: req.method(), path: url.pathname, body: req.postData() ? JSON.parse(req.postData()) : null });
      if (url.pathname.endsWith('/cancel')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'error', errorCode: 'CANCELLED' }) });
      const reply = typeof discovery.next === 'function' ? discovery.next(req, url) : discovery.next;
      if (!reply) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'no discovery configured' }) });
      return route.fulfill({ status: reply.status || 200, contentType: 'application/json', body: JSON.stringify(reply.body) });
    });
  }

  return { tables: t, features, log, discovery, files, install, templates, live, serviceClient, rest, setNow(fn) { now = fn; } };
}

/** Init script (runs in the page): a signed-in Clerk stand-in. The "session token" is `clerk-session:<userId>`. */
export const fakeClerkScript = (userId, email = `${userId}@test.dev`) => `(() => {
  const user = { id: ${JSON.stringify(userId)}, firstName: 'Test', primaryEmailAddress: { emailAddress: ${JSON.stringify(email)} } };
  window.Clerk = { loaded: true, user, session: { id: 'sess', getToken: async () => 'clerk-session:' + user.id }, addListener: (fn) => { setTimeout(() => fn({ user }), 0); return () => {}; }, signOut: async () => {}, openSignIn() {}, openSignUp() {} };
})();`;
