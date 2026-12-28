import { describe, it, expect } from 'vitest';
import { mergeLibrary, createLibrarySync } from '../enhance/librarySync.js';
import { createLibraryStore, makeSavedSection, makeSavedTemplate } from '../enhance/library.js';
import { createKitStore, makeSavedKit } from '../enhance/brandKits.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m }; };
const data = { content: [{ type: 'TextBlock', props: { id: 'a', title: 'Hello', text: 'x' } }], root: { props: {} }, zones: {} };
const sec = (name, at, id) => makeSavedSection({ data, index: 0, name, now: at, idGen: () => id || `sec_${name.replace(/\W/g, '')}` }).section;
const tpl = (name, at, id) => makeSavedTemplate({ config: { template: 'clean', puck: data }, name, now: at, idGen: () => id || `tpl_${name.replace(/\W/g, '')}` }).template;
const kit = (name, at, id) => makeSavedKit({ kit: { colors: ['#b91c1c'], fonts: [], logoUrl: '', tagline: '' }, name, now: at, idGen: () => id || `kit_${name.replace(/\W/g, '')}` }).kit;
const T = (d) => Date.UTC(2026, 5, d);
const empty = () => ({ section: [], template: [], brand_kit: [] });

describe('mergeLibrary', () => {
  it('brings in what only the server has and sends what only this device has', () => {
    const m = mergeLibrary({ local: { ...empty(), section: [sec('Local', T(1))] }, remote: { ...empty(), section: [sec('Remote', T(2))] } });
    expect(m.merged.section.map((s) => s.name)).toEqual(['Remote', 'Local']);
    expect(m.toPush.section.map((s) => s.name)).toEqual(['Local']);
  });
  it('by id, the newer save wins; a tie keeps this device\'s; an older local copy is replaced, not sent', () => {
    const a = sec('Hero', T(1), 'sec_1'); const b = { ...sec('Hero', T(5), 'sec_1'), version: 2 };
    expect(mergeLibrary({ local: { ...empty(), section: [a] }, remote: { ...empty(), section: [b] } }).merged.section[0].version).toBe(2);
    const m2 = mergeLibrary({ local: { ...empty(), section: [b] }, remote: { ...empty(), section: [a] } });
    expect(m2.merged.section[0].version).toBe(2); expect(m2.toPush.section).toHaveLength(1);
  });
  it('two items with the same name are one: the newer wins and the older one on the server is deleted', () => {
    const m = mergeLibrary({ local: { ...empty(), template: [tpl('Spring', T(9), 'tpl_local')] }, remote: { ...empty(), template: [tpl('spring', T(3), 'tpl_remote')] } });
    expect(m.merged.template.map((t) => t.id)).toEqual(['tpl_local']);
    expect(m.toDelete.template).toEqual(['tpl_remote']);
  });
  it('an item that was on the server at the last sync and is gone now was deleted elsewhere: it is not sent back', () => {
    const m = mergeLibrary({ local: { ...empty(), brand_kit: [kit('Joe', T(1), 'kit_1')] }, remote: empty(), synced: { section: [], template: [], brand_kit: ['kit_1'] } });
    expect(m.merged.brand_kit).toEqual([]); expect(m.toPush.brand_kit).toEqual([]); expect(m.deletedElsewhere.brand_kit).toEqual(['kit_1']);
  });
  it('an unconfirmed local delete stays deleted and is retried on the server', () => {
    const m = mergeLibrary({ local: empty(), remote: { ...empty(), section: [sec('Gone', T(1), 'sec_g')] }, deleted: [{ kind: 'section', id: 'sec_g' }] });
    expect(m.merged.section).toEqual([]); expect(m.toDelete.section).toEqual(['sec_g']);
  });
  it('keeps each kind to its limit', () => {
    const many = Array.from({ length: 25 }, (_, i) => kit(`K${i}`, T(1) + i, `kit_${i}`));
    expect(mergeLibrary({ local: empty(), remote: { ...empty(), brand_kit: many } }).merged.brand_kit).toHaveLength(20);
  });
});

/** A tiny in-memory stand-in for the `library` action of netlify/functions/landing-pages-server.js (owner fixed). */
function fakeServer(initial = { sections: [], templates: [], kits: [] }, mode = {}) {
  const store = { section: [...initial.sections], template: [...initial.templates], brand_kit: [...initial.kits], calls: [] };
  const reply = (status, body) => ({ status, json: async () => body });
  const fetchImpl = async (url, init = {}) => {
    const b = JSON.parse(init.body || '{}'); store.calls.push(b.op);
    if (mode.throws) throw new Error('offline');
    if (mode.status) return reply(mode.status, { ok: false, error: { code: 'X', message: 'no' } });
    if (b.action !== 'library') return reply(400, { ok: false });
    if (b.op === 'list') return reply(200, { ok: true, sections: store.section, templates: store.template, kits: store.brand_kit });
    if (b.op === 'save') { const list = store[b.kind]; const i = list.findIndex((x) => x.id === b.item.id); if (i >= 0) list[i] = b.item; else list.push(b.item); return reply(200, { ok: true }); }
    store[b.kind] = store[b.kind].filter((x) => x.id !== b.id); return reply(200, { ok: true });
  };
  return { store, fetchImpl };
}
const device = (owner, server, storage = mem()) => {
  const stores = { library: createLibraryStore(storage, owner), kits: createKitStore(storage, owner) };
  return { storage, stores, sync: createLibrarySync({ ownerId: owner, storage, stores, fetchImpl: server.fetchImpl, getToken: async () => 'tok' }) };
};

describe('createLibrarySync', () => {
  it('a section, template and kit saved on one device appear on another after a pass', async () => {
    const server = fakeServer();
    const A = device('owner_a', server);
    A.stores.library.saveSection(sec('Pricing', T(1))); A.stores.library.saveTemplate(tpl('Spring', T(1))); A.stores.kits.save(kit('Joe', T(1)));
    expect((await A.sync.pull()).state).toBe('synced');
    expect(server.store.section).toHaveLength(1); expect(server.store.template).toHaveLength(1); expect(server.store.brand_kit).toHaveLength(1);
    const B = device('owner_a', server);
    const r = await B.sync.pull();
    expect(r.changed).toBe(true);
    expect(B.stores.library.read().sections.map((s) => s.name)).toEqual(['Pricing']);
    expect(B.stores.library.read().templates.map((s) => s.name)).toEqual(['Spring']);
    expect(B.stores.kits.read().map((s) => s.name)).toEqual(['Joe']);
  });
  it('a delete on one device removes it on the other and is not resurrected by a stale device', async () => {
    const server = fakeServer();
    const A = device('owner_a', server); const B = device('owner_a', server);
    A.stores.library.saveSection(sec('Pricing', T(1))); await A.sync.pull(); await B.sync.pull();
    expect(B.stores.library.read().sections).toHaveLength(1);
    const id = A.stores.library.read().sections[0].id;
    A.stores.library.removeSection(id); await A.sync.remove('section', id);
    expect(server.store.section).toHaveLength(0);
    await B.sync.pull();
    expect(B.stores.library.read().sections).toHaveLength(0);
    expect(server.store.section).toHaveLength(0);
  });
  it('a delete that could not reach the server is remembered and retried, so the item does not come back', async () => {
    const server = fakeServer();
    const A = device('owner_a', server);
    A.stores.library.saveSection(sec('Pricing', T(1))); await A.sync.pull();
    const id = A.stores.library.read().sections[0].id;
    const down = createLibrarySync({ ownerId: 'owner_a', storage: A.storage, stores: A.stores, fetchImpl: fakeServer(undefined, { throws: true }).fetchImpl, getToken: async () => 'tok' });
    A.stores.library.removeSection(id); expect((await down.remove('section', id)).state).toBe('offline');
    expect(A.sync.readState().deleted).toEqual([{ kind: 'section', id }]);
    await A.sync.pull();
    expect(server.store.section).toHaveLength(0);
    expect(A.stores.library.read().sections).toHaveLength(0);
    expect(A.sync.readState().deleted).toEqual([]);
  });
  it('signed out, route missing or table not set up leaves the browser copy exactly as it is', async () => {
    // 401: the function answered "sign in"; 404 / 503 (function not deployed, library table missing): treated as not reachable
    for (const [status, state] of [[401, 'unavailable'], [404, 'offline'], [503, 'offline']]) {
      const A = device('owner_a', fakeServer(undefined, { status }));
      A.stores.library.saveSection(sec('Keep me', T(1)));
      const r = await A.sync.pull();
      expect(r).toEqual({ state, changed: false });
      expect(A.stores.library.read().sections.map((s) => s.name)).toEqual(['Keep me']);
      expect((await A.sync.push('section', A.stores.library.read().sections[0])).state).toBe(state);
    }
    const net = device('owner_a', fakeServer(undefined, { throws: true }));
    expect((await net.sync.pull()).state).toBe('offline');
  });
  it('with no sign-in token nothing is sent', async () => {
    const server = fakeServer();
    const storage = mem();
    const stores = { library: createLibraryStore(storage, 'o'), kits: createKitStore(storage, 'o') };
    const sync = createLibrarySync({ ownerId: 'o', storage, stores, fetchImpl: server.fetchImpl, getToken: async () => null });
    expect((await sync.pull()).state).toBe('unavailable');
    expect(server.store.calls).toEqual([]);
  });
  it('each owner has their own state and nothing of another owner is merged in', async () => {
    const a = fakeServer(); const b = fakeServer();
    const A = device('owner_a', a); A.stores.library.saveSection(sec('A only', T(1))); await A.sync.pull();
    const B = device('owner_b', b); await B.sync.pull();
    expect(B.stores.library.read().sections).toEqual([]);
    expect(A.sync.key).not.toBe(B.sync.key);
  });
  it('items that arrive from the server are re-cleaned before they are stored here', async () => {
    const bad = { ...sec('Bad', T(1), 'sec_bad'), item: { type: 'TextBlock', props: { title: 'T', webhookUrl: 'https://x.test/h', link: 'https://a.test/?token=zzz' } } };
    const server = fakeServer({ sections: [bad], templates: [{ id: 'junk' }], kits: [null] });
    const A = device('owner_a', server); await A.sync.pull();
    expect(JSON.stringify(A.stores.library.read())).not.toMatch(/webhook|token=zzz/);
    expect(A.stores.library.read().templates).toEqual([]);
  });
});
