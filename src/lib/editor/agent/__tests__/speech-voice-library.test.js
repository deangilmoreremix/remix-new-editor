// The voice library inside the Smart Speech window, driven through the real window DOM: what is clicked, what reaches generate() and add().
// Voice and timeline are test doubles here (wiring and rules, not audio); the real-browser run is tests/e2e/smart-speech-extra-I-voice-library.spec.js.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../speechTiming.js', () => ({
  buildTtsTiming: vi.fn(async ({ script }) => ({ source: 'transcribed', verified: true, confidence: 0.8, words: String(script).split(/\s+/).filter(Boolean).map((w, i) => ({ word: w, startSec: i * 0.4, endSec: i * 0.4 + 0.35 })), captions: [] })),
  transcribeAudioUrl: vi.fn(async () => ({ text: '', words: [] })),
}));

import { openSmartSpeechModal } from '../smartSpeechModal.js';
import * as L from '../speechVoiceLibrary.js';
import { listVoices, providerDef } from '../speechRegistry.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const click = (el, sel) => { const n = el.querySelector(sel); if (!n) throw new Error(`missing ${sel}`); n.click(); };
const type = (el, sel, v) => { const t = el.querySelector(sel); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
const pick = (el, sel, v) => { const t = el.querySelector(sel); t.value = v; t.dispatchEvent(new Event('change', { bubbles: true })); };
const kit = (extra = {}) => {
  const storage = extra.storage ?? memory();
  const generate = vi.fn(async (req) => ({ url: `https://a/${encodeURIComponent(req.text)}.mp3`, duration: 2 }));
  const add = vi.fn();
  const m = openSmartSpeechModal({ generate, add, storage, toast: vi.fn(), tokens: [], resolveTokens: (t) => t, ...extra });
  return { m, el: m.el, generate, add, storage };
};
const open = (el) => click(el, '[data-act="open-voices"]');
const rows = (el) => [...el.querySelectorAll('[data-vl-row]')].map((r) => r.dataset.vlRow);
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('pure library functions', () => {
  const all = listVoices();
  it('search and filters combine, and only offer values that exist', () => {
    expect(L.filterVoices(all, { q: 'emma' }).map((v) => v.key)).toEqual(['local:bf_emma', 'sherpa:kokoro-multi/bf_emma']); // the same Kokoro voice also runs through Sherpa-ONNX
    expect(L.filterVoices(all, { language: 'ja' }).every((v) => v.languages.includes('ja'))).toBe(true);
    expect(L.filterVoices(all, { accent: 'British', gender: 'female', execution: 'local', provider: 'local' }).map((v) => v.id).sort()).toEqual(['bf_alice', 'bf_emma', 'bf_isabella', 'bf_lily']);
    expect(L.filterVoices(all, { execution: 'worker' }).every((v) => ['chatterbox', 'qwen3'].includes(v.provider))).toBe(true);
    expect(L.filterVoices(all, { style: 'Calm' }).every((v) => v.styles.includes('Calm'))).toBe(true);
    expect(L.filterVoices(all, { style: 'Calm' }).some((v) => v.execution === 'local')).toBe(false); // free engines have no style control
    const f = L.facets(all);
    expect(f.styles).toContain('Calm');
    expect(f.languages.map((l) => l.code)).toContain('pl');
  });
  it('download state filter follows the registry', () => {
    const st = { getItem: (k) => (k === 'remix.smartSpeech.multiModelOk' ? '1' : null), setItem() {} };
    const got = L.filterVoices(all, { download: 'downloaded' }, st);
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((v) => v.provider === 'multi')).toBe(true);
  });
  it('favorites, recents and defaults persist in storage', () => {
    const s = memory();
    L.toggleFavorite('piper:en_US-amy-medium', s);
    L.noteUsed('local:af_heart', 'en', s); L.noteUsed('local:bf_emma', 'en', s); L.noteUsed('local:af_heart', 'en', s);
    L.setLanguageDefault('en', 'local:bf_emma', s);
    L.setProjectDefault('p1', 'piper:en_US-amy-medium', s);
    const lib = L.loadLibrary(s);
    expect(lib.favorites).toEqual(['piper:en_US-amy-medium']);
    expect(lib.recent.map((r) => r.key)).toEqual(['local:af_heart', 'local:bf_emma']);
    expect(L.defaultVoiceFor({ language: 'en', projectId: 'p1' }, s)).toEqual({ key: 'piper:en_US-amy-medium', source: 'project' });
    expect(L.defaultVoiceFor({ language: 'en', projectId: 'p2' }, s)).toEqual({ key: 'local:bf_emma', source: 'language' });
    expect(L.defaultVoiceFor({ language: 'fr', projectId: 'p2' }, s)).toBeNull();
  });
  it('recommendations come from what engines can do, and say so when nothing can', () => {
    expect(L.recommend('sync', all, {}).voices.every((v) => v.provider === 'head')).toBe(true);
    expect(L.recommend('smallest', all, {}).voices[0].modelMB).toBeLessThanOrEqual(L.recommend('smallest', all, {}).voices.at(-1).modelMB);
    const none = L.recommend('style:Calm', all.filter((v) => v.execution === 'local'), {});
    expect(none.voices).toEqual([]);
    expect(none.why).toMatch(/No voice can do this/);
  });
});

describe('the library in the window', () => {
  it('opens inside the same window, searches, filters, and lists voices from the registry', () => {
    const { el } = kit();
    open(el);
    expect(el.querySelectorAll('.speech-modal__dialog')).toHaveLength(1);
    const total = rows(el).length;
    expect(total).toBe(30); // first page
    type(el, '[data-vl="q"]', 'emma');
    expect(rows(el)).toEqual(['local:bf_emma', 'sherpa:kokoro-multi/bf_emma']);
    type(el, '[data-vl="q"]', '');
    pick(el, '[data-vl-f="language"]', 'ja');
    expect(rows(el).every((k) => k.startsWith('local:j') || k.startsWith('multi:') || k.startsWith('chatterbox:') || k.startsWith('qwen3:'))).toBe(true);
    pick(el, '[data-vl-f="execution"]', 'local');
    expect(new Set(rows(el).map((k) => k.split(':')[0]))).toEqual(new Set(['local', 'multi']));
  });
  it('previews with your own text through the voice\'s own engine, without changing the line', async () => {
    const { el, generate, m } = kit();
    open(el);
    pick(el, '[data-vl-f="provider"]', 'piper');
    type(el, '[data-vl="q"]', 'amy medium');
    type(el, '[data-vl="text"]', 'Check this out');
    click(el, '[data-vl-row="piper:en_US-amy-medium"] [data-vl-act="preview"]');
    await vi.waitFor(() => expect(generate).toHaveBeenCalled());
    expect(generate.mock.calls[0][0]).toMatchObject({ provider: 'piper', voice: 'en_US-amy-medium', language: 'en', text: 'Check this out' });
    expect(m.draft.provider).toBe('minimax'); // previewing does not switch the window's voice
    await vi.waitFor(() => expect(el.querySelector('[data-vl-audio]')).toBeTruthy());
  });
  it('previews with a sample line in the voice\'s own language when no text is typed', async () => {
    const { el, generate } = kit();
    open(el);
    pick(el, '[data-vl-f="language"]', 'es');
    click(el, '[data-vl-row="piper:es_MX-ald-medium"] [data-vl-act="preview"]');
    await vi.waitFor(() => expect(generate).toHaveBeenCalled());
    expect(generate.mock.calls[0][0]).toMatchObject({ provider: 'piper', voice: 'es_MX-ald-medium', language: 'es' });
    expect(generate.mock.calls[0][0].text).toMatch(/^Hola/);
  });
  it('A/B: sets two voices, plays each with the same text, and Use A / Use B choose', async () => {
    const { el, generate, m } = kit();
    open(el);
    type(el, '[data-vl="q"]', 'emma');
    click(el, '[data-vl-row="local:bf_emma"] [data-vl-act="slot-a"]');
    type(el, '[data-vl="q"]', 'adam');
    click(el, '[data-vl-row="local:am_adam"] [data-vl-act="slot-b"]');
    type(el, '[data-vl="text"]', 'Same words');
    click(el, '[data-vl-act="play-b"]');
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    expect(generate.mock.calls[0][0]).toMatchObject({ provider: 'local', voice: 'am_adam', text: 'Same words' });
    await vi.waitFor(() => expect(el.querySelector('[data-vl-act="play-a"]').disabled).toBe(false));
    click(el, '[data-vl-act="play-a"]');
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
    expect(generate.mock.calls[1][0]).toMatchObject({ voice: 'bf_emma', text: 'Same words' });
    click(el, '[data-vl-act="use-a"]');
    expect(m.draft).toMatchObject({ provider: 'local', voice: 'bf_emma' });
  });
  it('Use puts the voice in the line: preview and Add to timeline use it, and it becomes a recent voice', async () => {
    const { el, generate, add, m, storage } = kit();
    open(el);
    type(el, '[data-vl="q"]', 'amy medium');
    click(el, '[data-vl-row="piper:en_US-amy-medium"] [data-vl-act="use"]');
    expect(el.querySelector('[data-vlib]')).toBeNull(); // back on the line
    expect(m.draft).toMatchObject({ provider: 'piper', voice: 'en_US-amy-medium', language: 'en' });
    expect(el.querySelector('[data-notice]').textContent).toMatch(/Using Amy .*Piper/);
    type(el, '[data-k="text"]', 'Hello');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalled());
    expect(generate.mock.calls[0][0]).toMatchObject({ provider: 'piper', voice: 'en_US-amy-medium', language: 'en' });
    expect(add.mock.calls[0][0].tts).toMatchObject({ provider: 'piper', voice: 'en_US-amy-medium', language: 'en' });
    expect(L.loadLibrary(storage).recent[0].key).toBe('piper:en_US-amy-medium');
  });
  it('favorites and "recently used" tabs show what was stored; defaults per language and per project are applied on the next window', async () => {
    const storage = memory();
    const a = kit({ storage, projectId: () => 'proj-1' });
    open(a.el);
    type(a.el, '[data-vl="q"]', 'emma');
    click(a.el, '[data-vl-row="local:bf_emma"] [data-vl-act="fav"]');
    click(a.el, '[data-vl-tab="favorites"]');
    expect(rows(a.el)).toEqual(['local:bf_emma']);
    click(a.el, '[data-vl-row="local:bf_emma"] [data-vl-act="use"]');
    open(a.el);
    click(a.el, '[data-vl-act="def-project"]');
    click(a.el, '[data-vl-act="def-lang"]');
    a.m.close();
    const b = kit({ storage, projectId: () => 'proj-1' });
    expect(b.m.draft).toMatchObject({ provider: 'local', voice: 'bf_emma' });
    expect(b.el.querySelector('[data-notice]').textContent).toMatch(/default voice for this project/);
    const c = kit({ storage, projectId: () => 'proj-2' });
    expect(c.m.draft).toMatchObject({ provider: 'local', voice: 'bf_emma' }); // the English default
    expect(c.el.querySelector('[data-notice]').textContent).toMatch(/default voice for English/);
  });
  it('voices turned off by the verification run are hidden, and shown with the reason when asked', async () => {
    const { VOICE_STATUS } = await import('../speechVoiceStatus.js');
    VOICE_STATUS.disabled['local:am_santa'] = 'Whisper heard something else';
    try {
      const { el } = kit();
      open(el);
      type(el, '[data-vl="q"]', 'santa');
      expect(rows(el).sort()).toEqual(['head:am_santa', 'local:em_santa', 'local:pm_santa', 'sherpa:kokoro-multi/am_santa', 'sherpa:kokoro-multi/em_santa', 'sherpa:kokoro-multi/pm_santa']); // the same voice in the Timed engine is a different voice and stays; other Santa voices are unaffected
      el.querySelector('[data-vl="showoff"]').checked = true;
      el.querySelector('[data-vl="showoff"]').dispatchEvent(new Event('change', { bubbles: true }));
      expect(rows(el).sort()).toEqual(['head:am_santa', 'local:am_santa', 'local:em_santa', 'local:pm_santa', 'sherpa:kokoro-multi/am_santa', 'sherpa:kokoro-multi/em_santa', 'sherpa:kokoro-multi/pm_santa']);
      expect(el.querySelector('.speech-vlib__off').textContent).toMatch(/Whisper heard something else/);
      expect(el.querySelector('[data-vl-row="local:am_santa"] [data-vl-act="use"]').disabled).toBe(true);
    } finally { delete VOICE_STATUS.disabled['local:am_santa']; }
  });
  it('a preview that cannot run reports why and changes nothing (no other voice, no paid call)', async () => {
    const generate = vi.fn(async () => { throw new Error('The voice model was not downloaded.'); });
    const { el, m } = kit({ generate });
    open(el);
    type(el, '[data-vl="q"]', 'emma');
    click(el, '[data-vl-row="local:bf_emma"] [data-vl-act="preview"]');
    await vi.waitFor(() => expect(el.querySelector('[data-vl-note]').textContent).toMatch(/not downloaded/));
    expect(generate).toHaveBeenCalledTimes(1);
    expect(m.draft.provider).toBe('minimax');
  });
});

describe('voice and language for each line (modes)', () => {
  it('each line carries its own language and voice; the request, clip and caption language follow it', async () => {
    const { el, generate, add } = kit({ initialProvider: 'local' });
    click(el, '[data-mode="speakers"]');
    const segs = [...el.querySelectorAll('[data-seg]')].map((n) => n.dataset.seg);
    const ta = (id) => el.querySelector(`[data-seg-text="${id}"]`);
    ta(segs[0]).value = 'Hello there'; ta(segs[0]).dispatchEvent(new Event('input', { bubbles: true }));
    ta(segs[1]).value = 'Hola amigos'; ta(segs[1]).dispatchEvent(new Event('input', { bubbles: true }));
    // speakers mode keeps per-speaker voices; use the Scene-style per-line controls from Intro and outro instead
    click(el, '[data-mode="bookends"]');
    const bs = [...el.querySelectorAll('[data-seg]')].map((n) => n.dataset.seg);
    expect(bs.length).toBe(2);
    const set = (id, v) => { const t = el.querySelector(`[data-seg-text="${id}"]`); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
    set(bs[0], 'Hello there'); set(bs[1], 'Hola amigos');
    pick(el, `[data-seg-lang="${bs[1]}"]`, 'es');
    const sel = el.querySelector(`[data-seg-voice="${bs[1]}"]`);
    expect(sel.value).not.toBe(''); // the window said which voice speaks Spanish
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    const reqs = generate.mock.calls.map((c) => c[0]);
    expect(reqs[0]).toMatchObject({ provider: 'local', text: 'Hello there' });
    // the free Local (Kokoro) engine now has Spanish voices of its own, so the Spanish line stays on it with a Spanish voice
    expect(reqs[1]).toMatchObject({ provider: 'local', language: 'es', text: 'Hola amigos' });
    expect(reqs[1].voice).toMatch(/^e[fm]_/);
    expect(add.mock.calls[1][0].tts).toMatchObject({ language: 'es', provider: reqs[1].provider, voice: reqs[1].voice });
    expect(add.mock.calls[0][0].tts).toMatchObject({ provider: 'local', voice: 'af_heart' });
  });
  it('a line whose language the window voice cannot speak is refused, not read in the wrong language', async () => {
    const { el, generate } = kit({ initialProvider: 'local' });
    click(el, '[data-mode="bookends"]');
    const bs = [...el.querySelectorAll('[data-seg]')].map((n) => n.dataset.seg);
    const t = el.querySelector(`[data-seg-text="${bs[0]}"]`); t.value = 'Hola'; t.dispatchEvent(new Event('input', { bubbles: true }));
    const l = el.querySelector(`[data-seg-lang="${bs[0]}"]`); l.value = 'es'; l.dispatchEvent(new Event('change', { bubbles: true }));
    el.querySelector(`[data-seg-voice="${bs[0]}"]`).value = ''; el.querySelector(`[data-seg-voice="${bs[0]}"]`).dispatchEvent(new Event('change', { bubbles: true }));
    click(el, '[data-act="preview"]');
    await wait(20);
    expect(generate).not.toHaveBeenCalled();
    expect(el.querySelector('.speech-modal__errors').textContent).toMatch(/does not (speak|offer) Spanish/);
  });
});

describe('region filter (ENG-079): taken only from each voice\'s own locale, no accent quality is implied', () => {
  const all = listVoices();
  it('lists the voices of a region (Piper and any other engine that names the locale) and nothing else, and offers only regions that exist', () => {
    for (const code of ['en-GB', 'es-MX', 'pt-BR', 'pt-PT', 'es-ES', 'fr-FR', 'en-US']) {
      const got = L.filterVoices(all, { locale: code });
      expect(got.length, code).toBeGreaterThan(0);
      expect(got.every((v) => L.regionCode(v.locale) === code) && got.some((v) => v.provider === 'piper'), code).toBe(true);
    }
    expect(L.filterVoices(all, { locale: 'en_GB' }).map((v) => v.key)).toEqual(L.filterVoices(all, { locale: 'en-GB' }).map((v) => v.key)); // en_GB and en-GB are one region
    expect(L.filterVoices(all, { locale: 'es-MX' }).every((v) => v.languages.includes('es'))).toBe(true);
    expect(L.filterVoices(all, { locale: 'en-gb' }).map((v) => v.key)).toEqual(L.filterVoices(all, { locale: 'en-GB' }).map((v) => v.key)); // case does not matter
    expect(L.filterVoices(all, { locale: 'xx-YY' })).toEqual([]);
    expect(L.regionCode('en_GB')).toBe('en-GB'); expect(L.regionCode('en-gb')).toBe('en-GB'); expect(L.regionCode('es')).toBe(''); expect(L.regionCode(undefined)).toBe('');
    expect(L.facets(all).locales.every((c) => /^[a-z]{2,3}-[A-Z]{2,3}$/.test(c))).toBe(true); // one spelling per region, no bare language codes
    expect(new Set(L.facets(all).locales).size).toBe(L.facets(all).locales.length);
    expect(L.facets(all).locales).toEqual(expect.arrayContaining(['en-GB', 'en-US', 'es-MX', 'pt-BR', 'pt-PT', 'fr-FR', 'fr-FR']));
  });
  it('the window has a Region filter that narrows the list to the chosen region', () => {
    const { el } = kit();
    open(el);
    pick(el, '[data-vl-f="provider"]', 'piper');
    for (const [code, prefix] of [['en-GB', 'piper:en_GB-'], ['es-MX', 'piper:es_MX-'], ['pt-BR', 'piper:pt_BR-']]) {
      pick(el, '[data-vl-f="locale"]', code);
      expect(rows(el).length, code).toBeGreaterThan(0);
      expect(rows(el).every((k) => k.startsWith(prefix)), code).toBe(true);
    }
    pick(el, '[data-vl-f="locale"]', '');
    expect(rows(el).length).toBe(30);
  });
});

describe('pitch control (LIB-022): shown only where an engine really takes a pitch', () => {
  it('the free engines expose no pitch input in the window; only the paid MiniMax engine does', () => {
    const m = openSmartSpeechModal({ storage: memory(), hasKey: () => true });
    const el = m.el;
    const free = ['local', 'head', 'piper', 'multi', 'sherpa'];
    for (const id of free) {
      el.querySelector(`[data-provider="${id}"]`).click();
      expect(m.draft.provider, id).toBe(id);
      expect(el.querySelector('[data-k="pitch"]'), `${id} must not show a pitch slider`).toBeNull();
      expect(el.querySelector('[data-out="pitch"]'), id).toBeNull();
      expect(providerDef(id).settings.pitch, id).toBe(false);
      expect(providerDef(id).capabilities.pitch, id).toBe(false);
    }
    el.querySelector('[data-provider="minimax"]').click();
    expect(el.querySelector('[data-k="pitch"]')).not.toBeNull();
    m.close();
  });
});
