import { describe, it, expect } from 'vitest';
import { HttpError } from '../server/errors.js';
import { listLibrary, saveLibraryItem, removeLibraryItem, cleanItem, KIND_LIMITS } from '../server/library.js';
import { makeSavedSection, makeSavedTemplate } from '../enhance/library.js';
import { makeSavedKit } from '../enhance/brandKits.js';

/** In-memory stand-in for the supabase-js query builder (select/upsert/delete with eq, in, order, limit; composite onConflict). */
function fakeDb(opts = {}) {
  const tables = { landing_page_library_items: [] };
  const builder = (name) => {
    let op = 'select'; let payload = null; let lim = Infinity; let ord = null; let key = null;
    const filters = [];
    const run = () => {
      if (opts.missing) return { data: null, error: { code: '42P01', message: `relation "public.${name}" does not exist` } };
      if (opts.fullFor !== undefined && op === 'upsert' && tables[name].filter((r) => r.clerk_user_id === payload.clerk_user_id && r.kind === payload.kind).length >= opts.fullFor) return { data: null, error: { code: '54000', message: 'limit' } };
      const match = (r) => filters.every(([k, v, kind]) => (kind === 'in' ? v.includes(r[k]) : r[k] === v));
      let out = tables[name].filter(match);
      if (op === 'upsert') {
        const keys = key.split(',');
        const ex = tables[name].find((r) => keys.every((k) => r[k] === payload[k]));
        if (ex) Object.assign(ex, payload); else tables[name].push({ ...payload });
        out = [payload];
      }
      if (op === 'delete') { tables[name] = tables[name].filter((r) => !out.includes(r)); out = []; }
      if (ord) out = [...out].sort((a, b) => (String(a[ord.k]) < String(b[ord.k]) ? 1 : -1) * (ord.asc ? -1 : 1));
      return { data: out.slice(0, lim), error: null };
    };
    const api = {
      select: () => api, limit: (n) => { lim = n; return api; }, order: (k, o) => { ord = { k, asc: o?.ascending !== false }; return api; },
      upsert: (p, o) => { op = 'upsert'; payload = p; key = o?.onConflict; return api; }, delete: () => { op = 'delete'; return api; },
      eq: (k, v) => { filters.push([k, v, 'eq']); return api; }, in: (k, v) => { filters.push([k, v, 'in']); return api; },
      then: (res, rej) => Promise.resolve(run()).then(res, rej),
    };
    return api;
  };
  return { tables, from: (n) => { if (!tables[n]) tables[n] = []; return builder(n); } };
}
const rejects = async (p, status, code) => { try { await p; } catch (e) { expect(e).toBeInstanceOf(HttpError); expect(e.status).toBe(status); if (code) expect(e.code).toBe(code); return; } throw new Error('expected to reject'); };

const data = { content: [{ type: 'TextBlock', props: { id: 'a', title: 'Hello', text: 'x', apiKey: 'sk-secret' } }], root: { props: {} }, zones: {} };
const section = (name, now = Date.UTC(2026, 5, 1)) => makeSavedSection({ data, index: 0, name, now, idGen: () => `sec_${name.replace(/\W/g, '')}` }).section;
const template = (name, now = Date.UTC(2026, 5, 1)) => makeSavedTemplate({ config: { template: 'clean', puck: data, publish: { slug: 'mine' }, video_url: 'https://v.test/a.mp4' }, name, now, idGen: () => `tpl_${name.replace(/\W/g, '')}` }).template;
const kit = (name, now = Date.UTC(2026, 5, 1)) => makeSavedKit({ kit: { colors: ['#b91c1c'], fonts: ['Inter'], logoUrl: 'https://cdn.test/l.png', tagline: 'hi' }, name, now, idGen: () => `kit_${name.replace(/\W/g, '')}` }).kit;

describe('server library (VP-038, VP-039, VP-031)', () => {
  it('stores each kind for the owner and lists them back, newest first, split by kind', async () => {
    const db = fakeDb();
    await saveLibraryItem(db, 'user_a', 'section', section('Pricing', Date.UTC(2026, 5, 1)));
    await saveLibraryItem(db, 'user_a', 'section', section('Hero', Date.UTC(2026, 5, 2)));
    await saveLibraryItem(db, 'user_a', 'template', template('Spring'));
    await saveLibraryItem(db, 'user_a', 'brand_kit', kit('Joe'));
    const lib = await listLibrary(db, 'user_a');
    expect(lib.sections.map((s) => s.name)).toEqual(['Hero', 'Pricing']);
    expect(lib.templates.map((s) => s.name)).toEqual(['Spring']);
    expect(lib.kits.map((s) => s.name)).toEqual(['Joe']);
    expect(db.tables.landing_page_library_items.every((r) => r.clerk_user_id === 'user_a')).toBe(true);
  });
  it('never lists or deletes another owner\'s items', async () => {
    const db = fakeDb();
    await saveLibraryItem(db, 'user_a', 'section', section('Mine'));
    expect((await listLibrary(db, 'user_b')).sections).toEqual([]);
    await removeLibraryItem(db, 'user_b', 'section', 'sec_Mine');
    expect((await listLibrary(db, 'user_a')).sections).toHaveLength(1);
    await removeLibraryItem(db, 'user_a', 'section', 'sec_Mine');
    expect((await listLibrary(db, 'user_a')).sections).toHaveLength(0);
  });
  it('the same id again replaces it; the same name under another id replaces that item (one per name)', async () => {
    const db = fakeDb();
    await saveLibraryItem(db, 'user_a', 'template', template('Spring', Date.UTC(2026, 5, 1)));
    await saveLibraryItem(db, 'user_a', 'template', { ...template('Spring', Date.UTC(2026, 5, 2)), version: 2 });
    expect(db.tables.landing_page_library_items).toHaveLength(1);
    const other = { ...template('spring', Date.UTC(2026, 5, 3)), id: 'tpl_other' };
    const out = await saveLibraryItem(db, 'user_a', 'template', other);
    expect(out.replaced).toBe(1);
    expect(db.tables.landing_page_library_items.map((r) => r.item_id)).toEqual(['tpl_other']);
  });
  it('re-cleans what the browser sends: credential-like settings are removed, unknown fields dropped, nothing else is kept', async () => {
    const db = fakeDb();
    const dirty = { ...section('Dirty'), evil: '<script>', item: { type: 'TextBlock', props: { title: 'T', webhookUrl: 'https://x.test/h', link: 'https://a.test/?token=abc', note: 'ok' } } };
    await saveLibraryItem(db, 'user_a', 'section', dirty);
    const stored = db.tables.landing_page_library_items[0].data;
    expect(stored.evil).toBeUndefined();
    expect(JSON.stringify(stored)).not.toMatch(/webhook|token=abc|sk-secret/);
    expect(stored.item.props.note).toBe('ok');
  });
  it('refuses bad kinds, bad ids and items that are not valid', async () => {
    const db = fakeDb();
    await rejects(saveLibraryItem(db, 'user_a', 'page', section('x')), 400, 'BAD_KIND');
    await rejects(saveLibraryItem(db, 'user_a', 'section', { id: 'a b', item: {} }), 400, 'BAD_ITEM');
    await rejects(saveLibraryItem(db, 'user_a', 'template', { id: 'tpl_1', config: {} }), 400, 'BAD_ITEM');
    await rejects(removeLibraryItem(db, 'user_a', 'section', '../x'), 400, 'BAD_ITEM');
    expect(cleanItem('brand_kit', null)).toBeNull();
    expect(db.tables.landing_page_library_items).toHaveLength(0);
  });
  it('keeps to the per-kind limits and answers 409 when the owner is full', async () => {
    const db = fakeDb();
    for (let i = 0; i < KIND_LIMITS.brand_kit; i += 1) await saveLibraryItem(db, 'user_a', 'brand_kit', kit(`Kit ${i}`));
    await rejects(saveLibraryItem(db, 'user_a', 'brand_kit', kit('One more')), 409, 'LIBRARY_FULL');
    await saveLibraryItem(db, 'user_a', 'brand_kit', { ...kit('Kit 3'), version: 5 }); // replacing is always allowed
    await saveLibraryItem(db, 'user_b', 'brand_kit', kit('Other owner'));             // another owner has their own room
    expect(db.tables.landing_page_library_items.filter((r) => r.clerk_user_id === 'user_a')).toHaveLength(KIND_LIMITS.brand_kit);
  });
  it('maps the database backstop (54000) to 409 and a missing table to 503 LIBRARY_UNAVAILABLE', async () => {
    const full = fakeDb({ fullFor: 0 });
    await rejects(saveLibraryItem(full, 'user_a', 'section', section('Over')), 409, 'LIBRARY_FULL');
    const missing = fakeDb({ missing: true });
    await rejects(listLibrary(missing, 'user_a'), 503, 'LIBRARY_UNAVAILABLE');
    await rejects(saveLibraryItem(missing, 'user_a', 'section', section('x')), 503, 'LIBRARY_UNAVAILABLE');
    await rejects(removeLibraryItem(missing, 'user_a', 'section', 'sec_x'), 503, 'LIBRARY_UNAVAILABLE');
  });
});
