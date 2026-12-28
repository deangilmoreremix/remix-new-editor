// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { clearStorageCaches, dbNameFor, deleteCustomerDatabase, getStorage, StorageError, storageStats, type StoredSession } from '../Storage';

const sess = (id: string, extra: Partial<StoredSession> = {}): StoredSession => ({ id, startedAt: Date.now(), mode: 'free', ...extra });

beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
afterEach(() => clearStorageCaches());

describe('SmartSales storage: isolation', () => {
  it('refuses an empty or blank customer id', () => {
    for (const bad of ['', '   ', undefined as unknown as string, null as unknown as string]) {
      expect(() => getStorage(bad)).toThrow(StorageError);
    }
    expect(() => dbNameFor('')).toThrow(/signed-in/);
  });

  it('namespaces the database by customer id', () => {
    expect(dbNameFor('user_A')).toBe('smartsales:user_A');
    expect(getStorage('user_A').dbName).toBe('smartsales:user_A');
  });

  it('customer A writes, customer B lists nothing; A still sees its data', async () => {
    const a = getStorage('user_A');
    await a.saveSession(sess('s1'));
    await a.saveTranscript('s1', [{ speaker: 'rep', text: 'secret pitch', startMs: 0, endMs: 1000 }]);
    await a.saveScore('s1', { overall: 80 });
    await a.saveLessonProgress('l01', { completed: true });
    await a.setSetting('voice', 'x');
    const b = getStorage('user_B');
    expect(await b.listSessions()).toEqual([]);
    expect(await b.getTranscript('s1')).toBeUndefined();
    expect(await b.getScore('s1')).toBeUndefined();
    expect(await b.allProgress()).toEqual({});
    expect(await b.getSetting('voice')).toBeUndefined();
    expect((await a.listSessions()).map((s) => s.id)).toEqual(['s1']);
  });

  it('switching customerId reopens a different database', async () => {
    const dbs = async () => (await indexedDB.databases()).map((d) => d.name).sort();
    await getStorage('user_A').saveSession(sess('s1'));
    expect(await dbs()).toEqual(['smartsales:user_A']);
    await getStorage('user_B').saveSession(sess('s2'));
    expect(await dbs()).toEqual(['smartsales:user_A', 'smartsales:user_B']);
    expect(getStorage('user_A')).not.toBe(getStorage('user_B'));
    expect(getStorage('user_A')).toBe(getStorage('user_A'));
  });

  it('sign-out clears in-memory caches and closes handles; data stays on disk', async () => {
    const a = getStorage('user_A');
    await a.saveSession(sess('s1'));
    expect((await a.getSession('s1'))?.id).toBe('s1');
    expect(storageStats.openHandles()).toBe(1);
    clearStorageCaches();
    expect(storageStats.openHandles()).toBe(0);
    await expect(a.getSession('s1')).rejects.toThrow(/closed on sign-out/);
    const again = getStorage('user_A');
    expect(again).not.toBe(a);
    expect((await again.getSession('s1'))?.id).toBe('s1');
  });

  it('refuses to import another customer\'s export', async () => {
    const a = getStorage('user_A');
    await a.saveSession(sess('s1'));
    const json = await a.exportJson();
    await expect(getStorage('user_B').importAll(json)).rejects.toMatchObject({ code: 'wrong-customer' });
    expect(await getStorage('user_B').listSessions()).toEqual([]);
  });
});

describe('SmartSales storage: data', () => {
  it('saves, lists newest first, gets and deletes a session with its attachments', async () => {
    const s = getStorage('u1');
    await s.saveSession(sess('old', { startedAt: 1000 }));
    await s.saveSession(sess('new', { startedAt: 2000 }));
    await s.saveTranscript('old', [{ speaker: 'rep', text: 'hi there', startMs: 0, endMs: 100 }]);
    await s.saveScore('old', { overall: 55 });
    await s.saveRecording('old', new Blob(['abc'], { type: 'audio/webm' }), { durationMs: 1000 });
    expect((await s.listSessions()).map((x) => x.id)).toEqual(['new', 'old']);
    expect((await s.getSession('old'))?.hasRecording).toBe(true);
    expect((await s.getRecording('old'))?.meta.size).toBe(3);
    await s.deleteSession('old');
    expect(await s.getSession('old')).toBeUndefined();
    expect(await s.getTranscript('old')).toBeUndefined();
    expect(await s.getScore('old')).toBeUndefined();
    expect(await s.getRecording('old')).toBeUndefined();
    expect((await s.listSessions()).map((x) => x.id)).toEqual(['new']);
  });

  it('stores lesson, quiz and exercise progress', async () => {
    const s = getStorage('u1');
    await s.saveLessonProgress('l01', { completed: true });
    await s.saveLessonProgress('l01', { exercise: { answer: 'I help dentists', savedAt: 1 } });
    await s.saveLessonProgress('l02', { quiz: { answer: 'x', correct: true, attempts: 1, bestCorrect: true, at: 2 } });
    const all = await s.allProgress();
    expect(all.l01).toMatchObject({ completed: true, exercise: { answer: 'I help dentists' } });
    expect(all.l02.quiz?.correct).toBe(true);
    await s.resetProgress();
    expect(await s.allProgress()).toEqual({});
  });

  it('clearAll empties everything', async () => {
    const s = getStorage('u1');
    await s.saveSession(sess('s1'));
    await s.setSetting('a', 1);
    await s.clearAll();
    expect(await s.listSessions()).toEqual([]);
    expect(await s.getSetting('a')).toBeUndefined();
  });

  it('exports and re-imports JSON including recordings', async () => {
    const s = getStorage('u1');
    await s.saveSession(sess('s1'));
    await s.saveTranscript('s1', [{ speaker: 'rep', text: 'hello world', startMs: 0, endMs: 10 }]);
    await s.saveRecording('s1', new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'audio/webm' }));
    const json = await s.exportJson();
    expect(JSON.parse(json)).toMatchObject({ format: 'smartsales-export', customerId: 'u1' });
    await s.clearAll();
    expect(await s.listSessions()).toEqual([]);
    const res = await s.importAll(json);
    expect(res.imported).toBeGreaterThan(2);
    expect((await s.getTranscript('s1'))?.[0].text).toBe('hello world');
    const rec = await s.getRecording('s1');
    expect(rec?.meta.mimeType).toBe('audio/webm');
    expect(rec?.blob.size).toBe(4);
    await expect(s.importAll('not json')).rejects.toMatchObject({ code: 'bad-import' });
    await expect(s.importAll('{"format":"other"}')).rejects.toMatchObject({ code: 'bad-import' });
  });

  it('warns when the browser quota is nearly full', async () => {
    const s = getStorage('u1');
    const orig = Object.getOwnPropertyDescriptor(navigator, 'storage');
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate: async () => ({ usage: 90, quota: 100 }) } });
    const est = await s.estimateQuota();
    expect(est.ratio).toBe(0.9);
    expect(est.warning).toMatch(/90% full/);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate: async () => ({ usage: 10, quota: 100 }) } });
    expect((await s.estimateQuota()).warning).toBeNull();
    if (orig) Object.defineProperty(navigator, 'storage', orig); else delete (navigator as unknown as Record<string, unknown>).storage;
  });

  it('deleteCustomerDatabase removes only that customer', async () => {
    await getStorage('u1').saveSession(sess('s1'));
    await getStorage('u2').saveSession(sess('s2'));
    await deleteCustomerDatabase('u1');
    expect((await indexedDB.databases()).map((d) => d.name)).toEqual(['smartsales:u2']);
  });
});

describe('SmartSales storage: concurrency', () => {
  it('does not lose a lesson progress patch when two saves race', async () => {
    const s = getStorage('u1');
    await Promise.all([
      s.saveLessonProgress('l01', { exercise: { answer: 'mine', savedAt: 1 } }),
      s.saveLessonProgress('l01', { completed: true }),
      s.saveLessonProgress('l01', { quiz: { answer: 'x', correct: true, attempts: 1, bestCorrect: true, at: 2 } }),
    ]);
    expect(await s.getLessonProgress('l01')).toMatchObject({ completed: true, exercise: { answer: 'mine' }, quiz: { correct: true } });
  });
});

describe('SmartSales storage: recorder persistence adapter', () => {
  it('saves recorder payloads, lists, loads and removes them, per session and per customer', async () => {
    const a = getStorage('user_A');
    await a.saveSession(sess('s1'));
    const adapter = a.persistenceAdapter('s1');
    const take = (n: number) => ({ blob: new Blob([new Uint8Array([n, n, n])], { type: 'audio/webm' }), durationMs: 1000 * n, mimeType: 'audio/webm', createdAt: 1700000000000 + n });
    const id1 = await adapter.save(take(1));
    const id2 = await adapter.save(take(2));
    expect(id1).toBe('s1');
    expect(id2).toBe('s1:1700000000002');
    const listed = await adapter.list();
    expect(listed.map((r) => r.id).sort()).toEqual(['s1', 's1:1700000000002']);
    expect((await adapter.load(id2))?.size).toBe(3);
    // another customer sees nothing, and another session's adapter does not list these takes
    expect(await getStorage('user_B').persistenceAdapter('s1').list()).toEqual([]);
    expect(await a.persistenceAdapter('s2').list()).toEqual([]);
    await adapter.remove(id1);
    expect((await adapter.list()).map((r) => r.id)).toEqual(['s1:1700000000002']);
  });
});
