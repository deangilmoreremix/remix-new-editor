import { describe, expect, it, vi } from 'vitest';
import { SHERPA_TTS_MODELS, SHERPA_TTS_RUNTIME, sherpaTtsModel, sherpaTtsProfile, sharedBytes, profileBytes, filesFor, engineConfig, voiceModelMB } from '../sherpaTtsModels.js';
import { SHERPA_VOICE_ROWS, SHERPA_VOICES, SHERPA_LANGUAGES, sherpaVoiceInfo, sherpaLanguageOf, sherpaVoiceMB, sherpaConsentKeys, sherpaDownloaded } from '../sherpaTtsVoices.js';
import { generateSherpaSpeech, sherpaDownloadPlan, sherpaTtsBase } from '../sherpaTtsSpeech.js';
import { providerDef, providerVoices, voicesFor, checkChoice, modelStatus, selectProvider, providerLanguages } from '../speechRegistry.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), keys: () => [...m.keys()] }; };
const wav = new Blob([new Uint8Array(100)], { type: 'audio/wav' });

describe('Sherpa-ONNX voice model catalogue', () => {
  it('lists pinned, sized, licensed files served from Hugging Face', () => {
    expect(SHERPA_TTS_RUNTIME.base).toBe('vendor/sherpa-tts/');
    expect(SHERPA_TTS_MODELS.map((m) => m.id)).toEqual(['kokoro-multi', 'piper-lv']);
    for (const m of SHERPA_TTS_MODELS) {
      expect(m.license).toMatch(/\w/);
      for (const p of m.profiles) for (const f of filesFor(m, p)) {
        expect(f.url).toMatch(/^https:\/\/huggingface\.co\/csukuangfj\/[^/]+\/resolve\/[0-9a-f]{40}\//); // pinned revision, never "main"
        expect(f.size).toBeGreaterThan(0);
        expect(f.name).not.toMatch(/^\//);
      }
    }
  });

  it('knows the exact download size of a voice: shared files plus its language files', () => {
    const k = sherpaTtsModel('kokoro-multi');
    expect(sharedBytes(k)).toBeGreaterThan(140e6);
    expect(sharedBytes(k)).toBeLessThan(160e6);
    expect(voiceModelMB('kokoro-multi', 'es')).toBe(Math.max(1, Math.round((sharedBytes(k) + profileBytes(sherpaTtsProfile('kokoro-multi', 'es'))) / 1e6)));
    expect(voiceModelMB('kokoro-multi', 'zh')).toBeGreaterThan(voiceModelMB('kokoro-multi', 'es')); // Chinese adds its dictionaries
    expect(voiceModelMB('nope', 'x')).toBe(0);
  });

  it('builds the engine config the worker hands to sherpa-onnx (paths inside ./m/)', () => {
    const k = sherpaTtsModel('kokoro-multi');
    const es = engineConfig(k, sherpaTtsProfile('kokoro-multi', 'es')).offlineTtsModelConfig.offlineTtsKokoroModelConfig;
    expect(es).toMatchObject({ model: './m/model.int8.onnx', voices: './m/voices.bin', lang: 'es', lexicon: './m/lexicon-us-en.txt', dictDir: '' });
    const zh = engineConfig(k, sherpaTtsProfile('kokoro-multi', 'zh'));
    expect(zh.offlineTtsModelConfig.offlineTtsKokoroModelConfig.lexicon).toBe('./m/lexicon-us-en.txt,./m/lexicon-zh.txt');
    expect(zh.offlineTtsModelConfig.offlineTtsKokoroModelConfig.dictDir).toBe('./m/dict');
    expect(zh.ruleFsts).toBe('./m/date-zh.fst,./m/number-zh.fst,./m/phone-zh.fst');
    expect(engineConfig(k, sherpaTtsProfile('kokoro-multi', 'en-gb')).offlineTtsModelConfig.offlineTtsKokoroModelConfig.lexicon).toBe('./m/lexicon-gb-en.txt');
    const lv = engineConfig(sherpaTtsModel('piper-lv'), sherpaTtsProfile('piper-lv', 'lv')).offlineTtsModelConfig.offlineTtsVitsModelConfig;
    expect(lv).toMatchObject({ model: './m/model.onnx', tokens: './m/tokens.txt', dataDir: './m/espeak-ng-data' });
  });
});

describe('Sherpa-ONNX voices', () => {
  it('has 54 Kokoro voices with the speaker ids of the model, plus one Piper voice', () => {
    expect(SHERPA_VOICE_ROWS.length).toBe(55);
    expect(sherpaVoiceInfo('kokoro-multi/af_alloy').sid).toBe(0);
    expect(sherpaVoiceInfo('kokoro-multi/ef_dora')).toMatchObject({ sid: 28, language: 'es', profile: 'es', gender: 'female' });
    expect(sherpaVoiceInfo('kokoro-multi/zm_yunyang')).toMatchObject({ sid: 52, language: 'zh' });
    expect(sherpaVoiceInfo('kokoro-multi/em_santa')).toMatchObject({ sid: 53, language: 'es', gender: 'male' }); // appended last in voices.bin
    expect(sherpaVoiceInfo('kokoro-multi/bf_emma')).toMatchObject({ language: 'en', profile: 'en-gb' });
    expect(sherpaVoiceInfo('piper-lv/lv_LV-aivars-medium')).toMatchObject({ language: 'lv', model: 'piper-lv' });
    expect(new Set(SHERPA_VOICES.map(([id]) => id)).size).toBe(55);
    expect(sherpaLanguageOf('kokoro-multi/jf_alpha')).toBe('ja');
    expect(sherpaLanguageOf('nope')).toBe('');
  });

  it('every voice maps to a profile that exists', () => {
    for (const [, , lang, model, profile] of SHERPA_VOICE_ROWS) { expect(sherpaTtsProfile(model, profile)?.language).toBe(lang); }
    expect(SHERPA_LANGUAGES.length).toBeGreaterThan(0);
  });

  it('records the yes per model and per language and reports the download state', () => {
    const s = store();
    expect(sherpaDownloaded('kokoro-multi/ef_dora', s)).toBe(false);
    const k = sherpaConsentKeys('kokoro-multi/ef_dora');
    s.setItem(k.shared, '1');
    expect(sherpaDownloaded('kokoro-multi/ef_dora', s)).toBe(false); // the Spanish files are still needed
    s.setItem(k.profile, '1');
    expect(sherpaDownloaded('kokoro-multi/ef_dora', s)).toBe(true);
    expect(sherpaDownloaded('kokoro-multi/ff_siwis', s)).toBe(false); // French has its own files
    expect(sherpaVoiceMB('kokoro-multi/ef_dora')).toBeGreaterThan(100);
  });
});

describe('Sherpa-ONNX in the speech registry', () => {
  it('is a free in-browser provider with voices per language and a download size', () => {
    const def = providerDef('sherpa');
    expect(def).toMatchObject({ kind: 'free', paid: false, label: 'Sherpa-ONNX' });
    expect(providerVoices('sherpa').length).toBe(55);
    expect(providerLanguages('sherpa')).toContain('es');
    expect(voicesFor('sherpa', 'es').map(([id]) => id)).toEqual(expect.arrayContaining(['kokoro-multi/ef_dora', 'kokoro-multi/em_alex']));
    expect(checkChoice({ provider: 'sherpa', voice: 'kokoro-multi/ef_dora', language: 'es' })).toEqual({ ok: true });
    expect(checkChoice({ provider: 'sherpa', voice: 'kokoro-multi/ef_dora', language: 'fr' }).ok).toBe(false); // never swapped for another language
    const ms = modelStatus('sherpa', 'kokoro-multi/ef_dora', store());
    expect(ms.state).toBe('not-downloaded');
    expect(ms.sizeMB).toBe(sherpaVoiceMB('kokoro-multi/ef_dora'));
  });

  it('is never chosen automatically over a smaller engine that speaks the language', () => {
    const r = selectProvider({ language: 'en', caps: { wasm: true, webgpu: false, wasmSimd: true, worker: true }, storage: store() });
    expect(r.ok && r.provider).not.toBe('sherpa');
  });
});

describe('generateSherpaSpeech', () => {
  const run = vi.fn(async () => ({ wav }));
  it('asks first with the exact size, then runs the worker task with the voice, and remembers the yes', async () => {
    const storage = store(); const confirmDownload = vi.fn(async () => true);
    const url = await generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: 'Hola', speed: 1.2 }, { storage, confirmDownload, run, restart: () => {}, base: 'http://x/vendor/sherpa-tts/' });
    expect(url).toMatch(/^blob:/);
    expect(confirmDownload).toHaveBeenCalledTimes(1);
    const asked = confirmDownload.mock.calls[0][0];
    expect(asked.sizeMB).toBe(sherpaVoiceMB('kokoro-multi/ef_dora'));
    expect(asked.license).toMatch(/Apache-2.0/);
    const [task, input] = run.mock.calls.at(-1);
    expect(task).toBe('speak');
    expect(input).toMatchObject({ base: 'http://x/vendor/sherpa-tts/', sid: 28, text: 'Hola', speed: 1.2, model: { id: 'kokoro-multi' }, profile: { id: 'es' } });
    expect(input.files.every((f) => f.url.startsWith('https://huggingface.co/'))).toBe(true);
    expect(sherpaDownloaded('kokoro-multi/ef_dora', storage)).toBe(true);
    await generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: 'Otra vez' }, { storage, confirmDownload, run, restart: () => {} });
    expect(confirmDownload).toHaveBeenCalledTimes(1); // already agreed
  });

  it('asks again only for the new language files once the model itself was agreed to', async () => {
    const storage = store(); const confirmDownload = vi.fn(async () => true);
    await generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: 'Hola' }, { storage, confirmDownload, run, restart: () => {} });
    await generateSherpaSpeech({ voice: 'kokoro-multi/ff_siwis', text: 'Bonjour' }, { storage, confirmDownload, run, restart: () => {} });
    expect(confirmDownload).toHaveBeenCalledTimes(2);
    expect(confirmDownload.mock.calls[1][0].sizeMB).toBeLessThan(5); // only the French files
    expect(sherpaDownloadPlan('kokoro-multi/ff_siwis', storage).needMB).toBe(0);
  });

  it('restarts the worker when the language changes, and not when it stays', async () => {
    const storage = store(); const restart = vi.fn();
    const ok = async () => true;
    await generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: 'a' }, { storage, confirmDownload: ok, run, restart });
    await generateSherpaSpeech({ voice: 'kokoro-multi/em_alex', text: 'b' }, { storage, confirmDownload: ok, run, restart });
    const before = restart.mock.calls.length;
    await generateSherpaSpeech({ voice: 'kokoro-multi/zf_xiaoxiao', text: 'c' }, { storage, confirmDownload: ok, run, restart });
    expect(restart.mock.calls.length).toBe(before + 1);
  });

  it('does not download or run when the person says no, and never falls back to another voice', async () => {
    const r = vi.fn(); const storage = store();
    await expect(generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: 'Hola' }, { storage, confirmDownload: async () => false, run: r, restart: () => {} })).rejects.toMatchObject({ name: 'AbortError' });
    expect(r).not.toHaveBeenCalled();
    expect(storage.keys()).toEqual([]);
    await expect(generateSherpaSpeech({ voice: 'af_heart', text: 'x' }, { storage, run: r, restart: () => {} })).rejects.toThrow(/not a Sherpa-ONNX voice/);
    await expect(generateSherpaSpeech({ voice: '', text: 'x' }, { storage, run: r })).rejects.toThrow(/Pick a Sherpa-ONNX voice/);
    await expect(generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: '  ' }, { storage, confirmDownload: async () => true, run: r, restart: () => {} })).rejects.toThrow(/Type some text/);
  });

  it('reports a worker that returns nothing, and an aborted call', async () => {
    const storage = store(); const ok = async () => true;
    await expect(generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: 'Hola' }, { storage, confirmDownload: ok, run: async () => ({}), restart: () => {} })).rejects.toThrow(/no audio/);
    const ac = new AbortController(); ac.abort();
    await expect(generateSherpaSpeech({ voice: 'kokoro-multi/ef_dora', text: 'Hola' }, { signal: ac.signal, run, restart: () => {} })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('builds the engine folder URL from the page location', () => {
    expect(sherpaTtsBase({ href: 'https://app.example/studio/' })).toBe('https://app.example/vendor/sherpa-tts/');
  });
});
