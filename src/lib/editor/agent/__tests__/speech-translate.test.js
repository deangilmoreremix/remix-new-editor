import { describe, it, expect } from 'vitest';
import { translateLine, deviceMemoryBudgetMB } from '../speechTranslate.js';
import { rankProviders, OPUS_PAIRS, statusFromProgress } from '../../../../features/personalization/shared/personalization/localAI/translation/TranslationProviderRegistry';

const fake = (id, { avail = 'downloadable', size = 100, mem = 100, run } = {}) => ({
  id, label: id, sizeMB: () => size, memoryMB: mem, availability: async () => avail, translate: async (texts, f, t, o) => (run ? run(texts, f, t, o) : texts),
});
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const line = 'Hi {{firstName}}, welcome to Acme Dental at https://acme.example. Save $50 today.';

describe('translateLine', () => {
  it('protects tokens, URLs and brand terms through translation, sentence by sentence, and puts them back', async () => {
    const sent = [];
    const es = { 'Hi': 'Hola', 'welcome to': 'bienvenido a', 'Save $50 today.': 'Ahorra $50 hoy.' };
    const providers = [fake('opus-mt', { avail: 'ready', run: (texts) => { sent.push(...texts); return texts.map((t) => t.replace('Hi', es.Hi).replace('welcome to', es['welcome to']).replace('Save $50 today.', es['Save $50 today.'])); } })];
    const r = await translateLine({ text: line, from: 'en', to: 'es', terms: ['Acme Dental'], providers });
    expect(sent.join(' ')).not.toMatch(/firstName|acme|Acme/);
    expect(sent.length).toBe(2);
    expect(r.text).toBe('Hola {{firstName}}, bienvenido a Acme Dental at https://acme.example. Ahorra $50 hoy.');
    expect(r).toMatchObject({ engine: 'opus-mt', strategy: 'sentences' });
  });
  it('uses the next placeholder style when the first is mangled, and falls back to translating around the names when none survive', async () => {
    const calls = [];
    const mangle = fake('opus-mt', { avail: 'ready', run: (texts) => { calls.push(texts); return texts.map((t) => t.replace(/\[\[\d+\]\]|ZQX\d+ZQX|Zorvax|Qelmira/g, 'X').replace('welcome to', 'bienvenido a').replace('Hi', 'Hola')); } });
    const r = await translateLine({ text: 'Hi {{firstName}}, welcome to Acme Dental.', from: 'en', to: 'es', terms: ['Acme Dental'], providers: [mangle] });
    expect(r.strategy).toBe('pieces');
    expect(r.text).toContain('{{firstName}}');
    expect(r.text).toContain('Acme Dental');
    expect(r.warnings[0]).toMatch(/less fluent/);
    expect(calls.length).toBe(4);
  });
  it('does not accept a translation that dropped a sentence', async () => {
    const drop = fake('opus-mt', { avail: 'ready', run: (texts) => texts.map((t, i) => (i === texts.length - 1 ? '' : t)) });
    await expect(translateLine({ text: 'Hello there. Book today.', from: 'en', to: 'de', providers: [drop] })).rejects.toThrow(/came back empty/);
  });
  it('adds the licence credit for the pairs that need it', async () => {
    const ok = [fake('opus-mt', { avail: 'ready' })];
    expect((await translateLine({ text: 'Hello.', from: 'en', to: 'de', providers: ok })).attribution).toMatch(/CC BY 4.0/);
    expect((await translateLine({ text: 'Hello.', from: 'en', to: 'es', providers: ok })).attribution).toBeUndefined();
  });
  it('prefers a provider that is ready, then the smaller download, and never offers one that cannot do the pair', async () => {
    const providers = [fake('m2m100', { size: 480 }), fake('opus-mt', { size: 120 }), fake('browser', { avail: 'ready', size: 0 }), fake('nope', { avail: 'unavailable' })];
    const r = await rankProviders({ providers, from: 'en', to: 'es' });
    expect(r.map((c) => c.provider.id)).toEqual(['browser', 'opus-mt', 'm2m100']);
    const low = await rankProviders({ providers: [fake('big', { mem: 1500 }), fake('small', { mem: 300 })], from: 'en', to: 'es', maxMemoryMB: 500 });
    expect(low.map((c) => c.provider.id)).toEqual(['small']);
    expect((await rankProviders({ providers, from: 'en', to: 'es', disabled: ['browser'] })).map((c) => c.provider.id)).not.toContain('browser');
  });
  it('among providers that both need a download, takes the one measured better for the pair, then the smaller; one already on the device still wins', async () => {
    const better = { ...fake('m2m100', { size: 480 }), quality: (f, t) => (t === 'ar' ? 2 : 1) };
    const small = fake('opus-mt', { size: 120 });
    expect((await rankProviders({ providers: [small, better], from: 'en', to: 'ar' })).map((c) => c.provider.id)).toEqual(['m2m100', 'opus-mt']);
    expect((await rankProviders({ providers: [small, better], from: 'en', to: 'es' })).map((c) => c.provider.id)).toEqual(['opus-mt', 'm2m100']);
    const cached = fake('opus-mt', { avail: 'ready' });
    expect((await rankProviders({ providers: [cached, better], from: 'en', to: 'ar' })).map((c) => c.provider.id)).toEqual(['opus-mt', 'm2m100']);
  });
  it('leaves out a large model on a device that reports little memory, and sets no limit when it reports none', async () => {
    expect(deviceMemoryBudgetMB({ deviceMemory: 8 })).toBe(3277);
    expect(deviceMemoryBudgetMB({ deviceMemory: 2 })).toBe(819);
    expect(deviceMemoryBudgetMB({})).toBeUndefined();
    const providers = [fake('m2m100', { size: 480, mem: 3000 }), fake('opus-mt', { size: 120, mem: 400 })];
    expect((await rankProviders({ providers, from: 'en', to: 'es', maxMemoryMB: deviceMemoryBudgetMB({ deviceMemory: 4 }) })).map((c) => c.provider.id)).toEqual(['opus-mt']);
  });
  it('treats a provider that never answers as unavailable instead of hanging', async () => {
    const hang = { id: 'browser', label: 'b', sizeMB: () => 0, memoryMB: 0, availability: () => new Promise(() => {}), translate: async () => [] };
    const r = await rankProviders({ providers: [hang, fake('opus-mt', { avail: 'ready' })], from: 'en', to: 'es', availabilityTimeoutMs: 30 });
    expect(r.map((c) => c.provider.id)).toEqual(['opus-mt']);
  });
  it('asks before downloading, names the provider and size, remembers a yes per provider', async () => {
    const storage = store();
    const asked = [];
    const providers = [fake('opus-mt', { size: 120, run: (t) => t })];
    await translateLine({ text: 'Hello', from: 'en', to: 'es', storage, providers, confirmDownload: async (i) => { asked.push(i); return true; } });
    await translateLine({ text: 'Hello', from: 'en', to: 'es', storage, providers, confirmDownload: async (i) => { asked.push(i); return true; } });
    expect(asked).toEqual([{ sizeMB: 120, provider: 'opus-mt', label: 'opus-mt' }]);
  });
  it('stops, with nothing downloaded, when the download is declined', async () => {
    let ran = false;
    await expect(translateLine({ text: 'Hello', from: 'en', to: 'es', storage: store(), providers: [fake('opus-mt', { run: () => { ran = true; return ['x']; } })], confirmDownload: async () => false })).rejects.toThrow(/not downloaded/);
    expect(ran).toBe(false);
  });
  it('falls to the next free provider when one fails to run, and reports which one produced the text', async () => {
    const events = [];
    const providers = [fake('opus-mt', { avail: 'ready', run: () => { throw new Error('ONNX failed'); } }), fake('m2m100', { avail: 'ready', run: (ts) => ts.map((t) => `<${t}>`) })];
    const r = await translateLine({ text: 'Hello', from: 'en', to: 'es', providers, onStatus: (s) => events.push(`${s.stage}:${s.provider ?? ''}`) });
    expect(r).toMatchObject({ text: '<Hello>', engine: 'm2m100' });
    expect(events).toContain('failed:opus-mt');
    expect(events.at(-1)).toBe('complete:m2m100');
  });
  it('never loses a token even when the provider returns something unrelated, and does not try another provider for it', async () => {
    let second = false;
    const providers = [fake('browser', { avail: 'ready', run: () => ['Hallo'] }), fake('opus-mt', { avail: 'ready', run: () => { second = true; return ['x']; } })];
    const r = await translateLine({ text: 'Hi {{firstName}}', from: 'en', to: 'de', providers });
    expect(r.text).toContain('{{firstName}}');
    expect(r.engine).toBe('browser');
    expect(second).toBe(false);
  });
  it('reports a clear error when no free translator can do the pair', async () => {
    await expect(translateLine({ text: 'x', from: 'en', to: 'xx', providers: [fake('a', { avail: 'unavailable' })] })).rejects.toThrow(/No free translator/);
  });
  it('is cancelled by the abort signal', async () => {
    const c = new AbortController(); c.abort();
    await expect(translateLine({ text: 'x', from: 'en', to: 'es', providers: [fake('a', { avail: 'ready' })], signal: c.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('does nothing for the same language or empty text', async () => {
    expect(await translateLine({ text: 'x', from: 'en', to: 'en' })).toEqual({ text: 'x', engine: 'none' });
  });
});

describe('translation status', () => {
  it('turns real download progress into stages and never invents any', () => {
    const seen = [];
    const f = statusFromProgress('opus-mt', 120, (s) => seen.push(s));
    f({ stage: 'download', progress: 0.25 });
    f({ stage: 'download', progress: 1 });
    f({ stage: 'process', progress: 0.5 });
    expect(seen.map((s) => s.stage)).toEqual(['downloading', 'initializing', 'translating']);
    expect(seen[0].progress).toBe(0.25);
  });
  it('lists only the checked OPUS-MT pairs', () => {
    expect(OPUS_PAIRS.has('en-es')).toBe(true);
    expect(OPUS_PAIRS.has('en-ja')).toBe(false);
  });
});
