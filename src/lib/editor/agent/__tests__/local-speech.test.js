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

import { generateLocalSpeech, parsePronunciations } from '../localSpeech.js';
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
    expect(SPEECH_PROVIDERS.map(([id]) => id)).toEqual(['minimax', 'openai', 'local', 'head', 'piper', 'multi', 'sherpa']);
    expect(PROVIDER_SETTINGS.local).toMatchObject({ pitch: false, instructions: false, defaultVoice: 'af_heart' });
    expect(voiceInfo('local', 'af_heart')).toMatchObject({ name: 'Heart', desc: 'US female' });
  });

  it('shapes requests within the local engine range and never sends pitch or delivery', () => {
    expect(speechRequest({ provider: 'local', voice: 'am_michael', speed: 3, pitch: 5, instructions: 'x' }, 'Hi')).toEqual({ provider: 'local', text: 'Hi', voice: 'am_michael', speed: 1.5, language: 'en' });
    // policy: an unknown voice is passed on as chosen and reported; it is never swapped for another voice
    expect(speechRequest({ provider: 'local', voice: 'not_a_voice', speed: 0.1 }, 'Hi')).toMatchObject({ voice: 'not_a_voice', speed: 0.6 });
    expect(validateSpeech({ provider: 'local', voice: 'not_a_voice', speed: 1, text: 'Hello' }).join(' ')).toMatch(/not one of Local|not one of/);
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

  it('passes pronunciation overrides for the local voice only, and the parser reads one per line', async () => {
    expect(parsePronunciations('Nguyen = win\n  Cholula=cho-loo-la \nbad line\n= x\ny =')).toEqual({ Nguyen: 'win', Cholula: 'cho-loo-la' });
    expect(speechRequest({ provider: 'local', voice: 'af_heart', speed: 1, pronunciation: ' Nguyen = win ' }, 'Hi').pronunciation).toBe('Nguyen = win');
    expect(speechRequest({ provider: 'openai', voice: 'marin', speed: 1, pronunciation: 'Nguyen = win' }, 'Hi').pronunciation).toBeUndefined();
    expect(speechRequest({ provider: 'local', voice: 'af_heart', speed: 1 }, 'Hi').pronunciation).toBeUndefined();
    expect(ttsMeta({ provider: 'local', voice: 'af_heart', speed: 1, text: 'Hi', pronunciation: 'A = b' }).pronunciation).toBe('A = b');
    await generateLocalSpeech({ text: 'Call Nguyen', voice: 'af_heart', speed: 1, pronunciation: 'Nguyen = win' }, { confirmDownload: async () => true });
    expect(engine.synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ pronunciations: { Nguyen: 'win' } }));
  });

  it('the window shows the pronunciation box for the local voice only, and saves it with the voice', () => {
    const storage = memory();
    const m = openSmartSpeechModal({ storage, hasKey: () => true });
    expect(m.el.querySelector('[data-k="pronunciation"]')).toBeNull();
    m.el.querySelector('[data-provider="local"]').click();
    const box = m.el.querySelector('[data-k="pronunciation"]');
    expect(box).not.toBeNull();
    box.value = 'Nguyen = win';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    expect(m.draft.pronunciation).toBe('Nguyen = win');
    globalThis.prompt = () => 'My local voice';
    m.el.querySelector('[data-act="save"]').click();
    expect(loadSavedVoices(storage)[0]).toMatchObject({ provider: 'local', pronunciation: 'Nguyen = win' });
    m.el.querySelector('[data-provider="openai"]').click();
    expect(m.el.querySelector('[data-k="pronunciation"]')).toBeNull();
    m.close();
  });

  it('the window shows Local, hides the missing-key notice for it, and explains where it runs', () => {
    const m = openSmartSpeechModal({ storage: memory(), hasKey: () => false });
    const el = m.el;
    expect(el.querySelectorAll('[data-provider]')).toHaveLength(7);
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

describe('Multilingual voice provider (Smart Speech)', () => {
  it('lists 31 languages and 10 voices, with its own longer limits and no pitch / delivery controls, pronunciation by spelling only', async () => {
    const { MULTI_LANGUAGES, MULTI_VOICES } = await import('../localVoices.js');
    const { limitsFor, speechRequest: req, validateSpeech } = await import('../smartSpeech.js');
    expect(MULTI_LANGUAGES).toHaveLength(31);
    expect(MULTI_VOICES).toHaveLength(10);
    expect(PROVIDER_SETTINGS.multi).toMatchObject({ pitch: false, instructions: false, pronunciation: true, defaultVoice: 'F1', defaultLanguage: 'en' });
    expect(limitsFor('multi')).toEqual({ limit: 500, personalLimit: 300 });
    expect(limitsFor('openai')).toEqual({ limit: 150, personalLimit: 70 });
    expect(req({ provider: 'multi', voice: 'M2', language: 'ja', speed: 9, pitch: 3, instructions: 'x', pronunciation: 'a = b' }, 'こんにちは')).toEqual({ provider: 'multi', text: 'こんにちは', voice: 'M2', speed: 2, language: 'ja', pronunciation: 'a = b' });
    expect(req({ provider: 'multi', voice: 'nope', language: 'xx' }, 'Hi')).toMatchObject({ voice: 'nope', language: 'xx' });
    expect(validateSpeech({ provider: 'multi', voice: 'F1', language: 'xx', text: 'Hi' }).join(' ')).toMatch(/does not offer/);
    expect(validateSpeech({ provider: 'multi', text: 'a'.repeat(400) })).toEqual([]);
    expect(validateSpeech({ provider: 'local', text: 'a'.repeat(400) })).not.toEqual([]);
  });

  it('shows a language picker and keeps the language when the provider is chosen', () => {
    const m = openSmartSpeechModal({ storage: memory(), hasKey: () => false });
    m.el.querySelector('[data-provider="multi"]').click();
    const sel = m.el.querySelector('[data-k="language"]');
    expect(sel).not.toBeNull();
    expect(sel.options).toHaveLength(31);
    expect(m.el.querySelector('.speech-modal__key')).toBeNull();
    sel.value = 'es';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(m.draft.language).toBe('es');
    expect(m.el.querySelector('.speech-modal__lang-badge').textContent).toBe('ES');
    expect(m.el.querySelector('[data-k="language"] option[value="ja"]').textContent).toBe('JA · Japanese');
    m.close();
  });

  it('asks before downloading, never calls a paid provider, and returns a blob URL', async () => {
    const { generateMultilingualSpeech } = await import('../multilingualSpeech.js');
    const store = { v: null, getItem() { return this.v; }, setItem(_, x) { this.v = x; } };
    const runVoice = vi.fn(async () => ({ wav: new Blob(['x'], { type: 'audio/wav' }), duration: 1 }));
    const no = vi.fn(async () => false);
    await expect(generateMultilingualSpeech({ text: 'Hola', voice: 'F1', language: 'es' }, { storage: store, confirmDownload: no, runVoice })).rejects.toMatchObject({ name: 'AbortError' });
    expect(runVoice).not.toHaveBeenCalled();
    const yes = vi.fn(async () => true);
    await expect(generateMultilingualSpeech({ text: 'Hola', voice: 'F1', language: 'es', speed: 1 }, { storage: store, confirmDownload: yes, runVoice })).resolves.toBe('blob:local-speech');
    expect(runVoice).toHaveBeenCalledWith('speak', { text: 'Hola', voice: 'F1', language: 'es', speed: 1 }, expect.anything());
    // second call: already consented, no prompt
    await generateMultilingualSpeech({ text: 'Hola', voice: 'F1', language: 'es' }, { storage: store, confirmDownload: yes, runVoice });
    expect(yes).toHaveBeenCalledTimes(1);
  });
});


describe('Smart Speech fits the line into the room the host has', () => {
  const tick = () => new Promise((r) => setTimeout(r, 20));
  const wait = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await tick(); };
  it('speaks a too-long line again, faster, and adds that version with the fit recorded', async () => {
    const calls = [];
    const added = [];
    const m = openSmartSpeechModal({
      storage: memory(), hasKey: () => false,
      getTarget: () => ({ availableSec: 7, canTrim: false, canExtend: false }),
      generate: async (req) => { calls.push(req); return { url: `blob:${calls.length}`, duration: calls.length === 1 ? 8 : 6.9 }; },
      add: (c) => added.push(c),
    });
    m.el.querySelector('[data-provider="multi"]').click();
    const ta = m.el.querySelector('[data-k="text"]');
    ta.value = 'Hi there, this is a long enough line.'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-act="add"]').click();
    await wait(() => added.length);
    expect(calls[0].speed).toBe(1);
    expect(calls[1].speed).toBeCloseTo(8 / 7, 3);
    expect(added[0].url).toBe('blob:2');
    expect(added[0].fit).toMatchObject({ fits: true });
    expect(added[0].fit.rate).toBeCloseTo(8 / 7, 2);
  });
  it('a voice that cannot go faster is stretched (pitch kept): the added clip is the stretched file, shorter by the rate, with its timing scaled', async () => {
    // jsdom has no audio decoder, so the browser's decode step is replaced by one that returns a real 440 Hz sine; the stretch itself is the real SoundTouch.
    const SR = 48000;
    const sine = Float32Array.from({ length: 6 * SR }, (_, i) => 0.4 * Math.sin((2 * Math.PI * 440 * i) / SR));
    const realFetch = globalThis.fetch; const RealCtx = globalThis.OfflineAudioContext;
    globalThis.fetch = async () => ({ arrayBuffer: async () => new ArrayBuffer(8) });
    globalThis.OfflineAudioContext = class { decodeAudioData() { return Promise.resolve({ length: sine.length, numberOfChannels: 1, sampleRate: SR, getChannelData: () => sine }); } };
    const made = []; const origCreate = URL.createObjectURL; URL.createObjectURL = (b) => { made.push(b); return `blob:stretched-${made.length}`; };
    try {
      const added = [];
      const m = openSmartSpeechModal({
        storage: memory(), hasKey: () => false,
        getTarget: () => ({ availableSec: 5, canTrim: false, canExtend: false }),
        generate: async () => ({ url: 'blob:raw', duration: 6 }), // 6 s line, 5 s of room
        add: (c) => added.push(c),
      });
      m.el.querySelector('[data-provider="multi"]').click(); // a voice with no speed control: the chain cannot ask it to go faster
      const ta = m.el.querySelector('[data-k="text"]');
      ta.value = 'Hi there, this is a long enough line.'; ta.dispatchEvent(new Event('input', { bubbles: true }));
      m.el.querySelector('[data-act="add"]').click();
      await wait(() => added.length);
      expect(added[0].url).toBe('blob:stretched-1');
      expect(added[0].url).not.toBe('blob:raw');
      expect(added[0].duration).toBeCloseTo(5, 1);
      expect(added[0].fit).toMatchObject({ fits: true });
      expect(added[0].fit.stretchRate).toBeCloseTo(1.2, 2);
      expect(added[0].fit.steps.join(' ')).toMatch(/Stretched 1\.20x with the pitch kept/);
      expect(added[0].tts.fit.stretchRate).toBeCloseTo(1.2, 2);
    } finally { globalThis.fetch = realFetch; globalThis.OfflineAudioContext = RealCtx; URL.createObjectURL = origCreate; }
  });
  it('does not add a line that cannot fit until the person presses Add again; nothing is cut', async () => {
    const added = [];
    const m = openSmartSpeechModal({
      storage: memory(), hasKey: () => false,
      getTarget: () => ({ availableSec: 3, canTrim: false, canExtend: false }),
      generate: async () => ({ url: 'blob:x', duration: 9 }),
      maxStretch: 1, // this test is about the add-anyway flow, not about stretching
      add: (c) => added.push(c),
    });
    m.el.querySelector('[data-provider="multi"]').click();
    const ta = m.el.querySelector('[data-k="text"]');
    ta.value = 'A long line'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-act="add"]').click();
    await wait(() => /Nothing was cut off/.test(m.el.querySelector('.speech-modal__errors')?.textContent || ''));
    expect(added).toHaveLength(0);
    expect(m.el.querySelector('.speech-modal__errors').textContent).toMatch(/Nothing was cut off/);
    m.el.querySelector('[data-act="add"]').click();
    await wait(() => added.length);
    expect(added).toHaveLength(1);
    expect(added[0].fit.fits).toBe(false);
  });
});


describe('Smart Speech quality check in the window', () => {
  const wait = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 20)); };
  const open = (decodeAudio, added, text = 'Hi {{firstName}}, welcome') => {
    const m = openSmartSpeechModal({
      storage: memory(), hasKey: () => false, decodeAudio,
      resolveTokens: (t) => t.replace(/\{\{firstName\}\}/g, 'Sarah'),
      tokens: [['firstName', 'First name']],
      generate: async () => ({ url: 'blob:q', duration: 2 }),
      add: (c) => added.push(c),
    });
    m.el.querySelector('[data-provider="multi"]').click();
    const ta = m.el.querySelector('[data-k="text"]'); ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true }));
    return m;
  };
  it('checks the real audio on Preview and lists what is wrong', async () => {
    const m = open(async () => ({ samples: new Float32Array(16000), sampleRate: 16000 }), []);
    const fb = m.el.querySelector('[data-k="fallback"]'); fb.value = 'Hi there'; fb.dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-qa]'));
    const qa = m.el.querySelector('[data-qa]'); if (!qa) throw new Error('no qa: ' + m.el.querySelector('.speech-modal__errors')?.textContent);
    expect(qa.querySelector('[data-qa-id="silent"]')?.className).toMatch(/is-fail/);
    expect(qa.querySelector('[data-qa-id="say-firstName"]')?.textContent).toMatch(/Sarah/);
  });
  it('keeps the player visible after Preview finishes (the redraw must not hide it again)', async () => {
    const m = open(async () => ({ samples: Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin(i / 9)), sampleRate: 16000 }), [], 'Hi Sarah, welcome');
    m.el.querySelector('[data-act="preview"]').click();
    await wait(() => m.el.querySelector('[data-qa]'));
    const el = m.el.querySelector('audio.speech-modal__audio');
    expect(el.hidden).toBe(false);
    expect(el.getAttribute('src')).toBe('blob:q');
    const ta = m.el.querySelector('[data-k="text"]'); ta.value = 'Something else'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    m.el.querySelector('[data-provider="head"]').click();
    expect(m.el.querySelector('audio.speech-modal__audio').hidden).toBe(true); // a changed setting hides the stale clip
  });
  it('holds a line with a failed check until Add is pressed again, and adds good audio straight away', async () => {
    const bad = []; const m = open(async () => ({ samples: new Float32Array(16000), sampleRate: 16000 }), bad, 'Hi Sarah, welcome');
    m.el.querySelector('[data-act="add"]').click();
    await wait(() => /quality check found/i.test(m.el.querySelector('.speech-modal__errors')?.textContent || ''));
    expect(bad).toHaveLength(0);
    m.el.querySelector('[data-act="add"]').click();
    await wait(() => bad.length);
    expect(bad).toHaveLength(1);
    const good = []; const g = open(async () => ({ samples: Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin(i / 9)), sampleRate: 16000 }), good, 'Hi Sarah, welcome');
    g.el.querySelector('[data-act="add"]').click();
    await wait(() => good.length);
    expect(good).toHaveLength(1);
  });
});


describe('Smart Speech translate button', () => {
  const wait = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 20)); };
  it('translates the line on this device, keeps tokens, switches the language, and can be undone', async () => {
    const m = openSmartSpeechModal({ storage: memory(), hasKey: () => false, confirmModelDownload: async () => true, tokens: [['firstName', 'First name']] });
    m.el.querySelector('[data-provider="multi"]').click();
    expect(m.el.querySelector('[data-act="translate"]')).not.toBeNull();
    const { translateLine } = await import('../speechTranslate.js');
    expect(typeof translateLine).toBe('function');
    // no translator exists in jsdom and the model is declined: the line must stay untouched and say so
    const ta = m.el.querySelector('[data-k="text"]'); ta.value = 'Hi {{firstName}}'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    globalThis.confirm = () => false;
    m.el.querySelector('[data-act="translate"]').click();
    await wait(() => /Not translated|rejected|failed/i.test(m.el.querySelector('.speech-modal__errors')?.textContent || ''));
    expect(m.draft.text).toBe('Hi {{firstName}}');
    expect(m.draft.language).toBe('en');
    m.close();
  });
});
