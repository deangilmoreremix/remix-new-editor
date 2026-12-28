// "Listen and check" in the real Smart Speech window DOM: the button asks before any download, writes what was heard, compares it with the
// line and shows a wrong price / address as a warning with a fix; the paid-request detector line is shown. The recogniser itself is a
// test double here (the browser run in tests/e2e/smart-speech-extra-I-qa-everywhere.spec.js uses the real Whisper model).
import { describe, it, expect, vi } from 'vitest';

let heardText = 'Hi Sarah, welcome to Acme Dental. Book your cleaning for fifty dollars at acmedental dot com today.';
vi.mock('../speechTiming.js', () => ({
  buildTtsTiming: vi.fn(async () => null),
  timingModelCached: vi.fn(async () => false),
  TIMING_MODEL_MB: 80,
  TIMING_MODEL_LABEL: 'Whisper base',
  transcribeAudioUrl: vi.fn(async (_url, o) => {
    if (o?.confirmDownload && !(await o.confirmDownload({ sizeMB: 80, model: 'Whisper base' }))) return null;
    return { text: heardText, words: [] };
  }),
}));

import { openSmartSpeechModal } from '../smartSpeechModal.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
const LINE = 'Hi Sarah, welcome to Acme Dental. Book your cleaning for $50 at acmedental.com today.';
const resolveTokens = (t) => t.replace(/\{\{\s*firstName\s*\}\}/g, 'Sarah');
function kit(confirmTimingDownload) {
  const generate = vi.fn(async () => ({ url: 'blob:test-audio', duration: 4 }));
  const m = openSmartSpeechModal({ generate, add: vi.fn(), storage: memory(), resolveTokens, tokens: [['firstName', 'First Name']], toast: vi.fn(), confirmTimingDownload, decodeAudio: async () => ({ samples: new Float32Array(16000).fill(0.2), sampleRate: 16000 }) });
  return { el: m.el };
}
async function preview(el) {
  const t = el.querySelector('[data-k="text"]'); t.value = LINE; t.dispatchEvent(new Event('input', { bubbles: true }));
  el.querySelector('[data-act="preview"]').click(); await flush();
}

describe('Listen and check in the Smart Speech window', () => {
  it('shows the paid-request line and the Listen button once a line was spoken', async () => {
    const { el } = kit(vi.fn(() => true)); await preview(el);
    expect(el.querySelector('[data-qa-paid]')).toBeTruthy();
    expect(el.querySelector('[data-act="listen"]')).toBeTruthy();
    expect(el.querySelector('[data-listen]').textContent).toMatch(/asks before downloading/i);
  });
  it('asks first, names the purpose and the size, and a "no" checks nothing and passes nothing', async () => {
    const ask = vi.fn(() => false); const { el } = kit(ask); await preview(el);
    el.querySelector('[data-act="listen"]').click(); await flush();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ sizeMB: 80, purpose: 'listen' }));
    expect(el.querySelector('[data-listen-note]').textContent).toMatch(/not downloaded/);
    expect(el.querySelector('[data-listen-results]')).toBeNull();
  });
  it('a matching transcript passes the price, address and name rows', async () => {
    heardText = 'Hi Sarah, welcome to Acme Dental. Book your cleaning for fifty dollars at acmedental dot com today.';
    const { el } = kit(vi.fn(() => true)); await preview(el);
    el.querySelector('[data-act="listen"]').click(); await flush();
    const rows = [...el.querySelectorAll('[data-listen-results] li')].map((l) => `${l.dataset.qaId}:${l.className}`);
    expect(rows).toContain('heard-agree:is-pass');
    expect(rows.filter((r) => /is-fail|is-warn/.test(r))).toEqual([]);
  });
  it('a transcript with the wrong price and address is a warning with a fix, not a pass', async () => {
    heardText = 'Hi Sarah, welcome to Acme Dental. Book your cleaning for fifteen dollars at acme dentist dot com today.';
    const { el } = kit(vi.fn(() => true)); await preview(el);
    el.querySelector('[data-act="listen"]').click(); await flush();
    const warn = [...el.querySelectorAll('[data-listen-results] li.is-warn')].map((l) => l.dataset.qaId);
    expect(warn.length).toBeGreaterThan(0);
    expect(el.querySelector('[data-listen-results]').textContent).toMatch(/Listen to the line/);
  });
  it('a transcript that barely matches is "uncertain", never a pass', async () => {
    heardText = 'something about a dental office near you for people';
    const { el } = kit(vi.fn(() => true)); await preview(el);
    el.querySelector('[data-act="listen"]').click(); await flush();
    expect(el.querySelector('[data-qa-id="heard-agree"]').className).toBe('is-review');
    expect(el.querySelector('[data-qa-id="heard-agree"]').textContent).toMatch(/Uncertain/);
  });
});
