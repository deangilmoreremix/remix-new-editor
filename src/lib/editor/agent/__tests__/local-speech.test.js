import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const engine = vi.hoisted(() => ({
  consent: false,
  prepare: vi.fn(async () => { engine.consent = true; }),
  synthesize: vi.fn(async (r) => ({ samples: new Float32Array(2400).fill(0.3), sampleRate: 24000, spokenText: r.script })),
  cancelAll: vi.fn(),
}));

vi.mock('../../../../features/personalization/shared/personalization/localAI/voice/LocalVoiceEngine', () => ({
  LocalVoiceEngine: class {
    modelState() { return { consent: engine.consent }; }
    prepare(...a) { return engine.prepare(...a); }
    synthesize(...a) { return engine.synthesize(...a); }
    toWav() { return new Blob(['wav'], { type: 'audio/wav' }); }
    cancelAll() { engine.cancelAll(); }
  },
}));
vi.mock('../../../../features/personalization/shared/personalization/localAI/voice/voiceCache', () => ({ idbStore: () => ({}) }));
vi.mock('../../../../cinegen/lib/local-ai/audio-runtime', () => ({ getAudioModelManager: () => ({}) }));

import { generateLocalSpeech } from '../localSpeech.js';
import { generateAudio } from '../audioGen.js';
import { speechRequest, validateSpeech, ttsMeta, loadSavedVoices, saveVoice, SPEECH_PROVIDERS, PROVIDER_SETTINGS } from '../smartSpeech.js';
import { openSmartSpeechModal, voiceInfo } from '../smartSpeechModal.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

beforeEach(() => {
  engine.consent = false;
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:local-speech');
});
afterEach(() => { document.body.innerHTML = ''; });

describe('Local voice provider (Smart Speech)', () => {
  it('is offered next to the two cloud providers and needs no key', () => {
    expect(SPEECH_PROVIDERS.map(([id]) => id)).toEqual(['minimax', 'openai', 'local']);
    expect(PROVIDER_SETTINGS.local).toMatchObject({ pitch: false, instructions: false, defaultVoice: 'af_heart' });
    expect(voiceInfo('local', 'af_heart')).toMatchObject({ name: 'Heart', desc: 'US female' });
  });

  it('shapes requests within the local engine range and never sends pitch or delivery', () => {
    expect(speechRequest({ provider: 'local', voice: 'am_michael', speed: 3, pitch: 5, instructions: 'x' }, 'Hi')).toEqual({ provider: 'local', text: 'Hi', voice: 'am_michael', speed: 1.5 });
    expect(speechRequest({ provider: 'local', voice: 'not_a_voice', speed: 0.1 }, 'Hi')).toMatchObject({ voice: 'af_heart', speed: 0.6 });
    expect(speechRequest({ provider: 'local', voice: 'af_heart', speed: 1, cloneVoiceId: 'my_cloned_voice_1' }, 'Hi').cloneVoiceId).toBeUndefined();
    expect(validateSpeech({ provider: 'local', voice: 'af_heart', speed: 1, text: 'Hello' })).toEqual([]);
    expect(ttsMeta({ provider: 'local', voice: 'af_heart', speed: 1, text: 'Hi {{firstname}}', fallback: 'Hi there' })).toMatchObject({ provider: 'local', personalized: true });
  });

  it('saves and reloads a local voice', () => {
    const storage = memory();
    saveVoice({ name: 'Local Heart', provider: 'local', voice: 'af_heart', speed: 1 }, storage);
    expect(loadSavedVoices(storage)).toHaveLength(1);
  });

  it('does not download the model until the user says yes', async () => {
    const confirmDownload = vi.fn(async () => false);
    await expect(generateLocalSpeech({ text: 'Hi', voice: 'af_heart', speed: 1 }, { confirmDownload })).rejects.toMatchObject({ name: 'AbortError' });
    expect(confirmDownload).toHaveBeenCalledWith({ sizeMB: 93 });
    expect(engine.prepare).not.toHaveBeenCalled();
    expect(engine.synthesize).not.toHaveBeenCalled();
  });

  it('asks once, then speaks locally and returns a blob URL', async () => {
    const confirmDownload = vi.fn(async () => true);
    const url = await generateLocalSpeech({ text: 'Hi Ann', voice: 'bf_emma', speed: 1.2 }, { confirmDownload });
    expect(url).toBe('blob:local-speech');
    expect(engine.synthesize).toHaveBeenCalledWith(expect.objectContaining({ script: 'Hi Ann', voice: 'bf_emma', speed: 1.2, profile: null }));
    await generateLocalSpeech({ text: 'Again' }, { confirmDownload });
    expect(confirmDownload).toHaveBeenCalledTimes(1); // consent is remembered
  });

  it('generateAudio("tts", local) never calls the audio endpoint or needs a key', async () => {
    const fetchImpl = vi.fn();
    globalThis.confirm = vi.fn(() => true);
    const url = await generateAudio('tts', { provider: 'local', text: 'Hello', voice: 'af_heart', speed: 1 }, { fetchImpl, keyManager: { getMuapiKey: () => '', getOpenAIKey: () => '' } });
    expect(url).toBe('blob:local-speech');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a cloud provider without a key is still refused (local did not loosen it)', async () => {
    await expect(generateAudio('tts', { provider: 'openai', text: 'Hi' }, { fetchImpl: vi.fn(), keyManager: { getMuapiKey: () => '', getOpenAIKey: () => '' } })).rejects.toThrow(/OpenAI key/);
  });

  it('the window shows Local, hides the missing-key notice for it, and explains where it runs', () => {
    const m = openSmartSpeechModal({ storage: memory(), hasKey: () => false });
    const el = m.el;
    expect(el.querySelectorAll('[data-provider]')).toHaveLength(3);
    expect(el.querySelector('.speech-modal__key')).not.toBeNull(); // minimax default, no key
    el.querySelector('[data-provider="local"]').click();
    expect(m.draft.provider).toBe('local');
    expect(m.draft.voice).toBe('af_heart');
    expect(el.querySelector('.speech-modal__key')).toBeNull();
    expect(el.querySelector('.speech-modal__byok').textContent).toMatch(/free, no key/);
    expect(el.querySelector('[data-k="instructions"]')).toBeNull();
    expect(el.querySelector('[data-k="pitch"]')).toBeNull();
    m.close();
  });
});
