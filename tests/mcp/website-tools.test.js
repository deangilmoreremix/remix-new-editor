// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createWebsiteStudio, WEBSITE_ACTIONS } from '../../netlify/functions/_shared/mcpWebsite.js';
import { classifyRequest } from '../../netlify/functions/mcp-gateway.js';
import { customTools } from '../../mcp/tools.js';
import { humanOnlyViolations } from '../../packages/studio-mcp-core/src/governor.js';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const tables = () => ({
  wb_profiles: [{ id: 'auth-a', clerk_user_id: 'u_a', suspended: false }, { id: 'auth-b', clerk_user_id: 'u_b', suspended: false }, { id: 'auth-s', clerk_user_id: 'u_s', suspended: true }],
  wb_projects: [
    { id: P1, user_id: 'auth-a', title: 'Mine', files: { 'index.html': '<h1>hi</h1>' }, preview_url: null, cf_pages_project_name: null, starred: false, updated_at: '2026-01-01' },
    { id: P2, user_id: 'auth-b', title: 'Theirs', files: {}, preview_url: null, cf_pages_project_name: 'theirs', starred: false, updated_at: '2026-01-02' },
  ],
});
function fakeDb(data = tables()) {
  const updates = [];
  const from = (name) => {
    let rows = data[name]; let upd = null; let single = false;
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter((r) => r[k] === v); return q; },
      update: (patch) => { upd = patch; return q; },
      maybeSingle: () => { single = true; return q; },
      then: (res) => { if (upd) { rows.forEach((r) => Object.assign(r, upd)); updates.push({ name, upd, n: rows.length }); } res({ data: single ? (rows[0] || null) : rows, error: null }); },
    };
    return q;
  };
  return { from, updates };
}
const who = (id) => ({ userId: id, keys: {} });
const run = (db, body, w = who('u_a'), deployer) => createWebsiteStudio({ db, deployer })(body, w).then((r) => ({ ...r, json: JSON.parse(r.body) }));

describe('Website Builder studio', () => {
  it('lists only the key owner\'s sites', async () => {
    const r = await run(fakeDb(), { action: 'list' });
    expect(r.statusCode).toBe(200); expect(r.json.items.map((i) => i.id)).toEqual([P1]);
  });
  it('will not read or publish someone else\'s site', async () => {
    const db = fakeDb(); const deployer = vi.fn();
    expect((await run(db, { action: 'get', id: P2 })).statusCode).toBe(404);
    expect((await run(db, { action: 'deploy', id: P2, html: '<p>x</p>' }, who('u_a'), deployer)).statusCode).toBe(404);
    expect(deployer).not.toHaveBeenCalled();
  });
  it('refuses missing profile, suspended accounts, bad ids and byok tokens', async () => {
    expect((await run(fakeDb(), { action: 'list' }, who('u_nobody'))).statusCode).toBe(404);
    expect((await run(fakeDb(), { action: 'list' }, who('u_s'))).statusCode).toBe(403);
    expect((await run(fakeDb(), { action: 'get', id: 'x' })).statusCode).toBe(400);
    expect((await run(fakeDb(), { action: 'list' }, who('byok'))).statusCode).toBe(401);
    expect((await run(fakeDb(), { action: 'saveKeys' })).statusCode).toBe(400);
  });
  it('publishes with the owner\'s own Cloudflare credentials and records the site', async () => {
    const db = fakeDb(); const calls = [];
    const deployer = async () => ({ hasEncryptionSecret: () => true, getCloudflareCredentials: async (id) => { calls.push(id); return { accountId: 'a', token: 't' }; }, runCloudflareDeploy: async (inp, creds) => { calls.push(inp.projectId, creds.token); return { url: 'https://mine-1.pages.dev', siteId: 'mine-1' }; } });
    const r = await run(db, { action: 'deploy', id: P1, html: '<h1>hi</h1>' }, who('u_a'), deployer);
    expect(r.statusCode).toBe(200); expect(r.json.url).toBe('https://mine-1.pages.dev');
    expect(calls).toEqual(['auth-a', P1, 't']);
    expect(db.updates).toEqual([{ name: 'wb_projects', upd: { cf_pages_project_name: 'mine-1' }, n: 1 }]);
  });
  it('says so when Cloudflare is not connected, and caps the HTML', async () => {
    const deployer = async () => ({ hasEncryptionSecret: () => true, getCloudflareCredentials: async () => null, runCloudflareDeploy: vi.fn() });
    expect((await run(fakeDb(), { action: 'deploy', id: P1, html: '<p/>' }, who('u_a'), deployer)).statusCode).toBe(409);
    expect((await run(fakeDb(), { action: 'deploy', id: P1, html: 'x'.repeat(2_000_001) })).statusCode).toBe(400);
  });
});

describe('Website Builder risk and tool names', () => {
  it('deploy is a publish action (confirm and daily cap); an unlisted action is treated as destructive', () => {
    expect(WEBSITE_ACTIONS.deploy).toBe('publish');
    expect(classifyRequest('/studio/website', 'POST', { action: 'deploy' }).risk).toBe('publish');
    expect(classifyRequest('/studio/website', 'POST', { action: 'list' }).risk).toBe('read');
    expect(classifyRequest('/studio/website', 'POST', { action: 'provider_keys' }).risk).toBe('destructive');
  });
  it('no website tool matches a human-only pattern', () => {
    expect(humanOnlyViolations(customTools.map((t) => t.name).filter((n) => n.startsWith('website_')))).toEqual([]);
  });
});
