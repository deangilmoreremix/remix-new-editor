// Non-English Kokoro voices on the free Local provider: registry entries, consent-first phonemizer download, routing through the
// phonemizer into the model. Unit level only: the real browser proof is tests/e2e/smart-speech-extra-M-kokoro-multilingual.spec.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as R from '../speechRegistry.js';
import { LOCAL_VOICES, KOKORO_BLOCKED, KOKORO_ESPEAK_VOICE, PHONEMIZER_MB, LOCAL_MODEL_MB, kokoroLanguageOf } from '../localVoices.js';
import { toKokoroPhonemes, phonemizeClauses } from '../kokoroPhonemes.js';
import { espeakVoiceFor, ensurePhonemizerConsent, phonemize, PHONEMIZER_FLAG } from '../kokoroPhonemizer.js';
import { kokoroRuntime } from '../../../../cinegen/lib/local-ai/audio-runtime';
import { chunkText } from '../../../../cinegen/lib/local-ai/wav';
import { speechRequest, validateSpeech } from '../smartSpeech.js';
import { checkRecipients } from '../../../../features/personalization/shared/personalization/localAI/batch/recipients';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

describe('registry: Kokoro languages', () => {
  it('lists the non-English voices by language, with the app language code', () => {
    const by = (lang) => R.voicesFor('local', lang).map(([id]) => id);
    expect(by('en')).toHaveLength(28);
    expect(by('es')).toEqual(['ef_dora', 'em_alex', 'em_santa']);
    expect(by('fr')).toEqual(['ff_siwis']);
    expect(by('hi')).toEqual(['hf_alpha', 'hf_beta', 'hm_omega', 'hm_psi']);
    expect(by('it')).toEqual(['if_sara', 'im_nicola']);
    expect(by('pt')).toEqual(['pf_dora', 'pm_alex', 'pm_santa']);
    expect(LOCAL_VOICES).toHaveLength(54); // all 54 Kokoro v1.0 voices
  });
  it('offers the language in the dropdown only when a working voice exists; Japanese and Mandarin are not offered', () => {
    expect(R.providerLanguages('local')).toEqual(['en', 'es', 'fr', 'hi', 'it', 'pt']);
    expect(R.languageList({ kinds: ['free'] }).find((l) => l.code === 'hi').providers).toContain('local');
    expect(R.languageName('hi')).toBe('Hindi');
  });
  it('Japanese and Mandarin voices stay listed but off, with the exact reason, and are never run', () => {
    for (const id of ['jf_alpha', 'jm_kumo', 'zf_xiaobei', 'zm_yunxi']) {
      const lang = kokoroLanguageOf(id);
      expect(R.voiceDisabledReason('local', id)).toBe(KOKORO_BLOCKED[lang]);
      expect(R.checkChoice({ provider: 'local', voice: id, language: lang }).ok).toBe(false);
      expect(R.voicesFor('local', lang)).toEqual([]);
    }
    expect(KOKORO_BLOCKED.ja).toMatch(/pyopenjtalk/);
    expect(KOKORO_BLOCKED.zh).toMatch(/pypinyin/);
    expect(R.listVoices({ provider: 'local', includeDisabled: true }).filter((v) => v.disabledReason && /^[jz]/.test(v.id))).toHaveLength(13);
    expect(R.listVoices({ provider: 'local' }).some((v) => /^[jz]/.test(v.id))).toBe(false);
  });
  it('a voice is never swapped across languages: wrong language or unknown voice is an error', () => {
    expect(R.checkChoice({ provider: 'local', voice: 'ef_dora', language: 'es' })).toEqual({ ok: true });
    expect(R.checkChoice({ provider: 'local', voice: 'ef_dora', language: 'fr' }).reason).toMatch(/does not speak French/);
    expect(R.checkChoice({ provider: 'local', voice: 'af_heart', language: 'es' }).reason).toMatch(/does not speak Spanish/);
    expect(R.checkChoice({ provider: 'local', voice: 'ef_dora', language: 'de' }).reason).toMatch(/does not offer German/);
    expect(validateSpeech({ provider: 'local', voice: 'ff_siwis', language: 'fr', speed: 1, text: 'Bonjour' })).toEqual([]);
    expect(speechRequest({ provider: 'local', voice: 'hf_alpha', language: 'hi', speed: 1 }, 'x')).toMatchObject({ voice: 'hf_alpha', language: 'hi' });
  });
  it('voice records carry language, accent and gender; Kokoro English voices are unchanged', () => {
    const v = (id) => R.providerVoices('local').find((x) => x.id === id);
    expect(v('pf_dora')).toMatchObject({ languages: ['pt'], gender: 'female', accent: 'Brazilian', locale: 'pt_BR' });
    expect(v('im_nicola')).toMatchObject({ languages: ['it'], gender: 'male' });
    expect(v('bf_emma')).toMatchObject({ languages: ['en'], accent: 'British', modelMB: 93 });
    expect(R.providerVoices('head').every((x) => x.languages[0] === 'en')).toBe(true);
  });
  it('download state and size: a non-English voice is the model plus the 24 MB phonemizer, and is downloaded only when both are', () => {
    const storage = memory();
    expect(R.modelStatus('local', 'af_heart', storage)).toMatchObject({ state: 'not-downloaded', sizeMB: LOCAL_MODEL_MB });
    const es = R.modelStatus('local', 'ef_dora', storage);
    expect(es).toMatchObject({ state: 'not-downloaded', sizeMB: LOCAL_MODEL_MB + PHONEMIZER_MB });
    expect(es.requirement).toMatch(/24 MB eSpeak NG phonemizer, GPL-3\.0/);
    storage.setItem('cinegen.localai.audio.consent.v1', JSON.stringify({ 'kokoro-82m-q8': { at: 1 } }));
    expect(R.modelStatus('local', 'af_heart', storage).state).toBe('downloaded');
    expect(R.modelStatus('local', 'ef_dora', storage).state).toBe('not-downloaded'); // phonemizer still missing
    storage.setItem(PHONEMIZER_FLAG, '1');
    expect(R.modelStatus('local', 'ef_dora', storage).state).toBe('downloaded');
  });
  it('automatic engine choice still only picks free in-browser engines', () => {
    const r = R.selectProvider({ language: 'fr', provider: 'local', caps: { wasm: true, webgpu: false, wasmSimd: true }, storage: memory() });
    expect(r).toMatchObject({ ok: true, provider: 'local', voice: 'ff_siwis' });
    expect(r.sizeMB).toBe(LOCAL_MODEL_MB + PHONEMIZER_MB);
    expect(R.selectProvider({ language: 'ja', provider: 'local', caps: { wasm: true }, storage: memory() }).ok).toBe(false);
  });
});

describe('CSV Voice column and per-line voices', () => {
  const rec = (id, language, voice) => ({ id, label: id, variables: { first_name: 'Ana' }, language, voice, source: 'csv' });
  const cfg = { script: 'Hola {{first_name}}', visualTemplates: [], maxChars: 300, defaultLanguage: 'en', provider: 'local', languages: R.providerLanguages('local') };
  it('the voice column accepts a Kokoro voice of the row language and refuses a mismatch or a turned-off voice, never swapping it', () => {
    const [ok, wrongLang, off, unknown] = checkRecipients([rec('a', 'es', 'ef_dora'), rec('b', 'es', 'af_heart'), rec('c', 'ja', 'jf_alpha'), rec('d', 'fr', 'nope')], cfg);
    expect(ok.problems).toEqual([]);
    expect(wrongLang.problems.join(' ')).toMatch(/does not speak Spanish/);
    expect(off.problems.join(' ')).toMatch(/cannot speak|pyopenjtalk/);
    expect(unknown.problems.join(' ')).toMatch(/not one of/);
  });
  it('a per-line voice is the same check: the Spanish voice list holds only Spanish Kokoro voices', () => {
    expect(R.voicesFor('local', 'es').every(([id]) => R.checkChoice({ provider: 'local', voice: id, language: 'es' }).ok)).toBe(true);
    expect(R.voicesFor('local', 'es').some(([id]) => id === 'ff_siwis')).toBe(false);
  });
});

describe('phonemes', () => {
  it('maps eSpeak IPA to symbols Kokoro knows', () => {
    expect(toKokoroPhonemes('ˈola_ aɾa.\n(en)tʃiko dʒa t͡ʃi rr x ɬ nʲ')).toBe('ˈola aɾa. ʧiko ʤa ʧi ɹɹ k l nj');
  });
  it('keeps punctuation (eSpeak drops it): each clause is phonemized alone and the marks go back after it', () => {
    const ipa = (p) => `<${p}>`;
    expect(phonemizeClauses('Hola Ana, este video. ¿Listo?', ipa)).toBe('<Hola Ana>, <este video>. <Listo>?');
    expect(phonemizeClauses('नमस्ते। ठीक है', ipa)).toBe('<नमस्ते>. <ठीक है>');
    expect(phonemizeClauses('  ... ', ipa)).toBe('...');
    expect(phonemizeClauses('Wait!!! Really?!', ipa)).toBe('<Wait>!!! <Really>?!');
  });
  it('picks the eSpeak voice per language and refuses what has no JavaScript front end', () => {
    expect(espeakVoiceFor('ef_dora')).toBe('es');
    expect(espeakVoiceFor('ff_siwis')).toBe('fr');
    expect(espeakVoiceFor('pm_alex')).toBe('pt-br');
    expect(Object.keys(KOKORO_ESPEAK_VOICE).sort()).toEqual(['es', 'fr', 'hi', 'it', 'pt']);
    expect(() => espeakVoiceFor('jf_alpha')).toThrow(/pyopenjtalk/);
    expect(() => espeakVoiceFor('zf_xiaobei')).toThrow(/pypinyin/);
    expect(() => espeakVoiceFor('af_heart')).toThrow(/English/);
  });
  it('Hindi sentences are split at the danda', () => {
    expect(chunkText('नमस्ते। आप कैसे हैं? ठीक हूँ।', 12).length).toBeGreaterThan(1);
  });
});

describe('consent first, then the worker', () => {
  beforeEach(() => vi.clearAllMocks());
  it('asks with the size before anything is fetched; a no stops it and never starts the worker', async () => {
    const storage = memory(); const confirmDownload = vi.fn(async () => false);
    await expect(ensurePhonemizerConsent({ confirmDownload, storage })).rejects.toMatchObject({ name: 'AbortError' });
    expect(confirmDownload).toHaveBeenCalledWith({ sizeMB: 24, what: 'phonemizer' });
    expect(storage.getItem(PHONEMIZER_FLAG)).toBeNull();
  });
  it('a yes continues, and once the data is stored it is not asked again', async () => {
    const storage = memory(); const confirmDownload = vi.fn(async () => true);
    await ensurePhonemizerConsent({ confirmDownload, storage });
    const run = vi.fn(async () => ({ phonemes: 'ˈola' }));
    expect(await phonemize('Hola', 'ef_dora', { run, storage })).toBe('ˈola');
    expect(run).toHaveBeenCalledWith('phonemize', { text: 'Hola', voice: 'es' }, expect.anything());
    expect(storage.getItem(PHONEMIZER_FLAG)).toBe('1');
    await ensurePhonemizerConsent({ confirmDownload, storage });
    expect(confirmDownload).toHaveBeenCalledTimes(1);
  });
  it('the local engine asks for the phonemizer before the voice model, and an English voice never asks', async () => {
    vi.resetModules();
    const order = [];
    vi.doMock('../../../../features/personalization/shared/personalization/localAI/voice/LocalVoiceEngine', () => ({
      LocalVoiceEngine: class { modelState() { order.push('model-state'); return { consent: false }; } async prepare() { order.push('prepare'); } async synthesize() { return { samples: new Float32Array(10), sampleRate: 24000 }; } toWav() { return new Blob(['w']); } cancelAll() {} },
    }));
    vi.doMock('../../../../features/personalization/shared/personalization/localAI/voice/voiceCache', () => ({ idbStore: () => ({}) }));
    vi.doMock('../../../../cinegen/lib/local-ai/audio-runtime', () => ({ getAudioModelManager: () => ({}) }));
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
    const { generateLocalSpeech } = await import('../localSpeech.js');
    const asked = [];
    const confirmDownload = vi.fn(async (i) => { asked.push(i); order.push(`confirm:${i.what || 'model'}`); return false; });
    await expect(generateLocalSpeech({ text: 'Hola', voice: 'ef_dora' }, { confirmDownload })).rejects.toMatchObject({ name: 'AbortError' });
    expect(order).toEqual(['confirm:phonemizer']); // declined first: no model state, no prepare, no download
    expect(asked[0]).toMatchObject({ sizeMB: 24 });
    await expect(generateLocalSpeech({ text: 'Hi', voice: 'af_heart' }, { confirmDownload })).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked.filter((i) => i.what === 'phonemizer')).toHaveLength(1); // English voice: only the model prompt
    await expect(generateLocalSpeech({ text: 'こんにちは', voice: 'jf_alpha' }, { confirmDownload })).rejects.toThrow(/pyopenjtalk/);
    expect(asked).toHaveLength(2); // Japanese is refused with its reason before any prompt
    vi.doUnmock('../../../../features/personalization/shared/personalization/localAI/voice/LocalVoiceEngine');
  });
});

describe('Kokoro runtime routing', () => {
  it('English text goes straight to kokoro-js; a Spanish voice goes text -> phonemizer -> tokenizer -> generate_from_ids', async () => {
    const tts = {
      generate: vi.fn(async () => ({ audio: new Float32Array(240).fill(0.1), sampling_rate: 24000 })),
      tokenizer: vi.fn(() => ({ input_ids: 'IDS' })),
      generate_from_ids: vi.fn(async () => ({ audio: new Float32Array(480).fill(0.1), sampling_rate: 24000 })),
    };
    const rt = kokoroRuntime(tts);
    const io = { signal: new AbortController().signal, onProgress: () => {} };
    const en = await rt.generate({ kind: 'tts', text: 'Hello there.', voice: 'af_heart', speed: 1 }, io);
    expect(tts.generate).toHaveBeenCalledTimes(1); expect(tts.generate_from_ids).not.toHaveBeenCalled();
    expect(en.sampleRate).toBe(24000);
    await expect(rt.generate({ kind: 'tts', text: 'Hola.', voice: 'jf_alpha', speed: 1 }, io)).rejects.toThrow(/pyopenjtalk/);
    expect(tts.generate_from_ids).not.toHaveBeenCalled();
  });
});
