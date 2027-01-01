// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createHandler, withAuth, routeOf } from '../agent-read-api.js';
import { claimsHaveFeature } from '../_shared/paidAccess.js';

const SESSIONS = {
  'tok-alice': { userId: 'user_alice', claims: { fea: 'u:smartvideo_full_access' } },
  'tok-bob': { userId: 'user_bob', claims: { fea: 'u:smartvideo_full_access' } },
  'tok-free': { userId: 'user_free', claims: {} },
};
const verifyToken = async (t) => SESSIONS[t] || null;
const ENV = { SUPABASE_URL: 'https://db.example.co', SUPABASE_SERVICE_ROLE_KEY: 'service-key' };

// A tiny PostgREST stand-in: it honours exactly the filters the function sends (owner, type list, kind, order, limit) and records calls.
function fakeDb(tables) {
  const calls = [];
  const fetchImpl = async (url) => {
    const [path, query = ''] = String(url).split('/rest/v1/')[1].split('?');
    calls.push({ path, query });
    const params = new URLSearchParams(query);
    let rows = [...(tables[path] || [])];
    const owner = path === 'content_library' ? 'uploaded_by' : 'clerk_user_id';
    const own = params.get(owner);
    if (own) rows = rows.filter((r) => `eq.${r[owner]}` === own);
    const types = params.get('type');
    if (types) { const list = types.replace(/^in\.\(|\)$/g, '').split(','); rows = rows.filter((r) => list.includes(r.type)); }
    if (params.get('project->>kind')) rows = rows.filter((r) => `eq.${r.project?.kind}` === params.get('project->>kind'));
    const col = (params.get('order') || '').split('.')[0];
    if (col) rows.sort((a, b) => String(b[col]).localeCompare(String(a[col])));
    rows = rows.slice(0, Number(params.get('limit')) || rows.length);
    if (path === 'published_videos') rows = rows.map((r) => ({ id: r.id, title: r.title, created_at: r.created_at, updated_at: r.updated_at, campaign: r.project?.campaign }));
    return { ok: true, status: 200, text: async () => JSON.stringify(rows) };
  };
  return { calls, fetchImpl };
}

const LIB = [
  { id: 'a1', uploaded_by: 'user_alice', type: 'image', source: 'upload', filename: 'logo.png', url: 'https://cdn.example.com/logo.png', created_at: '2026-12-01T00:00:00Z' },
  { id: 'a2', uploaded_by: 'user_alice', type: 'video', source: 'saved', filename: 'clip.mp4', url: 'https://cdn.example.com/clip.mp4', created_at: '2026-12-02T00:00:00Z' },
  { id: 'a3', uploaded_by: 'user_alice', type: 'pdf', source: 'upload', filename: 'doc.pdf', url: 'https://cdn.example.com/doc.pdf', created_at: '2026-12-03T00:00:00Z' },
  { id: 'a4', uploaded_by: 'user_alice', type: 'image', source: 'upload', filename: 'private.png', url: 'https://192.168.0.5/x.png', created_at: '2026-12-04T00:00:00Z' },
  { id: 'a5', uploaded_by: 'user_alice', type: 'image', source: 'upload', filename: 'http.png', url: 'http://cdn.example.com/x.png', created_at: '2026-12-05T00:00:00Z' },
  { id: 'b1', uploaded_by: 'user_bob', type: 'image', source: 'upload', filename: 'bob.png', url: 'https://cdn.example.com/bob.png', created_at: '2026-12-06T00:00:00Z' },
];
const PAGES = [
  { id: 'page-alice-1', clerk_user_id: 'user_alice', title: 'Alice page', video_url: 'https://cdn.example.com/v.mp4', poster_url: 'https://cdn.example.com/p.jpg', duration: 12, source: { secret: 1 }, config: { big: true }, published: true, view_count: 4, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z' },
  { id: 'page-alice-2', clerk_user_id: 'user_alice', title: 'Local', video_url: 'https://localhost/v.mp4', poster_url: null, duration: null, published: false, view_count: 0, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-03T00:00:00Z' },
  { id: 'page-bob-1', clerk_user_id: 'user_bob', title: 'Bob page', video_url: 'https://cdn.example.com/b.mp4', published: true, view_count: 9, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z' },
];
const VIDEOS = [
  { id: 'camp-alice-1', clerk_user_id: 'user_alice', title: 'Q1 outreach', project: { kind: 'outreach', campaign: { name: 'Q1 outreach', contacts: 42 }, tracks: [{ items: [{ src: 'https://x.example.com/a.mp4' }] }], landing: { message: 'hi' } }, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z' },
  { id: 'plain-alice-1', clerk_user_id: 'user_alice', title: 'Not a campaign', project: { kind: 'video' }, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z' },
  { id: 'camp-bob-1', clerk_user_id: 'user_bob', title: 'Bob outreach', project: { kind: 'outreach', campaign: { name: 'Bob', contacts: 3 } }, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z' },
];

const make = (tables = { content_library: LIB, landing_pages: PAGES, published_videos: VIDEOS }, env = ENV) => {
  const db = fakeDb(tables);
  return { db, handler: withAuth(createHandler({ fetchImpl: db.fetchImpl, env, paid: async ({ claims }) => claimsHaveFeature(claims) }), { verifyToken }) };
};
const get = (handler, path, token, query) => handler({ httpMethod: 'GET', path, queryStringParameters: query, headers: token ? { Authorization: `Bearer ${token}` } : {} }).then((r) => ({ ...r, json: r.body ? JSON.parse(r.body) : null }));
const ROUTES = ['/api/assets/library', '/api/landing-pages', '/api/outreach/campaigns'];

describe('agent-read-api: auth', () => {
  it.each(ROUTES)('%s rejects a missing or invalid session with 401 and never queries the database', async (route) => {
    const { handler, db } = make();
    expect((await get(handler, route)).statusCode).toBe(401);
    expect((await get(handler, route, 'forged')).statusCode).toBe(401);
    expect(db.calls).toEqual([]);
  });

  it('is GET only', async () => {
    const { handler } = make();
    const r = await handler({ httpMethod: 'POST', path: '/api/landing-pages', headers: { Authorization: 'Bearer tok-alice' }, body: '{}' });
    expect(r.statusCode).toBe(405);
  });

  it('Video Outreach needs paid access (403); library and pages need sign-in only', async () => {
    const { handler } = make();
    expect((await get(handler, '/api/outreach/campaigns', 'tok-free')).statusCode).toBe(403);
    expect((await get(handler, '/api/landing-pages', 'tok-free')).statusCode).toBe(200);
    expect((await get(handler, '/api/assets/library', 'tok-free')).statusCode).toBe(200);
  });

  it('fails closed (503) without database settings', async () => {
    const { handler } = make(undefined, {});
    expect((await get(handler, '/api/landing-pages', 'tok-alice')).statusCode).toBe(503);
  });

  it('a database error is 503 STORAGE_UNAVAILABLE and carries no row data', async () => {
    const handler = withAuth(createHandler({ fetchImpl: async () => ({ ok: false, status: 500, text: async () => 'boom' }), env: ENV }), { verifyToken });
    const r = await get(handler, '/api/landing-pages', 'tok-alice');
    expect(r.statusCode).toBe(503);
    expect(r.json).toEqual({ error: 'Not available', code: 'STORAGE_UNAVAILABLE' });
  });

  it('routes by redirect target as well as by public path', () => {
    expect(routeOf({ path: '/.netlify/functions/agent-read-api/library' })).toBe('/api/assets/library');
    expect(routeOf({ path: '/.netlify/functions/agent-read-api/campaigns' })).toBe('/api/outreach/campaigns');
    expect(routeOf({ rawUrl: 'https://x.app/api/landing-pages?x=1' })).toBe('/api/landing-pages');
  });
});

describe('agent-read-api: tenant isolation', () => {
  it('library returns only the caller\'s rows, whatever the query string says', async () => {
    const { handler, db } = make();
    const alice = await get(handler, '/api/assets/library', 'tok-alice', { uploaded_by: 'user_bob', clerk_user_id: 'user_bob', userId: 'user_bob' });
    expect(alice.json.assets.map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(db.calls.every((c) => c.query.includes('uploaded_by=eq.user_alice'))).toBe(true);
    const bob = await get(handler, '/api/assets/library', 'tok-bob');
    expect(bob.json.assets.map((a) => a.id)).toEqual(['b1']);
  });

  it('pages and campaigns are scoped to the caller', async () => {
    const { handler } = make();
    expect((await get(handler, '/api/landing-pages', 'tok-alice')).json.pages.map((p) => p.id).sort()).toEqual(['page-alice-1', 'page-alice-2']);
    expect((await get(handler, '/api/landing-pages', 'tok-bob')).json.pages.map((p) => p.id)).toEqual(['page-bob-1']);
    expect((await get(handler, '/api/outreach/campaigns', 'tok-alice')).json.campaigns.map((c) => c.id)).toEqual(['camp-alice-1']);
    expect((await get(handler, '/api/outreach/campaigns', 'tok-bob')).json.campaigns.map((c) => c.id)).toEqual(['camp-bob-1']);
  });

  it('a user id with query-syntax characters cannot widen the filter', async () => {
    const odd = { userId: 'x&clerk_user_id=neq.zzz', claims: { fea: 'u:smartvideo_full_access' } };
    const db = fakeDb({ landing_pages: PAGES });
    const handler = withAuth(createHandler({ fetchImpl: db.fetchImpl, env: ENV }), { verifyToken: async () => odd });
    const r = await get(handler, '/api/landing-pages', 'any');
    expect(r.json.pages).toEqual([]);
    expect(db.calls[0].query).toContain('clerk_user_id=eq.x%26clerk_user_id%3Dneq.zzz');
  });
});

describe('agent-read-api: shape parity with the OpenHiggsBolt routes', () => {
  it('library: { assets: [{ id, kind, source, name, url, created_at }] }, kind filter, public https only, no pdf', async () => {
    const { handler } = make();
    const all = await get(handler, '/api/assets/library', 'tok-alice');
    expect(all.statusCode).toBe(200);
    expect(Object.keys(all.json)).toEqual(['assets']);
    expect(all.json.assets[0]).toEqual({ id: 'a2', kind: 'video', source: 'result', name: 'clip.mp4', url: 'https://cdn.example.com/clip.mp4', created_at: '2026-12-02T00:00:00Z' });
    expect(all.json.assets[1].source).toBe('upload');
    expect(all.json.assets.map((a) => a.id)).not.toContain('a3'); // pdf
    expect(all.json.assets.map((a) => a.id)).not.toContain('a4'); // private address dropped
    expect(all.json.assets.map((a) => a.id)).not.toContain('a5'); // http dropped
    const images = await get(handler, '/api/assets/library', 'tok-alice', { kind: 'image' });
    expect(images.json.assets.map((a) => a.id)).toEqual(['a1']);
    const bad = await get(handler, '/api/assets/library', 'tok-alice', { kind: 'gif' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json).toEqual({ error: 'Unknown kind', code: 'BAD_KIND' });
  });

  it('library limit: default 60, clamped to 1..200', async () => {
    const { handler, db } = make();
    await get(handler, '/api/assets/library', 'tok-alice');
    await get(handler, '/api/assets/library', 'tok-alice', { limit: '9999' });
    await get(handler, '/api/assets/library', 'tok-alice', { limit: '-5' });
    expect(db.calls.map((c) => new URLSearchParams(c.query).get('limit'))).toEqual(['60', '200', '1']);
  });

  it('pages: { pages } with the columns the tool reads, no config or source, non-public video dropped', async () => {
    const { handler } = make();
    const r = await get(handler, '/api/landing-pages', 'tok-alice');
    expect(Object.keys(r.json)).toEqual(['pages']);
    const p = r.json.pages.find((x) => x.id === 'page-alice-1');
    expect(Object.keys(p).sort()).toEqual(['created_at', 'duration', 'id', 'poster_url', 'published', 'title', 'updated_at', 'video_url', 'view_count']);
    expect(p).toMatchObject({ title: 'Alice page', video_url: 'https://cdn.example.com/v.mp4', published: true, view_count: 4 });
    expect(JSON.stringify(r.json)).not.toMatch(/config|secret/);
    expect(r.json.pages.find((x) => x.id === 'page-alice-2').video_url).toBeNull();
  });

  it('campaigns: { campaigns } with name, subject and a recipient count, and no recipient or message data', async () => {
    const { handler } = make();
    const r = await get(handler, '/api/outreach/campaigns', 'tok-alice');
    expect(Object.keys(r.json)).toEqual(['campaigns']);
    expect(r.json.campaigns).toEqual([{ id: 'camp-alice-1', name: 'Q1 outreach', video_url: null, subject: '', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z', recipient_count: 42 }]);
    expect(JSON.stringify(r.json)).not.toMatch(/email|contact|landing|hi"|x\.example/i);
  });

  it('is read only: every database call is a GET and the three routes never send a body', async () => {
    const methods = [];
    const handler = withAuth(createHandler({ fetchImpl: async (u, init = {}) => { methods.push([init.method || 'GET', init.body]); return { ok: true, status: 200, text: async () => '[]' }; }, env: ENV }), { verifyToken });
    for (const r of ROUTES) await get(handler, r, 'tok-alice');
    expect(methods.length).toBe(3);
    expect(methods.every(([m, b]) => m === 'GET' && b === undefined)).toBe(true);
  });
});
