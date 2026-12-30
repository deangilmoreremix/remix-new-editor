// Each Smart Speech mode, driven through the real window DOM: what the person sees and clicks, what reaches generate() and add().
// The voice and the timeline are test doubles (this file proves the wiring and the rules, not audio); the browser check lives in
// tests/e2e/smart-speech-modes.spec.js.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../speechTiming.js', () => ({
  TIMING_MODEL_LABEL: 'Whisper tiny',
  TIMING_MODEL_MB: 40,
  // timing the way a recognizer would report it: one word every 0.4 s
  buildTtsTiming: vi.fn(async ({ script }) => ({ source: 'transcribed', verified: true, confidence: 0.8, words: String(script).split(/\s+/).filter(Boolean).map((w, i) => ({ word: w, startSec: i * 0.4, endSec: i * 0.4 + 0.35 })), captions: [] })),
  transcribeAudioUrl: vi.fn(async () => ({ text: 'Welcome to the shop. We sell shoes.', words: ['Welcome', 'to', 'the', 'shop.', 'We', 'sell', 'shoes.'].map((word, i) => ({ word, startSec: i * 0.5, endSec: i * 0.5 + 0.4 })) })),
}));

import { openSmartSpeechModal } from '../smartSpeechModal.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const tokens = [['firstName', 'First Name'], ['companyName', 'Company Name']];
const resolveTokens = (t) => t.replace(/\{\{\s*firstName\s*\}\}/g, 'Sarah').replace(/\{\{\s*companyName\s*\}\}/g, 'Acme Dental');
const click = (el, sel) => { const n = el.querySelector(sel); if (!n) throw new Error(`missing ${sel}`); n.click(); };
const type = (el, sel, v) => { const t = el.querySelector(sel); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
const kit = (extra = {}) => {
  const generate = vi.fn(async (req) => ({ url: `https://a/${encodeURIComponent(req.text)}.mp3`, duration: 2 }));
  const add = vi.fn();
  const m = openSmartSpeechModal({ generate, add, storage: memory(), resolveTokens, tokens, toast: vi.fn(), ...extra });
  return { m, el: m.el, generate, add };
};
const spoken = (generate) => generate.mock.calls.map((c) => c[0].text);

describe('mode selector', () => {
  it('shows only the modes this editor can run (no dead buttons)', () => {
    const { el } = kit();
    expect([...el.querySelectorAll('[data-mode]')].map((b) => b.dataset.mode)).toEqual(['add', 'speakers', 'bookends', 'write']);
    const full = kit({ transcribeSource: () => ({ url: 'u' }), personalizeWords: () => {}, sceneLines: () => ({ scenes: [] }), persistAudio: async (b) => b, setOriginalVolume: () => {}, profileFacts: () => ({ facts: [] }) });
    expect([...full.el.querySelectorAll('[data-mode]')].map((b) => b.dataset.mode)).toEqual(['add', 'replace', 'words', 'video', 'scenes', 'speakers', 'human', 'hybrid', 'bookends', 'write', 'website']);
  });
  it('the add mode is the unchanged window: Text box, one line, Add', async () => {
    const { el, generate, add } = kit();
    type(el, '[data-k="text"]', 'Hello there');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalled());
    expect(spoken(generate)).toEqual(['Hello there']);
  });
});

describe('script features in the add mode', () => {
  it('speaks links, prices and phone numbers as words and applies pronunciation overrides; the written text keeps its form', async () => {
    const { el, generate, add } = kit();
    type(el, '[data-k="text"]', 'Dr Nguyen: visit acme.com, only $19.99. Call (555) 123-4567.');
    click(el, '[data-tools] summary'); // the panel exists
    type(el, '[data-k="pron"]', 'Nguyen = win');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalled());
    expect(spoken(generate)[0]).toBe('Dr win: visit acme dot com, only 19 dollars and 99 cents. Call five five five, one two three, four five six seven.');
    expect(add.mock.calls[0][0].tts.text).toBe('Dr Nguyen: visit acme.com, only $19.99. Call (555) 123-4567.');
  });
  it('previews what will be spoken and shown, flags a missing token, and uses the fallback', async () => {
    const { m, el } = kit();
    type(el, '[data-k="text"]', 'Hi {{firstName}}, call {{phone}}');
    type(el, '[data-k="fallback"]', 'Hi there');
    const row = () => el.querySelector('[data-resolved="0"]')?.textContent || '';
    await vi.waitFor(() => expect(row()).toMatch(/Spoken: Hi there/));
    expect(row()).toMatch(/No value for \{\{phone\}\}/);
    expect(row()).toMatch(/On screen: Hi there/);
    expect(m.draft.text).toContain('{{phone}}');
  });
  it('suggests tokens while typing {{ and inserts the one picked', () => {
    const { m, el } = kit();
    const ta = el.querySelector('[data-k="text"]');
    ta.value = 'Hi {{fi';
    ta.setSelectionRange(7, 7);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const box = el.querySelector('[data-sug="main"]');
    expect(box.hidden).toBe(false);
    click(el, '[data-sug-pick="firstName"]');
    expect(m.draft.text).toBe('Hi {{firstName}}');
  });
  it('never sends an unresolved token to the voice', async () => {
    const { el, generate } = kit({ resolveTokens: (t) => t });
    type(el, '[data-k="text"]', 'Hi {{firstName}}');
    type(el, '[data-k="fallback"]', 'Hi there');
    click(el, '[data-act="preview"]');
    await vi.waitFor(() => expect(generate).toHaveBeenCalled());
    expect(spoken(generate)).toEqual(['Hi there']);
    expect(spoken(generate).join('')).not.toMatch(/\{\{/);
  });
  it('keeps versions and compares two of them', () => {
    const { el } = kit({ resolveTokens });
    type(el, '[data-k="text"]', 'First line');
    click(el, '[data-mode="speakers"]');
    click(el, '[data-mode="add"]'); // switching records "Before ..." versions
    expect(el.querySelectorAll('[data-k="verA"] option').length).toBeGreaterThanOrEqual(2);
  });
});

describe('scene modes (from the video / the timeline)', () => {
  const scenes = [
    { index: 0, startSec: 0, endSec: 4, text: 'Grand opening sale.', source: 'on-screen-text', basis: 'Read from the text on screen.', wordBudget: 10, needsConfirmation: ['50% off'] },
    { index: 1, startSec: 4, endSec: 9, text: '', source: 'placeholder', basis: 'Nothing was found in this scene.', wordBudget: 12 },
    { index: 2, startSec: 9, endSec: 14, text: 'Visit us today.', source: 'on-screen-text', basis: 'Read from the text on screen.', wordBudget: 12 },
  ];
  const sceneLines = () => ({ scenes, source: 'the test video' });
  it('Scene by scene: written lines need approval, an empty scene is filled in by the person, each clip is placed at its scene start', async () => {
    const { el, generate, add } = kit({ sceneLines, getTarget: () => ({ startSec: 0, videoSec: 14 }) });
    click(el, '[data-mode="scenes"]');
    expect(el.querySelectorAll('[data-seg]')).toHaveLength(3);
    expect(el.textContent).toMatch(/Read from the picture, not added: 50% off/);
    const ids = [...el.querySelectorAll('[data-seg]')].map((n) => n.dataset.seg);
    type(el, `[data-seg-text="${ids[1]}"]`, 'Our team is here for you.');
    click(el, '[data-act="add"]');
    expect(el.querySelector('.speech-modal__errors').textContent).toMatch(/Approve the 2 lines written for you/);
    expect(generate).not.toHaveBeenCalled();
    click(el, '[data-act="seg-approve-all"]');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(3));
    expect(spoken(generate)).toEqual(['Grand opening sale.', 'Our team is here for you.', 'Visit us today.']);
    expect(add.mock.calls.map((c) => c[0].startSec)).toEqual([0, 4, 9]);
  });
  it('writes one scene again in another wording and keeps an approved scene exactly', () => {
    const { el } = kit({ sceneLines });
    click(el, '[data-mode="scenes"]');
    const ids = [...el.querySelectorAll('[data-seg]')].map((n) => n.dataset.seg);
    click(el, `[data-seg-approve="${ids[0]}"]`);
    click(el, '[data-act="seg-regen-all"]');
    expect(el.querySelector(`[data-seg-text="${ids[0]}"]`).value).toBe('Grand opening sale.');
    expect(el.querySelector(`[data-seg-text="${ids[2]}"]`).value).toBe('Take a look: Visit us today.');
    // compare the two versions
    click(el, '[data-tools] summary');
    expect(el.querySelector('[data-diff]').innerHTML).toMatch(/<ins>|<del>/);
  });
  it('From the video: lines play one after another from the playhead', async () => {
    const { el, add } = kit({ sceneLines, getTarget: () => ({ startSec: 10, videoSec: 60 }) });
    click(el, '[data-mode="video"]');
    click(el, '[data-act="seg-approve-all"]');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    const starts = add.mock.calls.map((c) => c[0].startSec);
    expect(starts[0]).toBe(10);
    expect(starts[1]).toBeGreaterThan(starts[0] + 2);
  });
});

describe('several speakers', () => {
  it('uses the voice picked for each speaker, one clip per line, in order', async () => {
    const { el, generate, add } = kit();
    click(el, '[data-mode="speakers"]');
    const ids = [...el.querySelectorAll('[data-seg]')].map((n) => n.dataset.seg);
    type(el, `[data-seg-text="${ids[0]}"]`, 'Hello, I am the first speaker.');
    type(el, `[data-seg-text="${ids[1]}"]`, 'And I am the second.');
    const sel = el.querySelectorAll('[data-speaker-voice]');
    expect(sel).toHaveLength(2);
    sel[1].value = sel[1].options[2].value;
    sel[1].dispatchEvent(new Event('change', { bubbles: true }));
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    const voices = generate.mock.calls.map((c) => c[0].voice);
    expect(voices[0]).not.toBe(voices[1]);
    expect(add.mock.calls.map((c) => c[0].tts.speaker)).toEqual(['Speaker 1', 'Speaker 2']);
    expect(add.mock.calls[1][0].startSec).toBeGreaterThan(add.mock.calls[0][0].startSec);
  });
});

describe('personalized intro and outro', () => {
  it('voices the fallback and one variant per contact, intro at the start and outro at the end', async () => {
    const contacts = [{ id: 'c1', variables: { firstName: 'Sarah', companyName: 'Acme Dental' } }, { id: 'c2', variables: { firstName: 'Bo' } }];
    const { el, generate, add } = kit({ listContacts: () => contacts, resolveTokens: (t) => t, getTarget: () => ({ startSec: 3, videoSec: 20 }) });
    click(el, '[data-mode="bookends"]');
    expect(el.querySelectorAll('[data-seg-fallback]')).toHaveLength(2);
    click(el, '[data-act="add"]');
    expect(el.querySelector('.speech-modal__contacts')).toBeTruthy(); // the same contact step as a personalized line
    click(el, '[data-act="voice-all"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    const [intro, outro] = add.mock.calls.map((c) => c[0]);
    expect(intro.startSec).toBe(0);
    expect(outro.startSec).toBe(18); // 20 s video, 2 s line
    expect(intro.tts.fallback).toBe('Hi there, thanks for watching.');
    expect(Object.keys(intro.tts.variants || {})).toEqual(['c1']); // c2 has no company name: it hears the fallback
    expect(spoken(generate).some((t) => /\{\{/.test(t))).toBe(false);
  });
});

describe('hybrid and replace', () => {
  it('Keep original + add lowers the video sound after adding', async () => {
    const setOriginalVolume = vi.fn();
    const { el, add } = kit({ setOriginalVolume });
    click(el, '[data-mode="hybrid"]');
    type(el, '[data-k="hybridVolume"]', '0.4');
    type(el, '[data-k="text"]', 'Welcome.');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalled());
    expect(setOriginalVolume).toHaveBeenCalledWith(0.4);
  });
  it('Replace narration transcribes, lets the person edit, voices it at the original times and mutes the original', async () => {
    const setOriginalVolume = vi.fn();
    const { el, generate, add } = kit({ transcribeSource: () => ({ url: 'https://v/video.mp4' }), setOriginalVolume });
    click(el, '[data-mode="replace"]');
    click(el, '[data-act="transcribe"]');
    await vi.waitFor(() => expect(el.querySelectorAll('[data-seg]')).toHaveLength(2));
    const ids = [...el.querySelectorAll('[data-seg]')].map((n) => n.dataset.seg);
    expect(el.querySelector(`[data-seg-text="${ids[0]}"]`).value).toBe('Welcome to the shop.');
    type(el, `[data-seg-text="${ids[1]}"]`, 'We sell boots.');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    expect([...new Set(spoken(generate))]).toEqual(['Welcome to the shop.', 'We sell boots.']); // a line longer than its slot is spoken again, faster
    expect(add.mock.calls[1][0].startSec).toBeCloseTo(2, 1); // where "We" was heard
    expect(setOriginalVolume).toHaveBeenCalledWith(0);
  });
});

describe('recorded or uploaded narration', () => {
  it('adds the human file as it is, with word timing, and generates no voice', async () => {
    globalThis.URL.createObjectURL = globalThis.URL.createObjectURL || (() => 'blob:test');
    const persistAudio = vi.fn(async () => 'https://stored/narration.webm');
    const { el, generate, add } = kit({ persistAudio });
    // jsdom cannot read audio metadata: give the file a duration the way a browser would
    const realAudio = globalThis.Audio;
    globalThis.Audio = class { set src(_v) { setTimeout(() => { this.duration = 5; this.onloadedmetadata?.(); }, 0); } removeAttribute() {} pause() {} play() { return Promise.resolve(); } };
    click(el, '[data-mode="human"]');
    expect(el.querySelector('[data-act="rec-start"]')).toBeNull(); // no microphone API in this DOM: the record button is not shown
    const input = el.querySelector('[data-human-file]');
    Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([1, 2, 3])], 'my voice.webm', { type: 'audio/webm' })] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(el.querySelector('[data-human-info]')).toBeTruthy());
    type(el, '[data-k="humanScript"]', 'Hello from a real person');
    click(el, '[data-act="add-human"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalled());
    globalThis.Audio = realAudio;
    expect(generate).not.toHaveBeenCalled();
    expect(persistAudio).toHaveBeenCalled();
    expect(add.mock.calls[0][0]).toMatchObject({ url: 'https://stored/narration.webm', duration: 5, tts: { provider: 'human', human: true, text: 'Hello from a real person' } });
    expect(add.mock.calls[0][0].tts.timing.words).toHaveLength(5);
  });
});

describe('recorded narration: reduce background noise', () => {
  it('with the box ticked, the cleaned file (not the original) is timed, stored and added, and the clip says it was cleaned', async () => {
    globalThis.URL.createObjectURL = globalThis.URL.createObjectURL || (() => 'blob:test');
    const SR = 48000;
    const hiss = Float32Array.from({ length: 2 * SR }, (_, i) => 0.05 * Math.sin(i * 12.9898) * Math.cos(i * 78.233));
    const realCtx = globalThis.OfflineAudioContext; const realAudio = globalThis.Audio;
    globalThis.OfflineAudioContext = class { decodeAudioData() { return Promise.resolve({ length: hiss.length, numberOfChannels: 1, sampleRate: SR, getChannelData: () => hiss }); } };
    globalThis.Audio = class { set src(_v) { setTimeout(() => { this.duration = 2; this.onloadedmetadata?.(); }, 0); } removeAttribute() {} pause() {} play() { return Promise.resolve(); } };
    let stored = null;
    const persistAudio = vi.fn(async (blob) => { stored = blob; return 'https://stored/clean.wav'; });
    try {
      const { el, add } = kit({ persistAudio });
      click(el, '[data-mode="human"]');
      const input = el.querySelector('[data-human-file]');
      const original = new File([new Uint8Array([1, 2, 3])], 'noisy.webm', { type: 'audio/webm' });
      Object.defineProperty(input, 'files', { value: [original] });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => expect(el.querySelector('[data-human-info]')).toBeTruthy());
      const box = el.querySelector('[data-k="humanDenoise"]');
      expect(box.checked).toBe(false); // off unless asked for: nothing about the recording changes by default
      box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
      type(el, '[data-k="humanScript"]', 'Hello from a real person');
      click(el, '[data-act="add-human"]');
      await vi.waitFor(() => expect(add).toHaveBeenCalled());
      expect(stored).not.toBe(original);
      expect(stored.type).toBe('audio/wav');
      expect(stored.size).toBe(44 + hiss.length * 2); // same length as the recording: word times stay valid
      expect(add.mock.calls[0][0].tts).toMatchObject({ human: true, denoised: true });
    } finally { globalThis.OfflineAudioContext = realCtx; globalThis.Audio = realAudio; }
  });
});

describe('website facts (Scrapling)', () => {
  const facts = [
    { key: 'product:whitening', kind: 'product', name: 'Teeth whitening', imageUrl: 'https://acme.example/w.jpg', sourceUrl: 'https://acme.example/whitening' },
    { key: 'offer:expired', kind: 'offer', text: 'Half price', validUntil: '2020-01-01', sourceUrl: 'https://acme.example/o' },
    { key: 'testimonial:x', kind: 'testimonial', text: '<img src=x onerror=alert(1)> Great {{firstName}}', sourceUrl: 'https://acme.example/r' },
    { key: 'product:nosrc', kind: 'product', name: 'Unsourced thing' },
  ];
  const profileFacts = () => ({ facts, typed: { businessName: 'Acme Dental' } });
  it('lists facts unticked, blocks the ones without a source, builds only from ticked facts, and shows the picture when its words are spoken', async () => {
    const addCues = vi.fn(async () => ({}));
    const { el, generate, add } = kit({ profileFacts, addCues });
    click(el, '[data-mode="website"]');
    expect(el.querySelectorAll('[data-fact]')).toHaveLength(4);
    expect([...el.querySelectorAll('[data-fact]:checked')]).toHaveLength(0);
    expect(el.querySelector('[data-fact="product:nosrc"]').disabled).toBe(true);
    expect(el.querySelector('[data-fact="offer:expired"]').disabled).toBe(true);
    // scraped markup is text, not elements
    expect(el.querySelector('img')).toBeNull();
    expect(el.innerHTML).not.toMatch(/<img src=x/);
    const pick = el.querySelector('[data-fact="product:whitening"]');
    pick.checked = true; pick.dispatchEvent(new Event('change', { bubbles: true }));
    const t = el.querySelector('[data-fact="testimonial:x"]');
    t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true }));
    const lines = [...el.querySelectorAll('[data-seg-text]')].map((n) => n.value);
    expect(lines[0]).toBe('Welcome to Acme Dental.');
    expect(lines[1]).toBe('Take a look at Teeth whitening.');
    expect(lines[2]).toMatch(/^One customer says: “Great loved|^One customer says: “Great/);
    expect(lines.join(' ')).not.toMatch(/\{\{|<|onerror=alert/);
    expect(el.querySelector('a[href="https://acme.example/whitening"]')).toBeTruthy(); // provenance
    click(el, '[data-act="add"]');
    expect(generate).not.toHaveBeenCalled(); // written for you: approve first
    click(el, '[data-act="seg-approve-all"]');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(3));
    expect(spoken(generate).join(' ')).not.toMatch(/Unsourced|Half price|\{\{/);
    // "Teeth whitening" is the 4th..5th word of "Take a look at Teeth whitening." heard at 0.4 s per word
    await vi.waitFor(() => expect(addCues).toHaveBeenCalled());
    const [cue] = addCues.mock.calls[0][0];
    expect(cue).toMatchObject({ imageUrl: 'https://acme.example/w.jpg', kind: 'product' });
    const productAdd = add.mock.calls.find((c) => /whitening/.test(c[0].tts.text))[0];
    expect(cue.startSec).toBeCloseTo(productAdd.startSec + 4 * 0.4 - 0.08, 2);
  });
});

describe('website facts drawn on the video\'s own layers (cueLayers)', () => {
  const facts = [
    { key: 'logo:a', kind: 'logo', name: 'Logo', imageUrl: 'https://acme.example/logo.png', sourceUrl: 'https://acme.example/' },
    { key: 'product:whitening', kind: 'product', name: 'Teeth whitening', imageUrl: 'https://acme.example/w.jpg', sourceUrl: 'https://acme.example/whitening' },
    { key: 'offer:free', kind: 'offer', text: 'Free first checkup', sourceUrl: 'https://acme.example/o' },
    { key: 'offer:evil', kind: 'offer', text: '<b>Free</b> {{apiKey}}', sourceUrl: 'https://acme.example/e' },
  ];
  const layers = ['logo', 'businessName', 'productImage', 'offer', 'cta'].map((kind) => ({ id: kind, kind, visible: true, startFrame: 0 }));
  const cueLayers = () => ({ layers, fps: 30, totalFrames: 600 });
  const tick = (el, key) => { const n = el.querySelector(`[data-fact="${key}"]`); n.checked = true; n.dispatchEvent(new Event('change', { bubbles: true })); };
  it('only ticked facts become cues, each on a real layer with its source, the logo with the business name, text as plain text', async () => {
    const addCues = vi.fn(async () => ({}));
    const { el, add } = kit({ profileFacts: () => ({ facts, typed: { businessName: 'Acme Dental' } }), addCues, cueLayers });
    click(el, '[data-mode="website"]');
    expect(el.querySelector('[data-fact="logo:a"]')).toBeTruthy(); // the logo is listed to approve like any fact
    for (const k of ['logo:a', 'product:whitening', 'offer:free']) tick(el, k);
    click(el, '[data-act="seg-approve-all"]');
    click(el, '[data-act="add"]');
    await vi.waitFor(() => expect(addCues).toHaveBeenCalled());
    const rows = addCues.mock.calls.flatMap((c) => c[0]);
    const by = Object.fromEntries(rows.map((r) => [r.kind, r]));
    expect(by.logo).toMatchObject({ planned: true, layerId: 'logo', apply: { imageUrl: 'https://acme.example/logo.png' }, provenance: { sourceUrl: 'https://acme.example/' } });
    expect(by.product).toMatchObject({ layerId: 'productImage', apply: { imageUrl: 'https://acme.example/w.jpg' } });
    expect(by.offer).toMatchObject({ layerId: 'offer', apply: { text: 'Free first checkup' }, provenance: { sourceUrl: 'https://acme.example/o' } });
    expect(rows.every((r) => layers.some((l) => l.id === r.layerId) && r.endSec > r.startSec && r.source === 'transcribed')).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/apiKey|<b>|evil/); // the unticked, hostile offer never reached a cue
    expect(add).toHaveBeenCalled();
  });
});

describe('analyze the uploaded video (Timeline Editor)', () => {
  const found = { scenes: [{ sceneIndex: 0, startSec: 0, endSec: 6, wordBudget: 14, text: 'Welcome to Acme Dental.', source: 'business-facts', basis: 'x', recommendation: { action: 'unknown', reason: 'x' }, needsConfirmation: [] }, { sceneIndex: 1, startSec: 6, endSec: 10, wordBudget: 10, text: '', source: 'placeholder', basis: 'y', recommendation: { action: 'unknown', reason: 'x' }, needsConfirmation: ['Grand Opening Sale'] }], source: '2 scenes found in the picture of “Upload”', textRead: true, reused: false };
  it('is offered only when the host can analyse, replaces the scene lines, and asks before the text reader download (declined = scenes only)', async () => {
    const analyzeScenes = vi.fn(async ({ ocr }) => ({ ...found, textRead: ocr }));
    const confirmModelDownload = vi.fn(async () => false);
    const plain = kit({ sceneLines: () => ({ scenes: [] }) });
    plain.el.querySelector('[data-mode="video"]').click();
    expect(plain.el.querySelector('[data-analyze]')).toBeNull();
    const { el } = kit({ sceneLines: () => ({ scenes: [] , note: 'clips only' }), analyzeScenes, confirmModelDownload });
    click(el, '[data-mode="video"]');
    const box = el.querySelector('[data-analyze-ocr]'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
    click(el, '[data-act="analyze-scenes"]');
    await vi.waitFor(() => expect(analyzeScenes).toHaveBeenCalled());
    expect(confirmModelDownload).toHaveBeenCalledWith(expect.objectContaining({ sizeMB: 7 }));
    expect(analyzeScenes.mock.calls[0][0].ocr).toBe(false); // declined: nothing was downloaded
    await vi.waitFor(() => expect(el.querySelectorAll('[data-seg-text]').length).toBe(2));
    expect([...el.querySelectorAll('[data-seg-text]')][0].value).toBe('Welcome to Acme Dental.');
    expect(el.querySelector('[data-analyze-status]').textContent).toMatch(/2 scenes found/);
  });
  it('a failure leaves the clip and title lines in place and says so', async () => {
    const analyzeScenes = vi.fn(async () => { throw new Error('codec not supported'); });
    const { el } = kit({ sceneLines: () => ({ scenes: [{ sceneIndex: 0, startSec: 0, endSec: 4, wordBudget: 9, text: 'From the clip.', source: 'placeholder', basis: 'b', recommendation: { action: 'unknown', reason: 'r' }, needsConfirmation: [] }], source: 'the clips' }), analyzeScenes });
    click(el, '[data-mode="video"]');
    click(el, '[data-act="analyze-scenes"]');
    await vi.waitFor(() => expect(el.querySelector('[data-analyze-status]').textContent).toMatch(/could not be analysed \(codec not supported\)/));
    expect([...el.querySelectorAll('[data-seg-text]')][0].value).toBe('From the clip.');
  });
});


describe('owner, picture meaning, footage and word hand-off (feat1)', () => {
  const tick = (el, key) => { const n = el.querySelector(`[data-fact="${key}"]`); n.checked = true; n.dispatchEvent(new Event('change', { bubbles: true })); };
  it('an owner the website names is offered unticked with a consent note, spoken only after the tick, and never drawn', () => {
    const facts = [
      { key: 'owner:maria', kind: 'owner', name: 'Maria Whitfield', text: 'Owner and lead dentist', sourceUrl: 'https://acme.example/' },
      { key: 'product:w', kind: 'product', name: 'Teeth whitening', imageUrl: 'https://acme.example/w.jpg', sourceUrl: 'https://acme.example/w' },
    ];
    const { el } = kit({ profileFacts: () => ({ facts, typed: { businessName: 'Acme Dental' } }) });
    click(el, '[data-mode="website"]');
    expect(el.querySelector('[data-fact="owner:maria"]').checked).toBe(false);
    expect(el.querySelector('[data-owner-note]').textContent).toMatch(/agree to be named/);
    expect([...el.querySelectorAll('[data-seg-text]')].map((n) => n.value).join(' ')).not.toMatch(/Maria/);
    tick(el, 'owner:maria');
    expect([...el.querySelectorAll('[data-seg-text]')].map((n) => n.value).join(' ')).toMatch(/Maria Whitfield, the owner and lead dentist of Acme Dental/i);
    expect(el.querySelector('[data-replace-picture]')).toBeNull(); // a person's picture is never offered
  });
  it('Personalize words hands over to the word editor and closes the window', () => {
    const personalizeWords = vi.fn();
    const { m, el } = kit({ personalizeWords, transcribeSource: () => ({ url: 'u' }), persistAudio: async (b) => b, setOriginalVolume: () => {} });
    click(el, '[data-mode="words"]');
    expect(personalizeWords).toHaveBeenCalledTimes(1);
    expect(m.el.isConnected && document.body.contains(m.el)).toBeFalsy();
  });
  it('a picture is chosen by the meaning of the sentence and shown when that sentence starts', async () => {
    const facts = [
      { key: 'product:w', kind: 'product', name: 'Teeth whitening', imageUrl: 'https://acme.example/w.jpg', sourceUrl: 'https://acme.example/w' },
      { key: 'service:r', kind: 'service', name: 'Root canal', imageUrl: 'https://acme.example/r.jpg', sourceUrl: 'https://acme.example/r' },
    ];
    const rankPictures = vi.fn(async (line, items) => ({ method: 'picture', unreadable: [], rows: [{ id: items[1].id, label: 'x', rank: 1, score: 0.3, relevance: 0.8, band: 'strong', method: 'picture' }, { id: items[0].id, label: 'y', rank: 2, score: 0.2, relevance: 0.3, band: 'weak', method: 'picture' }], best: { id: items[1].id, label: 'x', rank: 1, score: 0.3, relevance: 0.8, band: 'strong', method: 'picture' } }));
    const addCues = vi.fn(async () => ({}));
    const cueLayers = () => ({ layers: [{ id: 'productImage', kind: 'productImage', visible: true }, { id: 'serviceImage', kind: 'serviceImage', visible: true }], fps: 30, totalFrames: 300 });
    const { el } = kit({ profileFacts: () => ({ facts, typed: { businessName: 'Acme Dental' } }), rankPictures, addCues, cueLayers });
    click(el, '[data-mode="website"]');
    tick(el, 'product:w'); tick(el, 'service:r');
    const seg = el.querySelectorAll('[data-seg]')[1].dataset.seg;
    const ta = el.querySelector(`[data-seg-text="${seg}"]`); ta.value = 'Fix the pain of a bad tooth'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    click(el, `[data-act="match-picture"][data-id="${seg}"]`);
    await vi.waitFor(() => expect(el.querySelector('[data-picture-summary]')).toBeTruthy());
    expect(rankPictures.mock.calls[0][0]).toBe('Fix the pain of a bad tooth');
    expect(el.querySelectorAll('[data-pic-row]')).toHaveLength(2);
    expect(el.querySelector('[data-pic-row][data-rank="1"]').dataset.band).toBe('strong');
    click(el, `[data-act="use-picture"][data-id="${seg}"][data-pick="service:r"]`);
    expect(el.querySelector(`[data-pic-row="service:r"]`).textContent).toMatch(/shown from the start of this sentence/);
  });
  it('footage: ranks the scenes of the analysed video for a line and moves nothing', async () => {
    const recommendFootage = vi.fn(async () => ({ method: 'words', unreadable: [], source: 'the analysed video (2 scenes)', scenes: [{ id: 'scene-1', number: 1, startSec: 0, endSec: 3 }, { id: 'scene-2', number: 2, startSec: 3, endSec: 6 }], rows: [{ id: 'scene-2', label: '', rank: 1, score: 0.5, relevance: 0.8, band: 'strong', method: 'words' }, { id: 'scene-1', label: '', rank: 2, score: 0.05, relevance: 0.1, band: 'weak', method: 'words' }], best: { id: 'scene-2', label: '', rank: 1, score: 0.5, relevance: 0.8, band: 'strong', method: 'words' } }));
    const { el } = kit({ recommendFootage });
    type(el, '[data-k="text"]', 'Book your appointment');
    click(el, '[data-act="footage"]');
    await vi.waitFor(() => expect(el.querySelector('[data-footage-summary]')).toBeTruthy());
    expect(recommendFootage).toHaveBeenCalledWith('Book your appointment');
    expect(el.querySelector('[data-footage-summary]').textContent).toMatch(/scene 2 \(3\.0–6\.0 s\)/);
    expect(el.querySelector('[data-footage-summary]').textContent).toMatch(/Advice only/);
    expect([...el.querySelectorAll('[data-scene]')].map((n) => n.dataset.scene)).toEqual(['scene-2', 'scene-1']);
  });
});
