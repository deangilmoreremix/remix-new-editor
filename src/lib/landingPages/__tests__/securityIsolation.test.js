// @vitest-environment node
/* global structuredClone */
// Task 07 security (remix): owner B can read or change NOTHING of owner A through the REAL server route `handle()` and its REAL data layer
// (netlify/functions/landing-pages-server.js + src/lib/landingPages/server/*), signed-out callers get 401, and the public routes only touch pages that
// are live right now. The database is an in-memory multi-owner stand-in WITHOUT row-level security: the second wall (RLS, grants, anon RPCs) is
// reviewed by reading the migrations (bottom of this file) and in docs/video-pages/SCHEMA_CONTRACT_REMIX.md. A stand-in is not production.
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { handle, EVENTS_PER_ADDRESS_PER_MIN } from '../../../../netlify/functions/landing-pages-server.js';
import { clearKnownContactCache } from '../server/knownContact.js';
import { getPublishedPage, publicRow, PUBLIC_COLUMNS } from '../server/pages.js';
import { PAGE_EVENT_KINDS } from '../client.js';

/** In-memory PostgREST-like client that HONOURS the column list of select() (so a public read never sees clerk_user_id unless it asks). */
function memDb(seed) {
  const tables = Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.map((r) => structuredClone(r))]));
  const rpcCalls = []; const counters = new Map();
  const from = (name) => {
    tables[name] ||= [];
    let op = 'select'; let payload = null; let opts = {}; let cols = null; const f = []; let lim = Infinity;
    const project = (r) => (cols && cols !== '*' ? Object.fromEntries(cols.split(',').map((c) => c.trim()).filter((c) => c in r).map((c) => [c, structuredClone(r[c])])) : structuredClone(r));
    const run = () => {
      const rows = tables[name]; const hit = rows.filter((r) => f.every((p) => p(r)));
      if (op === 'insert') { const made = [].concat(payload).map((r) => ({ id: r.id ?? rows.length + 1, ...r })); rows.push(...made); return { data: made.map(project), error: null }; }
      if (op === 'upsert') { const keys = String(opts.onConflict || 'id').split(','); for (const r of [].concat(payload)) { const ex = rows.find((x) => keys.every((k) => x[k] === r[k])); if (ex) Object.assign(ex, r); else rows.push({ ...r }); } return { data: null, error: null }; }
      if (op === 'update') { hit.forEach((r) => Object.assign(r, payload)); return { data: hit.map(project), error: null }; }
      if (op === 'delete') { tables[name] = rows.filter((r) => !hit.includes(r)); return { data: null, error: null }; }
      return { data: hit.slice(0, lim).map(project), error: null };
    };
    const api = {
      select: (c) => { cols = c || null; return api; }, order: () => api, limit: (n) => { lim = n; return api; },
      insert: (p) => { op = 'insert'; payload = p; return api; }, upsert: (p, o) => { op = 'upsert'; payload = p; opts = o || {}; return api; },
      update: (p) => { op = 'update'; payload = p; return api; }, delete: () => { op = 'delete'; return api; },
      eq: (k, v) => { f.push((r) => r[k] === v); return api; }, neq: (k, v) => { f.push((r) => r[k] !== v); return api; },
      in: (k, v) => { f.push((r) => v.includes(r[k])); return api; }, gte: (k, v) => { f.push((r) => String(r[k]) >= v); return api; },
      ilike: (k, v) => { f.push((r) => String(r[k] ?? '').toLowerCase() === String(v).toLowerCase()); return api; },
      maybeSingle: () => Promise.resolve({ data: run().data?.[0] || null, error: null }),
      single: () => { const d = run().data?.[0]; return Promise.resolve(d ? { data: d, error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } }); },
      then: (res, rej) => Promise.resolve(run()).then(res, rej),
    };
    return api;
  };
  return {
    tables, rpcCalls, from,
    rpc: async (fn, args) => {
      rpcCalls.push([fn, args]);
      if (fn === 'rate_limit_check') { const k = `${args.p_scope}|${args.p_key}`; const n = (counters.get(k) || 0) + 1; counters.set(k, n); return { data: { allowed: n <= args.p_limit }, error: null }; }
      return { data: fn === 'record_page_interaction' ? (args.p_events || []).map((e) => e.eventId).filter(Boolean) : [], error: null };
    },
  };
}

const A = 'user_A'; const B = 'user_B';
const PA = 'pageAAAA01'; const PB = 'pageBBBB01'; const DRAFT = 'pageDraft01'; const SCHED = 'pageSched01'; const ENDED = 'pageEnded01'; const PRIV = 'pagePriv001';
const ANN = 'contactAnn1'; const BOB = 'contactBob1'; const REV = 'contactRev1'; const BEA = 'contactBea1';
const day = 864e5;
const page = (id, owner, extra = {}) => ({ id, clerk_user_id: owner, title: `T ${id}`, video_url: 'https://cdn.test/v.mp4', poster_url: null, duration: null, source: {}, config: {}, published: true, view_count: 0, go_live_at: null, expires_at: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...extra });
const seed = () => ({
  landing_pages: [
    page(PA, A, { config: { headline: 'Hello {{firstname}}', businessProfile: { name: 'Secret Research Ltd', revision: 2 }, imports: [{ url: 'https://x.test/a' }], profileRevision: 2 } }),
    page(DRAFT, A, { published: false }),
    page(SCHED, A, { go_live_at: new Date(Date.now() + day).toISOString() }),
    page(ENDED, A, { expires_at: new Date(Date.now() - day).toISOString() }),
    page(PRIV, A, { config: { publish: { visibility: 'private' } } }),
    page(PB, B),
  ],
  landing_page_contacts: [
    { id: ANN, page_id: PA, clerk_user_id: A, fields: { firstname: 'Ann', company: 'Acme', email: 'ann@acme.test', notes: 'owes us money', phone: '555-0100', variant: { headline: 'A video for Acme' } } },
    { id: BOB, page_id: PA, clerk_user_id: A, fields: { firstname: 'Bob', email: 'bob@bobs.test', notes: 'prefers phone' } },
    { id: REV, page_id: PA, clerk_user_id: A, fields: { firstname: 'Rev', email: 'rev@x.test', linkRevoked: true } },
    { id: BEA, page_id: PB, clerk_user_id: B, fields: { firstname: 'Bea', email: 'bea@b.test' } },
  ],
  landing_page_interactions: [{ page_id: PA, session_id: 'sessionAAAA1', event_id: 'evAAAA001', contact_id: ANN, kind: 'view', detail: {}, ts: new Date().toISOString() }],
  landing_page_library_items: [{ clerk_user_id: A, kind: 'brand_kit', item_id: 'kitA1', name: 'A kit', version: 1, saved_at: '2026-01-01T00:00:00Z', data: { id: 'kitA1', kind: 'brand_kit', name: 'A kit', version: 1, kit: { name: 'A kit' } } }],
  landing_page_private: [{ page_id: PA, clerk_user_id: A, data: { businessProfile: { name: 'Hidden' } } }],
  video_leads: [{ id: 'leadA1', clerk_user_id: A, project_id: PA, data: { EMAIL: 'lead@a.test' } }],
});
let db;
beforeEach(() => { db = memDb(seed()); clearKnownContactCache(); });
const body = (r) => JSON.parse(r.body);
const snapshot = () => JSON.stringify(db.tables);
const call = (b, userId = null, addressKey = '9.9.9.9') => handle(b, { db, userId, addressKey });
const SESSION = 'sessionZZZZ9';
const ev = (kind, id = 'evZZZZ001', extra = {}) => ({ kind, eventId: id, ...extra });

describe('signed out: every owner action answers 401 and touches nothing', () => {
  const cases = [
    ['save', { action: 'save', pageId: PA, patch: { title: 'pwned' } }],
    ['unpublish', { action: 'save', pageId: PA, patch: { published: false } }],
    ['publish', { action: 'save', pageId: DRAFT, patch: { published: true } }],
    ['revoke', { action: 'revoke', pageId: PA, contactId: ANN }],
    ['restore', { action: 'restore', pageId: PA, contactId: REV }],
    ['variant set', { action: 'variant', pageId: PA, contactId: ANN, variant: { headline: 'x' } }],
    ['variant clear', { action: 'variant', pageId: PA, contactId: ANN, variant: null }],
    ['interactions', { action: 'interactions', pageId: PA }],
    ['library list', { action: 'library', op: 'list' }],
    ['library save', { action: 'library', op: 'save', kind: 'brand_kit', item: { id: 'k', name: 'k' } }],
    ['library remove', { action: 'library', op: 'remove', kind: 'brand_kit', id: 'kitA1' }],
    ['capabilities', { action: 'capabilities' }],
  ];
  for (const [label, b] of cases) {
    it(`${label}: 401, no database change`, async () => {
      const before = snapshot();
      const r = await call(b, null);
      expect(r.statusCode).toBe(401);
      expect(body(r).error.code).toBe('UNAUTHORIZED');
      expect(snapshot()).toBe(before);
    });
  }
});

describe('owner B cannot read or change what owner A owns', () => {
  const attacks = [
    ['save a title on A page', { action: 'save', pageId: PA, patch: { title: 'pwned' } }],
    ['overwrite A page config', { action: 'save', pageId: PA, patch: { config: { headline: 'pwned' } }, overwrite: true }],
    ['unpublish A page', { action: 'save', pageId: PA, patch: { published: false } }],
    ['publish A draft', { action: 'save', pageId: DRAFT, patch: { published: true } }],
    ['reassign A page by clerk_user_id', { action: 'save', pageId: PA, patch: { clerk_user_id: B, title: 'mine now' } }],
    ['revoke A personal link', { action: 'revoke', pageId: PA, contactId: ANN }],
    ['restore A revoked link', { action: 'restore', pageId: PA, contactId: REV }],
    ['set a variant on A contact', { action: 'variant', pageId: PA, contactId: ANN, variant: { headline: 'pwned', heroImage: 'https://i.test/x.png' } }],
    ['clear a variant on A contact', { action: 'variant', pageId: PA, contactId: ANN, variant: null }],
    ['read A visit events', { action: 'interactions', pageId: PA }],
    ['read A private page events', { action: 'interactions', pageId: PRIV }],
    ['A contact id on B own page (set variant)', { action: 'variant', pageId: PB, contactId: ANN, variant: { headline: 'x' } }],
    ['A contact id on B own page (revoke)', { action: 'revoke', pageId: PB, contactId: ANN }],
  ];
  for (const [label, b] of attacks) {
    it(`${label}: 404 and nothing changes`, async () => {
      const before = snapshot();
      const r = await call(b, B);
      expect(r.statusCode).toBe(404);
      expect(snapshot()).toBe(before);
      expect(JSON.stringify(body(r))).not.toMatch(/ann@acme|owes us|Secret Research|Hello/);
    });
  }

  it('the owner of a page is never taken from the request: a clerk_user_id in a patch is ignored for the real owner too', async () => {
    const r = await call({ action: 'save', pageId: PA, patch: { clerk_user_id: B, title: 'Renamed' } }, A);
    expect(r.statusCode).toBe(200);
    const row = db.tables.landing_pages.find((p) => p.id === PA);
    expect(row.clerk_user_id).toBe(A);
    expect(row.title).toBe('Renamed');
  });
  it('B library list never shows A items, B remove of an A item id leaves it, B save under A item id never touches A row', async () => {
    expect(JSON.stringify(body(await call({ action: 'library', op: 'list' }, B)))).not.toContain('A kit');
    expect((await call({ action: 'library', op: 'remove', kind: 'brand_kit', id: 'kitA1' }, B)).statusCode).toBe(200);
    expect(db.tables.landing_page_library_items.some((r) => r.clerk_user_id === A && r.item_id === 'kitA1')).toBe(true);
    await call({ action: 'library', op: 'save', kind: 'brand_kit', item: { id: 'kitA1', kind: 'brand_kit', name: 'Taken over', version: 1, kit: { name: 'Taken over' } } }, B);
    expect(db.tables.landing_page_library_items.find((r) => r.clerk_user_id === A && r.item_id === 'kitA1').name).toBe('A kit');
  });
  it('control: A can use each owner route (the 404s above are about the owner, not a broken fixture)', async () => {
    expect((await call({ action: 'save', pageId: PA, patch: { title: 'A edit' } }, A)).statusCode).toBe(200);
    expect((await call({ action: 'revoke', pageId: PA, contactId: BOB }, A)).statusCode).toBe(200);
    expect((await call({ action: 'restore', pageId: PA, contactId: BOB }, A)).statusCode).toBe(200);
    expect((await call({ action: 'variant', pageId: PA, contactId: BOB, variant: { headline: 'A video for Bob', heroImage: 'https://i.test/b.png' } }, A)).statusCode).toBe(200);
    const ints = await call({ action: 'interactions', pageId: PA }, A);
    expect(ints.statusCode).toBe(200); expect(body(ints).rows).toHaveLength(1);
    expect(body(await call({ action: 'library', op: 'list' }, A)).kits).toHaveLength(1);
  });
  it('B own page reads only B events', async () => {
    db.tables.landing_page_interactions.push({ page_id: PB, session_id: 'sessionBBBB1', event_id: 'evBBBB001', contact_id: BEA, kind: 'play', detail: {}, ts: new Date().toISOString() });
    expect(body(await call({ action: 'interactions', pageId: PB }, B)).rows.map((x) => x.session)).toEqual(['sessionBBBB1']);
  });
});

describe('public reads: a personal-link visitor sees only their own variant', () => {
  it('returns allow-listed tokens and the approved variant of THAT contact, never e-mail, notes, other contacts, owner id or the saved profile', async () => {
    const r = await call({ action: 'contact', pageId: PA, contactId: ANN });
    expect(r.statusCode).toBe(200);
    const out = body(r);
    expect(out.tokens).toMatchObject({ firstname: 'Ann', company: 'Acme', phone: '555-0100' });
    expect(out.variant.headline).toBe('A video for Acme');
    expect(r.body).not.toMatch(/ann@acme|owes us|Bob|bob@|rev@|user_A|user_B|Secret Research|businessProfile|clerk_user_id|notes|email/i);
  });
  it('guessing ids yields nothing: unknown contact, other page contact, malformed ids, injection strings', async () => {
    for (const [pageId, contactId] of [[PA, 'contactZZZ9'], [PA, BEA], [PB, ANN], [PA, '../x'], [PA, "x'; drop table landing_pages; --"], [PA, 'a'], [PA, 'x'.repeat(41)], [PA, null], [PA, 123], [PA, { id: ANN }], ['nope', ANN]]) {
      const r = await call({ action: 'contact', pageId, contactId });
      expect([200, 400]).toContain(r.statusCode);
      if (r.statusCode === 200) expect(body(r)).toMatchObject({ ok: true, tokens: {}, variant: null });
    }
  });
  it('a revoked link exposes nothing (no name, no variant); restore brings it back', async () => {
    expect(body(await call({ action: 'contact', pageId: PA, contactId: REV }))).toMatchObject({ tokens: {}, variant: null });
    await call({ action: 'revoke', pageId: PA, contactId: ANN }, A);
    expect(body(await call({ action: 'contact', pageId: PA, contactId: ANN }))).toMatchObject({ tokens: {}, variant: null });
    await call({ action: 'restore', pageId: PA, contactId: ANN }, A);
    expect(body(await call({ action: 'contact', pageId: PA, contactId: ANN })).tokens.firstname).toBe('Ann');
  });
  it('unpublished, scheduled, ended and private pages expose no contact and no variant', async () => {
    for (const id of [DRAFT, SCHED, ENDED, PRIV]) {
      const cid = `c${id}`.slice(0, 20);
      db.tables.landing_page_contacts.push({ id: cid, page_id: id, clerk_user_id: A, fields: { firstname: 'Hidden', variant: { headline: 'secret' } } });
      expect(body(await call({ action: 'contact', pageId: id, contactId: cid }))).toMatchObject({ ok: true, tokens: {}, variant: null });
    }
  });
  it('the public page row has no owner id and no saved business profile or imports; non-live pages are not public', async () => {
    const row = await getPublishedPage(db, PA);
    expect(row).not.toBeNull();
    expect(PUBLIC_COLUMNS).not.toMatch(/clerk_user_id/);
    expect(JSON.stringify(row)).not.toMatch(/user_A|Secret Research|imports|businessProfile/);
    expect(publicRow({ id: 'x', config: { businessProfile: { a: 1 }, imports: [1], keep: 1 } }).config).toEqual({ keep: 1 });
    expect(await getPublishedPage(db, DRAFT)).toBeNull();
    expect(await getPublishedPage(db, 'not a page id!')).toBeNull();
  });
});

describe('public ingestion (events and heat) rejects pages that are not live and bad payloads', () => {
  const events = (pageId, extra = {}, evs = [ev('view')]) => call({ action: 'events', pageId, session: SESSION, events: evs, ...extra });
  const wrote = (fn = 'record_page_interaction') => db.rpcCalls.filter(([f]) => f === fn);

  it('unpublished, scheduled, ended, private and unknown pages: nothing reaches the database', async () => {
    for (const id of [DRAFT, SCHED, ENDED, PRIV, 'pageNoSuch1']) {
      const r = await events(id);
      expect(r.statusCode).toBe(200);
      expect(body(r)).toMatchObject({ accepted: 0, stored: false });
    }
    expect(wrote()).toHaveLength(0);
  });
  it('a live page stores a batch; an invented contact id and another page contact id are dropped, a real one is kept', async () => {
    expect(body(await events(PA, {}, [ev('view', 'evONE00001'), ev('play', 'evTWO00002')])).accepted).toBe(2);
    await events(PA, { contactId: 'inventedXYZ1' }, [ev('cta_click', 'evTHR00003')]);
    await events(PA, { contactId: BEA }, [ev('cta_click', 'evFOU00004')]);
    await events(PA, { contactId: ANN }, [ev('cta_click', 'evFIV00005')]);
    expect(wrote().map(([, a]) => a.p_contact_id)).toEqual([null, null, null, ANN]);
  });
  it('a forged lead (or any server-only kind) never reaches the database; unknown kinds are dropped', async () => {
    expect((await events(PA, {}, [ev('lead')])).statusCode).toBe(400);
    const mixed = await events(PA, {}, [ev('lead', 'evLEAD0001'), ev('booking_confirmed', 'evBOOK0001'), ev('purchase_confirmed', 'evPURC0001'), ev('drop table', 'evDROP0001'), ev('view', 'evVIEW0001')]);
    expect(body(mixed).accepted).toBe(1);
    expect(wrote().flatMap(([, a]) => a.p_events.map((e) => e.kind))).toEqual(['view']);
    expect(PAGE_EVENT_KINDS).not.toContain('lead');   // the browser client no longer offers 'lead' to the database RPC
  });
  it('malformed and oversized payloads are refused (400) and store nothing', async () => {
    const bad = [
      { action: 'events', pageId: PA, session: SESSION },
      { action: 'events', pageId: PA, session: SESSION, events: 'view' },
      { action: 'events', pageId: PA, session: 'x', events: [ev('view')] },
      { action: 'events', pageId: PA, session: SESSION, events: [null, 1, 'x', [], {}] },
      { action: 'events', pageId: 'bad id!', session: SESSION, events: [ev('view')] },
      { action: 'events', pageId: PA, session: SESSION, events: [ev('watch', 'evWATCH001', { from: 10, to: 5 })] },
    ];
    for (const b of bad) expect((await call(b)).statusCode).toBe(400);
    expect((await call(null)).statusCode).toBe(400);
    expect((await call([1, 2])).statusCode).toBe(400);
    expect(wrote()).toHaveLength(0);
    const many = Array.from({ length: 100 }, (_, i) => ev('view', `evMANY${String(i).padStart(4, '0')}`, { componentId: 'x'.repeat(5000), source: 'y'.repeat(5000), variant: 'z'.repeat(5000) }));
    await events(PA, {}, many);
    const sent = wrote()[0]?.[1].p_events || [];
    expect(sent.length).toBeLessThanOrEqual(20);
    expect(JSON.stringify(sent).length).toBeLessThan(8000);
  });
  it('heat samples: not live / unknown pages record nothing, a live page records through the server, a made-up contact id is dropped, junk is 400', async () => {
    const heat = (pageId, extra = {}, evs = [{ t: 'click', x: 10, y: 20, vp: 'desktop' }]) => call({ action: 'heat', pageId, session: 'heatSess0001', events: evs, ...extra });
    for (const id of [DRAFT, SCHED, ENDED, PRIV, 'pageNoSuch1']) expect(body(await heat(id))).toMatchObject({ accepted: 0, stored: false });
    expect(wrote('record_page_heat')).toHaveLength(0);
    expect(body(await heat(PA, { contactId: 'inventedXYZ1' })).stored).toBe(true);
    await heat(PA, { contactId: ANN });
    expect(wrote('record_page_heat').map(([, a]) => a.p_contact_id)).toEqual([null, ANN]);
    expect((await call({ action: 'heat', pageId: PA, session: 'x', events: [{ t: 'click' }] })).statusCode).toBe(400);
    expect((await call({ action: 'heat', pageId: PA, session: 'heatSess0001', events: [] })).statusCode).toBe(400);
    expect((await call({ action: 'heat', pageId: PA, session: 'heatSess0001', events: [null, 3] })).statusCode).toBe(400);
    expect(wrote('record_page_heat')[0][1].p_events.length).toBeLessThanOrEqual(40);
  });
  it('an event flood from one address is rate limited (429); another address on the same page still works', async () => {
    let last;
    for (let i = 0; i < EVENTS_PER_ADDRESS_PER_MIN + 5; i++) last = await call({ action: 'events', pageId: PA, session: SESSION, events: [ev('view', `evFLD${String(i).padStart(5, '0')}`)] }, null, '1.1.1.1');
    expect(last.statusCode).toBe(429);
    expect((await call({ action: 'events', pageId: PA, session: SESSION, events: [ev('view', 'evOTHER001')] }, null, '2.2.2.2')).statusCode).toBe(200);
  });
  it('unknown and owner-looking action names are refused', async () => {
    for (const action of ['dump', 'contacts', 'leads', 'export', 'delete', 'list']) expect((await call({ action, pageId: PA })).statusCode).toBe(400);
  });
});

// ------------------------------------------------------------------------------------------------------------------------------------------
// The second wall, read from the files (not a run against a real database).
const ROOT = resolve(import.meta.dirname, '../../../../');
const MIG = join(ROOT, 'supabase/migrations');
const joinedSql = readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(MIG, f), 'utf8')).join('\n');

describe('the database wall (static review of the migrations)', () => {
  it('every owner table has row level security enabled and at least one owner policy', () => {
    const owner = ['landing_pages', 'landing_page_contacts', 'landing_page_events', 'landing_page_revisions', 'landing_page_private', 'landing_page_form_settings', 'landing_page_library_items', 'landing_page_video_responses', 'video_leads', 'landing_page_heat'];
    for (const t of owner) expect(joinedSql, `RLS ${t}`).toMatch(new RegExp(`alter table public\\.${t} enable row level security`, 'i'));
    for (const t of owner.filter((x) => x !== 'landing_page_heat')) expect([...joinedSql.matchAll(new RegExp(`create policy "[^"]+"\\s+on public\\.${t}\\b`, 'gi'))].length, `policies ${t}`).toBeGreaterThan(0);
  });
  it('the only landing_pages policy a stranger passes is "Anyone reads published landing pages" (live and not private); the rest are keyed on the Clerk sub', () => {
    const pol = [...joinedSql.matchAll(/create policy "([^"]+)"\s+on public\.landing_pages\b[\s\S]*?;/gi)].map((m) => m[0]);
    const open = pol.filter((p) => !/auth\.jwt\(\)\s*->>\s*'sub'/.test(p));
    expect(open.every((p) => /Anyone reads published landing pages/.test(p) && /for select/i.test(p))).toBe(true);
    expect(joinedSql).toMatch(/landing_page_is_live\(published, go_live_at, expires_at\) and not public\.landing_page_is_private\(config\)/);
  });
  it('owner-only tables are not readable by anon (private profile data, library, form settings with webhook urls, heat rows)', () => {
    expect(joinedSql).toMatch(/revoke all on public\.landing_page_private from anon/);
    expect(joinedSql).toMatch(/revoke all on public\.landing_page_library_items from public, anon/);
    expect(joinedSql).toMatch(/revoke all on public\.landing_page_form_settings from public, anon/);
    expect(joinedSql).toMatch(/revoke all on public\.landing_page_heat from public, anon, authenticated/);
  });
  it('after the anon permissions are removed remix still works: no browser code calls record_page_event with lead, heat goes through the server, the lead count is written by lead-capture', () => {
    const client = readFileSync(join(ROOT, 'src/lib/landingPages/client.js'), 'utf8');
    expect(client).toMatch(/action: 'heat'/);
    expect(client).toMatch(/action: 'events'/);
    const vp = readFileSync(join(ROOT, 'src/pages/VideoPage.jsx'), 'utf8');
    expect(vp).not.toMatch(/track\('lead'\)/);
    const lc = readFileSync(join(ROOT, 'supabase/functions/lead-capture/index.ts'), 'utf8');
    expect(lc).toMatch(/visibility === "private"/);
    expect(lc).toMatch(/from\("landing_page_contacts"\)\.select\("id"\)\.eq\("id", contactId\)\.eq\("page_id", pageId\)/);
    expect(lc).toMatch(/from\("landing_page_events"\)\.insert\(\{ page_id: pageId, contact_id: contactId, kind: "lead" \}\)/);
  });
  it('every rate_limit_check caller in the repository uses the service role (revoking anon breaks none)', () => {
    for (const f of ['netlify/functions/landing-pages-server.js', 'netlify/functions/video-events.js', 'netlify/functions/onboarding-events.js', 'netlify/functions/guest-token.js', 'supabase/functions/lead-capture/index.ts', 'supabase/functions/video-response/index.ts']) {
      const s = readFileSync(join(ROOT, f), 'utf8');
      if (!/rate_limit_check/.test(s)) continue;
      expect(/SERVICE_ROLE|SERVICE_KEY|createClient\(url, key|serviceKey/i.test(s), f).toBe(true);
    }
  });
});
