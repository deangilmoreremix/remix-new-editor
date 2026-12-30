import { describe, it, expect, beforeEach } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { handle, savePage, capabilities, privateEnforced, resetCapabilityCache } from '../../../../netlify/functions/landing-pages-server.js';
import { resetSlugColumnState, assertSlugAllowed, slugOfConfig, isMissingSlugColumn, isSlugConflict, slugKey } from '../server/slugs.js';
import { isLiveNow } from '../server/pages.js';
import { RESERVED_SLUGS } from '../enhance/publishing.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const migration = (name) => readFileSync(join(process.cwd(), 'supabase/migrations', name), 'utf8');

const PID = 'Page12345A';
const page = (extra = {}) => ({ id: PID, clerk_user_id: 'user_a', published: false, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null, ...extra });
const body = (r) => JSON.parse(r.body);

/** The fake db with the two failure modes of the slug column: not there yet (migration not applied) and name already held by another page. */
function slugDb({ pages = [page()], missing = false, taken = [], privateOn = false } = {}) {
  const db = fakeDb({ tables: { landing_pages: pages }, rpc: { landing_page_private_enforced: () => (privateOn ? { data: true, error: null } : { data: null, error: { code: '42883', message: 'function does not exist' } }) } });
  const errApi = (error) => { const a = { eq: () => a, select: () => a, single: async () => ({ data: null, error }), maybeSingle: async () => ({ data: null, error }), limit: () => a, then: (r, j) => Promise.resolve({ data: null, error }).then(r, j) }; return a; };
  const from = db.from;
  db.from = (name) => {
    const b = from(name);
    if (name !== 'landing_pages') return b;
    const upd = b.update; const sel = b.select;
    b.update = (p) => {
      if ('slug' in p && missing) return errApi({ code: '42703', message: 'column landing_pages.slug does not exist' });
      if (p.slug && taken.includes(p.slug)) return errApi({ code: '23505', message: 'duplicate key value violates unique constraint "landing_pages_slug_lower_uniq"' });
      return upd(p);
    };
    b.select = (cols) => (missing && /slug/.test(String(cols)) ? errApi({ code: '42703', message: 'column landing_pages.slug does not exist' }) : sel(cols));
    return b;
  };
  return db;
}

beforeEach(() => { resetSlugColumnState(); resetCapabilityCache(); });

describe('custom link names (VP-105), server side', () => {
  it('claims the name in the same save and returns it as page.slug', async () => {
    const db = slugDb();
    const out = await savePage(db, 'user_a', PID, { config: { publish: { slug: 'Joes-Pizza' } } });
    expect(db.tables.landing_pages[0].slug).toBe('joes-pizza');
    expect(out.slug).toBe('joes-pizza');
  });
  it('clearing the name releases it (slug set to null)', async () => {
    const db = slugDb({ pages: [page({ slug: 'joes-pizza' })] });
    const out = await savePage(db, 'user_a', PID, { config: { publish: { slug: '' } } });
    expect(db.tables.landing_pages[0].slug).toBeNull();
    expect(out.slug).toBeFalsy();
  });
  it('a taken name is a 409 SLUG_TAKEN and nothing else is saved', async () => {
    const db = slugDb({ taken: ['joes-pizza'] });
    await expect(savePage(db, 'user_a', PID, { title: 'New', config: { publish: { slug: 'joes-pizza' } } })).rejects.toMatchObject({ status: 409, code: 'SLUG_TAKEN' });
    expect(db.tables.landing_pages[0].title).toBe('T');
  });
  it('a name equal to another page id is taken (the page id is looked up first, so it could never be reached)', async () => {
    const db = slugDb({ pages: [page(), page({ id: 'abcdefgh12', clerk_user_id: 'user_b' })] });
    await expect(savePage(db, 'user_a', PID, { config: { publish: { slug: 'abcdefgh12' } } })).rejects.toMatchObject({ status: 409, code: 'SLUG_TAKEN' });
  });
  it('a reserved or malformed name is a 400 before anything is written', async () => {
    const db = slugDb();
    await expect(savePage(db, 'user_a', PID, { config: { publish: { slug: 'admin' } } })).rejects.toMatchObject({ status: 400, code: 'SLUG_RESERVED' });
    await expect(savePage(db, 'user_a', PID, { config: { publish: { slug: 'a b!' } } })).rejects.toMatchObject({ status: 400, code: 'BAD_SLUG' });
    expect(db.tables.landing_pages[0].slug).toBeUndefined();
  });
  it('before the migration is applied the save still works and the name stays in config only', async () => {
    const db = slugDb({ missing: true });
    const out = await savePage(db, 'user_a', PID, { title: 'Kept', config: { publish: { slug: 'joes-pizza' } } });
    expect(db.tables.landing_pages[0].title).toBe('Kept');
    expect(db.tables.landing_pages[0].config.publish.slug).toBe('joes-pizza');
    expect(out.slug).toBeUndefined();
  });
  it('a save that does not touch config leaves the claimed name alone', async () => {
    const db = slugDb({ pages: [page({ slug: 'joes-pizza' })] });
    const out = await savePage(db, 'user_a', PID, { title: 'Only the title' });
    expect(db.tables.landing_pages[0].slug).toBe('joes-pizza');
    expect(out.slug).toBe('joes-pizza');
  });
  it('helpers: reading config, error shapes, public key', () => {
    expect(slugOfConfig({ publish: { slug: 'Joes-Pizza' } })).toBe('joes-pizza');
    expect(slugOfConfig({ publish: { slug: 'x' } })).toBe('');
    expect(assertSlugAllowed('')).toBe('');
    expect(isMissingSlugColumn({ code: '42703', message: 'column slug does not exist' })).toBe(true);
    expect(isMissingSlugColumn({ code: '42703', message: 'column foo does not exist' })).toBe(false);
    expect(isSlugConflict({ code: '23505' })).toBe(true);
    expect(slugKey('Joes-Pizza')).toBe('joes-pizza');
    expect(slugKey('not valid!')).toBe('');
  });
  it('the migration carries exactly the app\'s reserved names', () => {
    const sql = migration('20261227000000_landing_page_slugs.sql');
    const m = /landing_pages_slug_not_reserved\s+check \(slug is null or slug <> all \(array\[([\s\S]*?)\]\)\)/.exec(sql);
    const inSql = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    expect(inSql.sort()).toEqual([...RESERVED_SLUGS].sort());
  });
});

describe('private pages (VP-111), server side', () => {
  it('is refused with 409 PRIVATE_UNAVAILABLE while the database does not hide private pages', async () => {
    const db = slugDb({ privateOn: false });
    await expect(savePage(db, 'user_a', PID, { config: { publish: { visibility: 'private' } } })).rejects.toMatchObject({ status: 409, code: 'PRIVATE_UNAVAILABLE' });
    expect(db.tables.landing_pages[0].config).toEqual({});
  });
  it('is saved once the database function reports the policy is applied', async () => {
    const db = slugDb({ privateOn: true });
    await savePage(db, 'user_a', PID, { config: { publish: { visibility: 'private' } } });
    expect(db.tables.landing_pages[0].config.publish.visibility).toBe('private');
  });
  it('a page that is already private can still be saved while the check fails (only NEW private choices are gated)', async () => {
    const db = slugDb({ pages: [page({ config: { publish: { visibility: 'private' } } })], privateOn: false });
    await expect(savePage(db, 'user_a', PID, { title: 'Renamed', config: { publish: { visibility: 'private' } } })).resolves.toBeTruthy();
  });
  it('unlisted and public never need the database update', async () => {
    const db = slugDb({ privateOn: false });
    await expect(savePage(db, 'user_a', PID, { config: { publish: { visibility: 'unlisted' } } })).resolves.toBeTruthy();
  });
  it('privateEnforced is false on any error and true only on a true answer', async () => {
    expect(await privateEnforced(slugDb({ privateOn: false }))).toBe(false);
    expect(await privateEnforced(slugDb({ privateOn: true }))).toBe(true);
    expect(await privateEnforced({ rpc: async () => { throw new Error('net'); } })).toBe(false);
  });
  it('a private page collects no public events or leads, even with the service role', () => {
    expect(isLiveNow({ published: true, config: { publish: { visibility: 'private' } } })).toBe(false);
    expect(isLiveNow({ published: true, config: { publish: { visibility: 'unlisted' } } })).toBe(true);
  });
  it('the migration refuses anonymous reads by rebuilding the public read policy', () => {
    const sql = migration('20261227010000_landing_pages_private_visibility.sql');
    expect(sql).toMatch(/create policy "Anyone reads published landing pages"/);
    expect(sql).toMatch(/not public\.landing_page_is_private\(config\)/);
    expect(sql).toMatch(/ROLLBACK/);
  });
});

describe('capabilities and account actions through the function', () => {
  it('reports which database updates are applied, and caches the answer', async () => {
    const db = slugDb({ missing: true, privateOn: false });
    expect(await capabilities(db)).toMatchObject({ slugs: false, private: false });
    const ok = slugDb({ privateOn: true });
    resetCapabilityCache();
    const c = await capabilities(ok);
    expect(c.slugs).toBe(true); expect(c.private).toBe(true);
    expect(await capabilities(slugDb({ missing: true }))).toBe(c); // cached for a minute
  });
  it('capabilities and library need a signed-in owner and no pageId', async () => {
    const db = slugDb();
    const r = await handle({ action: 'capabilities' }, { db, userId: null });
    expect(r.statusCode).toBe(401);
    const ok = await handle({ action: 'capabilities' }, { db, userId: 'user_a' });
    expect(ok.statusCode).toBe(200); expect(body(ok)).toMatchObject({ ok: true, slugs: true });
    const lib = await handle({ action: 'library', op: 'list' }, { db, userId: 'user_a' });
    expect(lib.statusCode).toBe(200); expect(body(lib)).toMatchObject({ ok: true, sections: [], templates: [], kits: [] });
    const bad = await handle({ action: 'library', op: 'nope' }, { db, userId: 'user_a' });
    expect(bad.statusCode).toBe(400);
    expect((await handle({ action: 'revoke' }, { db, userId: 'user_a' })).statusCode).toBe(400); // page actions still need a page id
  });
  it('library: 503 LIBRARY_UNAVAILABLE when the table is missing (the editor keeps this-browser storage)', async () => {
    const db = { from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: null, error: { code: '42P01', message: 'relation does not exist' } }) }; return q; } };
    const r = await handle({ action: 'library', op: 'list' }, { db, userId: 'user_a' });
    expect(r.statusCode).toBe(503); expect(body(r).error.code).toBe('LIBRARY_UNAVAILABLE');
  });
});
