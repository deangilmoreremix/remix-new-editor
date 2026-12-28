// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createLocalVoicePanel } from '../LocalVoicePanel.js';
import { defaultDraft } from '../../../lib/outreach/draft.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const settle = () => new Promise((r) => setTimeout(r, 0));

function mount(over = {}, draftOver = {}) {
  const draft = defaultDraft();
  draft.voice = { ...draft.voice, mode: 'local' }; draft.greeting = 'Hi {{firstname}}! Call me.'; Object.assign(draft, draftOver);
  draft.contacts = [{ id: 'c1', firstName: 'Nguyen', email: 'n@x.co' }];
  const host = el('div'); const ref = {};
  const o = {
    getDraft: () => draft, persist: vi.fn(), rerender: () => { host.replaceChildren(ref.panel.render()); }, ui: { el, button },
    previewContact: () => draft.contacts[0], previewLine: () => 'Hi Nguyen! Call me.',
    synth: vi.fn(async (t) => ({ samples: new Float32Array(t.length * 10).fill(0.1), sampleRate: 1000 })),
    saveGreeting: vi.fn(async () => {}), insertLine: vi.fn(), videoSeconds: () => 20, speechStartSec: () => undefined,
    device: { webAssembly: true, webGpu: true, deviceMemoryGb: 8, cores: 8, indexedDb: true }, ...over,
  };
  const panel = createLocalVoicePanel(o); ref.panel = panel; o.rerender();
  return { host, draft, o, panel };
}

describe('LocalVoicePanel', () => {
  it('shows voice, speed, the seven lines and the model size note', () => {
    const { host } = mount();
    expect(host.querySelector('[data-local-voice-select]').options.length).toBeGreaterThan(5);
    expect(host.querySelector('[data-local-voice-speed]').min).toBe('0.6');
    expect([...host.querySelectorAll('[data-local-line]')].map((b) => b.dataset.localLine)).toEqual(['name', 'business', 'location', 'product', 'service', 'offer', 'cta']);
    expect(host.querySelector('[data-local-model]').textContent).toMatch(/93 MB/);
  });
  it('saves the chosen voice and clears the fallback greeting', () => {
    const { host, draft } = mount(); draft.voice.fallbackUrl = 'https://x/y.wav';
    const sel = host.querySelector('[data-local-voice-select]'); sel.value = 'bm_george'; sel.dispatchEvent(new Event('change'));
    expect(draft.voice.localVoice).toBe('bm_george'); expect(draft.voice.fallbackUrl).toBe('');
  });
  it('saves campaign and per-prospect respellings', () => {
    const { host, draft } = mount();
    const all = host.querySelector('[data-local-respell-all]'); all.value = 'Nguyen = win'; all.dispatchEvent(new Event('change'));
    expect(draft.voice.respell).toEqual({ Nguyen: 'win' });
    const one = host.querySelector('[data-local-respell-one]'); one.value = 'Nguyen = nwin'; one.dispatchEvent(new Event('change'));
    expect(draft.respell).toEqual({ c1: { Nguyen: 'nwin' } });
  });
  it('inserts a ready-made line', () => {
    const { host, o } = mount();
    host.querySelector('[data-local-line="offer"]').click();
    expect(o.insertLine).toHaveBeenCalledWith('Right now there is {{offer}}.');
  });
  it('tells a non-English campaign the local voice is English only, and a weak device it may be slow', () => {
    const lang = mount({}, { language: 'Spanish' }).host;
    expect(lang.querySelector('[data-local-voice-language]').textContent).toMatch(/English only/);
    expect(lang.querySelector('[data-local-segments]')).toBeNull();
    const weak = mount({ device: { webAssembly: true, webGpu: false, deviceMemoryGb: 2, cores: 2, indexedDb: true } }).host;
    expect(weak.querySelector('[data-local-voice-device]').dataset.localVoiceDevice).toBe('slow');
    expect(mount({ device: { webAssembly: false } }).host.querySelector('[data-local-voice-device]').dataset.localVoiceDevice).toBe('unsupported');
  });
  it('speaks one part again and saves the edited greeting for that prospect', async () => {
    const { host, o, draft } = mount();
    host.querySelector('[data-local-segments-start]').click(); await settle(); await settle();
    expect(o.synth).toHaveBeenCalledTimes(2); // two sentences
    o.synth.mockClear();
    const input = host.querySelector('[data-local-segment="1"]'); input.value = 'Book a call.';
    [...host.querySelectorAll('button')].filter((b) => b.textContent === 'Speak again')[1].click(); await settle(); await settle();
    expect(o.synth).toHaveBeenCalledTimes(1); expect(o.synth).toHaveBeenCalledWith('Book a call.');
    host.querySelector('[data-local-segments-use]').click(); await settle(); await settle();
    expect(o.saveGreeting).toHaveBeenCalledWith(expect.objectContaining({ contactId: 'c1', spoken: 'Hi Nguyen! Call me.' }));
    expect(draft.voice.mode).toBe('local');
  });
});
