import { describe, expect, it, vi } from 'vitest';
import { generatePiperSpeech } from '../piperSpeech.js';
import { PIPER_VOICE_ROWS, PIPER_LANGUAGES, piperVoiceMB } from '../piperVoices.js';
import { PROVIDER_SETTINGS, speechRequest, validateSpeech } from '../smartSpeech.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:x';
const run = vi.fn(async () => ({ wav: new Blob([new Uint8Array(4)], { type: 'audio/wav' }) }));

describe('Piper provider', () => {
  it('has the generated catalogue: 124 voices in 34 languages including Arabic and Chinese', () => {
    expect(PIPER_VOICE_ROWS.length).toBe(124);
    expect(PIPER_LANGUAGES.length).toBe(34);
    const codes = PIPER_LANGUAGES.map(([c]) => c);
    expect(codes).toEqual(expect.arrayContaining(['ar', 'zh', 'es', 'de', 'ru']));
    expect(PROVIDER_SETTINGS.piper.voices.length).toBe(124);
  });
  it('refuses a voice of another language instead of swapping it', () => {
    const req = speechRequest({ provider: 'piper', voice: 'en_US-lessac-medium', language: 'ar', speed: 1 }, 'مرحبا');
    expect(req.voice).toBe('en_US-lessac-medium');
    expect(validateSpeech({ provider: 'piper', voice: 'en_US-lessac-medium', language: 'ar', text: 'مرحبا' }).join(' ')).toMatch(/does not speak Arabic/);
    expect(speechRequest({ provider: 'piper', voice: 'es_ES-davefx-medium', language: 'es', speed: 5 }, 'Hola')).toMatchObject({ voice: 'es_ES-davefx-medium', speed: 1.6, language: 'es' });
  });
  it('asks per voice with its size, remembers the yes, and generates', async () => {
    const storage = store(); const confirmDownload = vi.fn(async () => true);
    const url = await generatePiperSpeech({ text: 'Hola', voice: 'es_ES-davefx-medium' }, { storage, confirmDownload, run });
    expect(url).toBeTruthy();
    expect(confirmDownload).toHaveBeenCalledWith(expect.objectContaining({ sizeMB: piperVoiceMB('es_ES-davefx-medium') }));
    await generatePiperSpeech({ text: 'Hola', voice: 'es_ES-davefx-medium' }, { storage, confirmDownload, run });
    expect(confirmDownload).toHaveBeenCalledTimes(1);
    await generatePiperSpeech({ text: 'Hallo', voice: 'de_DE-thorsten-medium' }, { storage, confirmDownload, run });
    expect(confirmDownload).toHaveBeenCalledTimes(2);
  });
  it('stops when the person declines and when cancelled', async () => {
    const r = vi.fn();
    await expect(generatePiperSpeech({ text: 'x', voice: 'es_ES-davefx-medium' }, { storage: store(), confirmDownload: async () => false, run: r })).rejects.toThrow(/not downloaded/);
    expect(r).not.toHaveBeenCalled();
    const c = new AbortController(); c.abort();
    await expect(generatePiperSpeech({ text: 'x', voice: 'es_ES-davefx-medium' }, { signal: c.signal, run: r })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
