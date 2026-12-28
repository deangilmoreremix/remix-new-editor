// Volume, sentence-by-sentence voicing and pauses, driven through the real Smart Speech window DOM. The voice is a test double;
// the real-browser check (real Piper audio, measured pauses) is tests/e2e/wave5-speech-controls.spec.js.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../speechTiming.js', () => ({
  TIMING_MODEL_LABEL: 'Whisper tiny',
  TIMING_MODEL_MB: 40,
  buildTtsTiming: vi.fn(async ({ script }) => ({ source: 'estimated', verified: false, confidence: 0.3, words: String(script).split(/\s+/).filter(Boolean).map((w, i) => ({ word: w, startSec: i * 0.4, endSec: i * 0.4 + 0.3 })), speechStartSec: 0, speechEndSec: 1 })),
  transcribeAudioUrl: vi.fn(async () => null),
}));
vi.mock('../speechSentences.js', async (orig) => ({ ...(await orig()), decodeUrlToMono: vi.fn(async () => ({ samples: new Float32Array(2000).fill(0.3), sampleRate: 1000 })) }));

import { openSmartSpeechModal } from '../smartSpeechModal.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const click = (el, sel) => { const n = el.querySelector(sel); if (!n) throw new Error(`missing ${sel}`); n.click(); };
const type = (el, sel, v) => { const t = el.querySelector(sel); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
const check = (el, sel, on) => { const t = el.querySelector(sel); t.checked = on; t.dispatchEvent(new Event('change', { bubbles: true })); };
const kit = (extra = {}) => {
  const generate = vi.fn(async (req) => ({ url: `https://a/${encodeURIComponent(req.text)}.wav`, duration: 2 }));
  const add = vi.fn();
  const m = openSmartSpeechModal({ generate, add, storage: memory(), resolveTokens: (t) => t, tokens: [], toast: vi.fn(), initialProvider: 'piper', ...extra });
  return { m, el: m.el, generate, add };
};
const spoken = (generate) => generate.mock.calls.map((c) => c[0].text);
const MP3_FETCH = () => { globalThis.URL.createObjectURL ||= () => 'blob:x'; };

describe('volume', () => {
  it('goes to the host with the line, and is left out when the line is at full volume', async () => {
    const full = kit();
    type(full.el, '[data-k="text"]', 'Hello there');
    click(full.el, '[data-act="add"]');
    await vi.waitFor(() => expect(full.add).toHaveBeenCalled());
    expect(full.add.mock.calls[0][0].volume).toBe(1);
    const quiet = kit();
    type(quiet.el, '[data-k="text"]', 'Hello there');
    type(quiet.el, '[data-testid="speech-volume"]', '0.4');
    expect(quiet.el.querySelector('[data-out="volume"]').textContent).toBe('40%');
    click(quiet.el, '[data-act="add"]');
    await vi.waitFor(() => expect(quiet.add).toHaveBeenCalled());
    expect(quiet.add.mock.calls[0][0].volume).toBe(0.4);
  });
});

describe('sentence by sentence', () => {
  it('is off by default (the whole line is one voicing) and offered only for free voices', () => {
    const { el } = kit();
    expect(el.querySelector('[data-testid="by-sentence"]').checked).toBe(false);
    expect(el.querySelector('[data-testid="sentence-list"]')).toBeNull();
    const paid = kit({ initialProvider: 'minimax' });
    expect(paid.el.querySelector('[data-testid="by-sentence"]')).toBeNull();
    expect(paid.el.querySelector('[data-testid="speech-volume"]')).not.toBeNull();
  });
  it('lists the sentences, lets one be heard before anything else is voiced, and reuses it for the line', async () => {
    MP3_FETCH();
    const { el, generate } = kit();
    type(el, '[data-k="text"]', 'Hi Sarah. Welcome to Acme Dental. Book today.');
    check(el, '[data-testid="by-sentence"]', true);
    const rows = () => [...el.querySelectorAll('[data-sentence]')];
    expect(rows().map((r) => r.querySelector('.speech-modal__sent-text').textContent)).toEqual(['Hi Sarah.', 'Welcome to Acme Dental.', 'Book today.']);
    expect(rows().every((r) => r.dataset.voiced === 'false')).toBe(true);
    click(el, '[data-act="sent-hear"][data-i="1"]');
    await vi.waitFor(() => expect(rows()[1].dataset.voiced).toBe('true'));
    expect(spoken(generate)).toEqual(['Welcome to Acme Dental.']); // only that sentence was voiced
    expect(rows()[0].dataset.voiced).toBe('false');
    click(el, '[data-act="preview"]');
    await vi.waitFor(() => expect(el.querySelector('[data-sentence-report]')).not.toBeNull());
    expect(spoken(generate)).toEqual(['Welcome to Acme Dental.', 'Hi Sarah.', 'Book today.']);
    expect(el.querySelector('[data-sentence-report]').textContent).toContain('3 sentences · 2 voiced now · 1 reused');
  });
  it('after an edit only the changed sentence is voiced, and "Voice again" voices just that one', async () => {
    MP3_FETCH();
    const { el, generate } = kit();
    type(el, '[data-k="text"]', 'Hi Sarah. Book today.');
    check(el, '[data-testid="by-sentence"]', true);
    click(el, '[data-act="preview"]');
    await vi.waitFor(() => expect(el.querySelector('[data-sentence-report]')).not.toBeNull());
    type(el, '[data-k="text"]', 'Hi Sarah. Book now!');
    click(el, '[data-act="preview"]');
    await vi.waitFor(() => expect(el.querySelector('[data-sentence-report]')?.textContent).toContain('1 voiced now · 1 reused'));
    expect(spoken(generate)).toEqual(['Hi Sarah.', 'Book today.', 'Book now!']);
    click(el, '[data-act="sent-redo"][data-i="0"]');
    await vi.waitFor(() => expect(spoken(generate)).toEqual(['Hi Sarah.', 'Book today.', 'Book now!', 'Hi Sarah.']));
  });
  it('the pause is part of the request that makes the audio: changing it voices nothing new but changes the joined line', async () => {
    MP3_FETCH();
    const { el, generate } = kit();
    type(el, '[data-k="text"]', 'One. Two.');
    check(el, '[data-testid="by-sentence"]', true);
    type(el, '[data-testid="speech-pause"]', '1.0');
    click(el, '[data-act="preview"]');
    await vi.waitFor(() => expect(el.querySelector('[data-sentence-report]')).not.toBeNull());
    expect(el.querySelector('[data-sentence-report]').textContent).toContain('1.0 s pause');
    type(el, '[data-testid="speech-pause"]', '0.2');
    click(el, '[data-act="preview"]');
    await vi.waitFor(() => expect(el.querySelector('[data-sentence-report]').textContent).toContain('0.2 s pause'));
    expect(generate).toHaveBeenCalledTimes(2); // each sentence once
  });
});
