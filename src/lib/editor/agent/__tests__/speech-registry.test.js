// The speech registry is the single source the Smart Speech window uses: language list, voices, model state, hardware, automatic choice, fallback policy.
import { describe, expect, it, vi } from 'vitest';
import * as R from '../speechRegistry.js';
import { PROVIDER_SETTINGS, speechRequest, validateSpeech, SPEECH_PROVIDERS } from '../smartSpeech.js';

const caps = (o = {}) => ({ webgpu: false, wasm: true, wasmSimd: true, worker: true, storageFreeMB: null, deviceMemoryGB: null, ...o });
const store = (o = {}) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = v; } });

describe('one registry', () => {
  it('PROVIDER_SETTINGS and the provider list are built from it (no parallel list)', () => {
    expect(Object.keys(PROVIDER_SETTINGS)).toEqual(R.PROVIDER_IDS);
    expect(PROVIDER_SETTINGS.piper).toBe(R.providerDef('piper').settings);
    expect(SPEECH_PROVIDERS.map(([id]) => id)).toEqual(['minimax', 'openai', 'local', 'head', 'piper', 'multi', 'sherpa']);
  });
  it('language list comes from the providers\' own lists', () => {
    const langs = R.languageList({ kinds: ['free'] });
    expect(langs.find((l) => l.code === 'ar')).toMatchObject({ name: 'Arabic', rtl: true });
    expect(langs.find((l) => l.code === 'en').providers).toEqual(['local', 'head', 'piper', 'multi', 'sherpa']);
    expect(langs.find((l) => l.code === 'ja').providers[0]).toBe('multi'); // Sherpa-ONNX's Japanese voices are listed only when the voice-matrix run heard them back
  });
  it('voices per provider and language, with accent, gender and download size', () => {
    expect(R.voicesFor('piper', 'ar').every(([id]) => id.startsWith('ar_'))).toBe(true);
    expect(R.voicesFor('local', 'en')).toHaveLength(28);
    const bf = R.providerVoices('local').find((v) => v.id === 'bf_emma');
    expect(bf).toMatchObject({ accent: 'British', gender: 'female', execution: 'local', modelMB: 93 });
    const mx = R.providerVoices('piper').find((v) => v.id === 'es_MX-ald-medium');
    expect(mx).toMatchObject({ languages: ['es'], accent: 'Mexican', modelMB: 63 });
  });
  it('offers styles only for engines that can produce them', () => {
    expect(R.listVoices({ provider: 'local' }).every((v) => v.styles.length === 0)).toBe(true);
    expect(R.providerVoices('openai')[0].styles.length).toBe(R.VOICE_STYLES.length);
    expect(R.providerVoices('minimax').find((v) => v.id === 'Calm_Woman').styles).toContain('Calm');
  });
  it('model state: size from the registry, downloaded only when the engine recorded a finished download', () => {
    expect(R.modelStatus('multi', 'F1', store())).toMatchObject({ state: 'not-downloaded', sizeMB: 398 });
    expect(R.modelStatus('multi', 'F1', store({ 'remix.smartSpeech.multiModelOk': '1' })).state).toBe('downloaded');
    expect(R.modelStatus('piper', 'en_US-lessac-medium', store({ 'remix.smartSpeech.piperOk:en_US-lessac-medium': '1' })).state).toBe('downloaded');
    expect(R.modelStatus('piper', 'en_US-amy-low', store()).sizeMB).toBe(63);
    expect(R.modelStatus('openai', 'marin', store()).state).toBe('not-needed');
  });
});

describe('hardware and execution mode', () => {
  it('offers a mode choice only to engines with two, marks what this browser cannot run', () => {
    expect(R.executionOptions('piper', caps())).toEqual([]);
    expect(R.executionOptions('local', caps()).map((o) => [o.mode, o.available])).toEqual([['auto', true], ['webgpu', false], ['wasm', true]]);
  });
  it('automatic takes the best available; an explicit mode the browser cannot run is an error, never swapped', () => {
    expect(R.resolveExecution('local', 'auto', caps({ webgpu: true }))).toEqual({ ok: true, mode: 'webgpu' });
    expect(R.resolveExecution('local', 'auto', caps())).toEqual({ ok: true, mode: 'wasm' });
    const r = R.resolveExecution('local', 'webgpu', caps());
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/not available.*nothing was switched/i);
    expect(R.resolveExecution('piper', 'webgpu', caps({ webgpu: true })).ok).toBe(false);
  });
});

describe('automatic selection', () => {
  it('picks the engine that measures word timing itself when that is needed', () => {
    const r = R.selectProvider({ language: 'en', needs: { nativeTimestamps: true }, caps: caps(), storage: store() });
    expect(r).toMatchObject({ ok: true, provider: 'head' });
    expect(r.reasons.join(' ')).toMatch(/measures word timing itself/);
  });
  it('picks by language: Japanese has one free engine, German several', () => {
    expect(R.selectProvider({ language: 'ja', caps: caps(), storage: store() })).toMatchObject({ ok: true, provider: 'multi' });
    expect(R.selectProvider({ language: 'de', caps: caps(), storage: store() }).provider).toBe('piper');
  });
  it('prefers an engine that is already downloaded over a larger one', () => {
    expect(R.selectProvider({ language: 'en', caps: caps(), storage: store() }).provider).toBe('piper'); // smallest first download
    const r = R.selectProvider({ language: 'en', caps: caps(), storage: store({ 'remix.smartSpeech.multiModelOk': '1' }), installedOnly: true });
    expect(r.provider).toBe('multi');
    expect(R.selectProvider({ language: 'en', caps: caps(), storage: store(), installedOnly: true }).ok).toBe(false);
  });
  it('honours a voice: only engines that have it', () => {
    expect(R.selectProvider({ language: 'en', voice: 'bf_emma', caps: caps(), storage: store() })).toMatchObject({ ok: true, provider: 'local', voice: 'bf_emma' });
  });
  it('reports why nothing matches and never reaches for a paid engine', () => {
    const r = R.selectProvider({ language: 'ja', needs: { visemes: true }, caps: caps(), storage: store() });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/no paid engine is tried/);
    for (const id of ['minimax', 'openai', 'chatterbox', 'qwen3']) expect(R.selectProvider({ language: 'en', provider: id, caps: caps(), storage: store() }).ok).toBe(false);
  });
  it('skips engines the browser cannot run', () => {
    expect(R.selectProvider({ language: 'en', caps: caps({ wasm: false }), storage: store() }).ok).toBe(false);
  });
});

describe('fallback policy', () => {
  it('a voice of another language / provider is an error, not a swap', () => {
    expect(R.checkChoice({ provider: 'piper', voice: 'en_US-lessac-medium', language: 'ar' }).ok).toBe(false);
    expect(R.checkChoice({ provider: 'multi', voice: 'F1', language: 'xx' }).reason).toMatch(/does not offer/);
    expect(R.checkChoice({ provider: 'local', voice: 'F1', language: 'en' }).reason).toMatch(/not one of/);
    expect(R.checkChoice({ provider: 'multi', voice: 'F1', language: 'ja' })).toEqual({ ok: true });
    expect(validateSpeech({ provider: 'piper', voice: 'en_US-lessac-medium', language: 'ar', text: 'x' })).toHaveLength(1);
  });
  it('the request carries the chosen voice, language and mode unchanged', () => {
    expect(speechRequest({ provider: 'local', voice: 'bf_emma', exec: 'wasm', speed: 1 }, 'Hi')).toMatchObject({ voice: 'bf_emma', exec: 'wasm' });
    expect(speechRequest({ provider: 'local', voice: 'bf_emma', exec: 'auto' }, 'Hi').exec).toBeUndefined();
    expect(speechRequest({ provider: 'openai', voice: 'marin', exec: 'wasm' }, 'Hi').exec).toBeUndefined();
  });
  it('dispatch refuses a bad voice and an unrunnable mode before any engine starts, and a failing free engine never becomes a paid call', async () => {
    const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy);
    await expect(R.dispatchSpeech({ provider: 'piper', voice: 'en_US-lessac-medium', language: 'ar', text: 'x' })).rejects.toThrow(/does not speak Arabic/);
    await expect(R.dispatchSpeech({ provider: 'local', voice: 'af_heart', exec: 'webgpu', text: 'x' })).rejects.toThrow(/WebGPU is not available/);
    expect(await R.dispatchSpeech({ provider: 'minimax', voice: 'Wise_Woman', text: 'x' })).toBeUndefined(); // cloud: audioGen sends it to the paid endpoint only on the person's own key
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  it('a disabled voice (failed verification) is not offered and is refused', async () => {
    const { VOICE_STATUS } = await import('../speechVoiceStatus.js');
    VOICE_STATUS.disabled['local:af_sky'] = 'Whisper did not hear the line';
    try {
      expect(R.voicesFor('local', 'en').some(([id]) => id === 'af_sky')).toBe(false);
      expect(R.listVoices({ provider: 'local' }).some((v) => v.id === 'af_sky')).toBe(false);
      expect(R.checkChoice({ provider: 'local', voice: 'af_sky', language: 'en' }).reason).toMatch(/turned off/);
    } finally { delete VOICE_STATUS.disabled['local:af_sky']; }
  });
});
