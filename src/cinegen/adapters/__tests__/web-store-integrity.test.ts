// @vitest-environment jsdom
// SEC-004: a saved project carries a SHA-256 checksum, checked on every read. A project whose stored text was changed is refused, not opened.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { webcrypto } from 'node:crypto';
import { ProjectStore, sha256Hex } from '../web-store';

if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });

const rawKv = (fn: (s: IDBObjectStore) => IDBRequest) => new Promise<unknown>((resolve, reject) => {
  const open = indexedDB.open('remix-cinegen-web', 1);
  open.onsuccess = () => { const db = open.result; const tx = db.transaction('kv', 'readwrite'); const req = fn(tx.objectStore('kv')); tx.oncomplete = () => { db.close(); resolve(req.result); }; tx.onerror = () => reject(tx.error); };
  open.onerror = () => reject(open.error);
});

describe('saved project integrity', () => {
  it('writes a checksum of the exact stored text and opens the project', async () => {
    const store = new ProjectStore();
    const p = await store.create('Checked project');
    const key = `projects/${p.project.id}/project.json`;
    const text = (await rawKv((s) => s.get(key))) as string;
    expect(await rawKv((s) => s.get(`${key}.sha256`))).toBe(await sha256Hex(text));
    expect((await store.load(p.project.id)).project.name).toBe('Checked project');
    await store.save(p.project.id, { ...p, project: { ...p.project, name: 'Renamed' } });
    expect((await store.load(p.project.id)).project.name).toBe('Renamed');
    expect(await rawKv((s) => s.get(`${key}.sha256`))).toBe(await sha256Hex((await rawKv((s) => s.get(key))) as string));
  });

  it('refuses a project whose stored text was changed, and does not save over it', async () => {
    const store = new ProjectStore();
    const p = await store.create('Tampered');
    const key = `projects/${p.project.id}/project.json`;
    const text = (await rawKv((s) => s.get(key))) as string;
    await rawKv((s) => s.put(text.replace('Tampered', 'Tampered by hand'), key));
    await expect(store.load(p.project.id)).rejects.toMatchObject({ code: 'PROJECT_INTEGRITY', status: 422 });
    await expect(store.save(p.project.id, p)).rejects.toMatchObject({ code: 'PROJECT_INTEGRITY' });
  });

  it('opens a project saved before checksums existed and adds the checksum on the next save', async () => {
    const store = new ProjectStore();
    const p = await store.create('Legacy');
    const key = `projects/${p.project.id}/project.json`;
    await rawKv((s) => s.delete(`${key}.sha256`));
    expect((await store.load(p.project.id)).project.name).toBe('Legacy');
    await store.save(p.project.id, p);
    expect(typeof (await rawKv((s) => s.get(`${key}.sha256`)))).toBe('string');
  });

  it('deleting a project removes its checksum', async () => {
    const store = new ProjectStore();
    const p = await store.create('Gone');
    const key = `projects/${p.project.id}/project.json`;
    await store.delete(p.project.id);
    expect(await rawKv((s) => s.get(`${key}.sha256`))).toBeUndefined();
  });
});
