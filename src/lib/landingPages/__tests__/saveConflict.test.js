import { describe, it, expect, vi } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { handle, savePage } from '../../../../netlify/functions/landing-pages-server.js';
import { updatePage } from '../client.js';
import { pageVersion } from '../pageVersion.js';

const PID = 'Page12345A';
const page = (extra = {}) => ({ id: PID, clerk_user_id: 'user_a', published: false, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, config: { editor: { content: [{ type: 'Hero', props: { id: 'h', title: 'One' } }] }, theme: { a: 1 } }, go_live_at: null, expires_at: null, updated_at: '2026-12-24T10:00:00.000Z', ...extra });
const body = (r) => JSON.parse(r.body);
const reply = (status, b) => ({ ok: status < 400, status, json: async () => b });

describe('pageVersion', () => {
  it('is stable across key order and ignores the private profile, view counts and updated_at, but sees real edits', () => {
    const a = { title: 'T', config: { x: 1, y: { b: 2, a: 1 } } };
    expect(pageVersion(a)).toBe(pageVersion({ title: 'T', config: { y: { a: 1, b: 2 }, x: 1 } }));
    expect(pageVersion(a)).toBe(pageVersion({ ...a, view_count: 99, updated_at: 'later' }));
    expect(pageVersion({ ...a, config: { ...a.config, businessProfile: { revision: 3 }, imports: { a: 1 } } })).toBe(pageVersion(a));
    expect(pageVersion({ ...a, title: 'U' })).not.toBe(pageVersion(a));
    expect(pageVersion({ ...a, config: { ...a.config, x: 2 } })).not.toBe(pageVersion(a));
    expect(pageVersion({ title: 'T', config: { n: { businessProfile: 1 } } })).not.toBe(pageVersion({ title: 'T', config: { n: {} } }));   // only the top-level keys are private
  });
});

describe('save action: stale save is refused', () => {
  it('saves when the version matches, and returns the new version', async () => {
    const db = fakeDb({ tables: { landing_pages: [page()] } });
    const v0 = pageVersion(page());
    const r = await handle({ action: 'save', pageId: PID, patch: { title: 'Mine' }, expectedVersion: v0 }, { db, userId: 'user_a' });
    expect(r.statusCode).toBe(200);
    expect(body(r).page.title).toBe('Mine');
    expect(body(r).version).toBe(pageVersion(body(r).page)); expect(body(r).version).not.toBe(v0);
  });
  it('refuses with 409 STALE_PAGE and a clear message when the stored page changed after it was opened; nothing is written', async () => {
    const db = fakeDb({ tables: { landing_pages: [page()] } });
    const opened = pageVersion(page());
    await handle({ action: 'save', pageId: PID, patch: { title: 'Other tab' }, expectedVersion: opened }, { db, userId: 'user_a' });   // another tab saved first
    const r = await handle({ action: 'save', pageId: PID, patch: { title: 'My older copy' }, expectedVersion: opened }, { db, userId: 'user_a' });
    expect(r.statusCode).toBe(409);
    expect(body(r).error.code).toBe('STALE_PAGE');
    expect(body(r).error.message).toMatch(/changed somewhere else/);
    expect(body(r).error.version).toMatch(/^pv1-/);
    const after = await handle({ action: 'save', pageId: PID, patch: { published: false }, expectedVersion: body(r).error.version }, { db, userId: 'user_a' });
    expect(body(after).page.title).toBe('Other tab');   // the refused save wrote nothing
  });
  it('overwrite:true replaces the newer version on purpose; a save with no version keeps working (older callers)', async () => {
    const db = fakeDb({ tables: { landing_pages: [page({ title: 'Newer' })] } });
    const stale = pageVersion(page());
    expect((await handle({ action: 'save', pageId: PID, patch: { title: 'Mine' }, expectedVersion: stale, overwrite: true }, { db, userId: 'user_a' })).statusCode).toBe(200);
    expect((await handle({ action: 'save', pageId: PID, patch: { title: 'Plain' } }, { db, userId: 'user_a' })).statusCode).toBe(200);
  });
  it('a view-count bump (updated_at moves) is not a conflict', async () => {
    const db = fakeDb({ tables: { landing_pages: [page({ updated_at: '2026-12-24T11:59:59.000Z', view_count: 500 })] } });
    expect((await handle({ action: 'save', pageId: PID, patch: { title: 'Mine' }, expectedVersion: pageVersion(page()) }, { db, userId: 'user_a' })).statusCode).toBe(200);
  });
  it('a save of only the publish flag is not blocked by the check; another owner still gets 404', async () => {
    const db = fakeDb({ tables: { landing_pages: [page({ title: 'Newer' })] } });
    await expect(savePage(db, 'user_a', PID, { published: false }, { expectedVersion: 'pv1-old' })).resolves.toBeTruthy();
    await expect(savePage(db, 'user_b', PID, { title: 'x' }, { expectedVersion: 'pv1-old' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('editor client: conflict', () => {
  const makeClient = (stored) => {
    const seen = { updates: [] };
    const q = {
      update: (r) => { seen.updates.push(r); return q; }, select: () => q, eq: () => q,
      single: async () => ({ data: seen.updates.length ? { ...stored, ...seen.updates.at(-1) } : stored, error: null }),
      in: async () => ({ data: [], error: null }),
    };
    return { seen, client: { from: () => q } };
  };
  const token = async () => 'tok';
  it('sends expectedVersion / overwrite to the function and throws STALE_PAGE with the stored version', async () => {
    const { client, seen } = makeClient({ id: 'p1', title: 'T', config: {} });
    const fetchImpl = vi.fn(async () => reply(409, { ok: false, error: { code: 'STALE_PAGE', message: 'This page was changed somewhere else', version: 'pv1-abc' } }));
    await expect(updatePage(client, 'p1', { title: 'T2' }, { getToken: token, fetchImpl, expectedVersion: 'pv1-old' })).rejects.toMatchObject({ code: 'STALE_PAGE', status: 409, version: 'pv1-abc', message: expect.stringMatching(/changed somewhere else/) });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toMatchObject({ action: 'save', expectedVersion: 'pv1-old' });
    expect(seen.updates).toEqual([]);   // a refusal is final: no direct write behind it
    const ok = vi.fn(async () => reply(200, { ok: true, page: { id: 'p1' } }));
    await updatePage(client, 'p1', { title: 'T2' }, { getToken: token, fetchImpl: ok, expectedVersion: 'pv1-old', overwrite: true });
    expect(JSON.parse(ok.mock.calls[0][1].body)).toMatchObject({ overwrite: true });
  });
  it('the direct path (function unreachable) checks the stored title and config first and writes nothing when stale', async () => {
    const stored = { id: 'p1', title: 'Changed elsewhere', config: { a: 1 } };
    const { client, seen } = makeClient(stored);
    const offline = async () => { throw new Error('offline'); };
    await expect(updatePage(client, 'p1', { title: 'Mine' }, { getToken: token, fetchImpl: offline, expectedVersion: pageVersion({ title: 'T', config: { a: 1 } }) })).rejects.toMatchObject({ code: 'STALE_PAGE', status: 409 });
    expect(seen.updates).toEqual([]);
    await updatePage(client, 'p1', { title: 'Mine' }, { getToken: token, fetchImpl: offline, expectedVersion: pageVersion(stored) });
    expect(seen.updates).toEqual([{ title: 'Mine' }]);
    await updatePage(client, 'p1', { title: 'Forced' }, { getToken: token, fetchImpl: offline, expectedVersion: 'pv1-old', overwrite: true });
    expect(seen.updates.at(-1)).toEqual({ title: 'Forced' });
  });
});
