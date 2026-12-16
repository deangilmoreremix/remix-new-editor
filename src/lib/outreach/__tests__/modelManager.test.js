// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { speechModels, chosenModel, chooseModel, forgetSessionChoice, modelStates, clearSpeechModel, DEFAULT_MODEL, MODEL_KEY, CACHE_NAME } from '../modelManager.js';

const BASE = 'onnx-community/whisper-base_timestamped';
const TINY = 'onnx-community/whisper-tiny_timestamped';
const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), has: (k) => m.has(k) }; };
const fakeCaches = (urls) => {
  const store = new Set(urls);
  const cache = { keys: async () => [...store].map((url) => ({ url })), delete: async (r) => store.delete(r.url) };
  return { open: async (name) => { if (name !== CACHE_NAME) throw new Error(`wrong cache ${name}`); return cache; }, store };
};

describe('speech model manager', () => {
  beforeEach(() => { forgetSessionChoice(); });
  it('lists the models the shared caption code offers', () => {
    expect(speechModels().map((m) => m.id)).toEqual(expect.arrayContaining([BASE, TINY]));
    speechModels().forEach((m) => expect(m.label).toMatch(/MB/));
  });
  it('remembers the chosen model, ignoring unknown ones', () => {
    const s = memory();
    expect(chosenModel(s)).toBe(DEFAULT_MODEL);
    expect(chooseModel(TINY, s)).toBe(true);
    expect(chosenModel(s)).toBe(TINY);
    expect(chooseModel('someone/else', s)).toBe(false);
    forgetSessionChoice();
    s.setItem(MODEL_KEY, 'junk');
    expect(chosenModel(s)).toBe(DEFAULT_MODEL);
    const blocked = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    forgetSessionChoice();
    expect(chosenModel(blocked)).toBe(DEFAULT_MODEL);
  });
  it('a pick that cannot be kept still applies to this page, and says it was not kept', () => {
    const blocked = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('full'); } };
    expect(chooseModel(TINY, blocked)).toBe(false); // not kept for next time
    expect(chosenModel(blocked)).toBe(TINY); // but captions made now use it
    expect(chooseModel('someone/else', blocked)).toBe(false);
    expect(chosenModel(blocked)).toBe(TINY); // an unknown model changes nothing
  });
  it('survives a localStorage that throws when it is even looked at', () => {
    const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw Object.assign(new Error('blocked'), { name: 'SecurityError' }); });
    try {
      expect(chosenModel()).toBe(DEFAULT_MODEL);
      expect(chooseModel(TINY)).toBe(false);
      expect(chosenModel()).toBe(TINY);
    } finally { spy.mockRestore(); }
  });
  it('shows what is on the device for each model', async () => {
    const caches = fakeCaches([`https://huggingface.co/${BASE}/resolve/main/a.onnx`, `https://huggingface.co/${BASE}/resolve/main/b.json`, 'https://huggingface.co/other/model/x']);
    const s = memory({ [`remix-whisper-consent:${BASE}`]: '1' });
    const states = await modelStates({ cacheStorage: caches, storage: s });
    const base = states.find((m) => m.id === BASE);
    expect(base).toMatchObject({ agreed: true, files: 2, chosen: true });
    expect(states.find((m) => m.id === TINY)).toMatchObject({ agreed: false, files: 0, chosen: false });
  });
  it('works without any cache support', async () => {
    const states = await modelStates({ cacheStorage: undefined, storage: memory() });
    expect(states.every((m) => m.files === 0)).toBe(true);
  });
  it('clears one model only: its files and its agreement', async () => {
    const caches = fakeCaches([`https://hf.co/${BASE}/resolve/a`, `https://hf.co/${BASE}/resolve/b`, `https://hf.co/${TINY}/resolve/a`]);
    const s = memory({ [`remix-whisper-consent:${BASE}`]: '1', [`remix-whisper-consent:${TINY}`]: '1' });
    expect(await clearSpeechModel(BASE, { cacheStorage: caches, storage: s })).toEqual({ removed: 2 });
    expect([...caches.store]).toEqual([`https://hf.co/${TINY}/resolve/a`]);
    expect(s.has(`remix-whisper-consent:${BASE}`)).toBe(false);
    expect(s.has(`remix-whisper-consent:${TINY}`)).toBe(true);
  });
  it('refuses a name that is not one of the models (so nothing else can be deleted)', async () => {
    const caches = fakeCaches(['https://hf.co/anything/x']);
    await expect(clearSpeechModel('anything', { cacheStorage: caches, storage: memory() })).rejects.toThrow(/not one of/);
    expect(caches.store.size).toBe(1);
  });
});

describe('storageSummary', () => {
  it('says how much of the allowance this site uses, from the browser\'s own estimate', async () => {
    const { storageSummary } = await import('../modelManager.js');
    const r = await storageSummary({ nav: { storage: { estimate: async () => ({ usage: 350e6, quota: 5e9 }) } } });
    expect(r.percent).toBe(7);
    expect(r.text).toMatch(/350 MB of the 5\.0 GB/);
    expect(r.text).toMatch(/models all count/);
  });
  it('caps the percentage and never reports nonsense', async () => {
    const { storageSummary } = await import('../modelManager.js');
    expect((await storageSummary({ nav: { storage: { estimate: async () => ({ usage: 2e9, quota: 1e9 }) } } })).percent).toBe(100);
    for (const est of [{ usage: 'x', quota: 5 }, { usage: 1, quota: 0 }, { usage: -1, quota: 5 }, null]) {
      expect(await storageSummary({ nav: { storage: { estimate: async () => est } } })).toBeNull();
    }
  });
  it('gives null when the browser has no estimate or it throws', async () => {
    const { storageSummary } = await import('../modelManager.js');
    expect(await storageSummary({ nav: {} })).toBeNull();
    expect(await storageSummary({ nav: { storage: { estimate: async () => { throw new Error('no'); } } } })).toBeNull();
  });
});
