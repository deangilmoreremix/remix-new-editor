// The pronunciation panel in the Smart Speech window, driven through the real DOM. Voice and timeline are test doubles; the audio effect of the
// dictionary was measured in a real browser (docs/evidence/smart-speech/pronunciation/).
import { describe, it, expect, vi } from 'vitest';
import { openSmartSpeechModal } from '../smartSpeechModal.js';
import { loadEntries } from '../pronunciationDictionary.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const click = (el, sel) => { const n = el.querySelector(sel); if (!n) throw new Error(`missing ${sel}`); n.click(); };
const type = (el, sel, v) => { const t = el.querySelector(sel); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
const kit = (extra = {}) => {
  const storage = memory();
  const generate = vi.fn(async (req) => ({ url: `https://a/${encodeURIComponent(req.text)}.mp3`, duration: 2 }));
  const m = openSmartSpeechModal({ generate, add: vi.fn(), storage, tokens: [], resolveTokens: (t) => t, toast: vi.fn(), initialText: 'Schedule your appointment today.', initialProvider: 'piper', ...extra });
  return { el: m.el, generate, storage };
};

describe('pronunciation panel', () => {
  it('shows how the line will be said for a Piper en_US voice, and says the written text is kept', () => {
    const { el } = kit();
    const line = el.querySelector('[data-spoken-as]');
    expect(line.textContent).toMatch(/Shedule your appointment today/);
    expect(line.textContent).toMatch(/Schedule → Shedule \(built in\)/);
    expect(line.textContent).toMatch(/Captions and on-screen text keep your wording/);
  });
  it('saves an entry for everyone, shows it in the line and the list, and removes it', () => {
    const { el, storage } = kit({ initialText: 'Hi Nguyen' });
    expect(el.querySelector('[data-spoken-as]').textContent).toMatch(/as written/);
    click(el, '[data-act="dict-toggle"]');
    type(el, '[data-dict-draft]', 'Nguyen = win');
    click(el, '[data-act="dict-save"]');
    expect(loadEntries(storage)).toMatchObject([{ written: 'Nguyen', spoken: 'win', layer: 'global' }]);
    expect(el.querySelector('[data-spoken-as]').textContent).toMatch(/Hi win/);
    expect(el.querySelector('[data-dict-list]').textContent).toMatch(/Nguyen → win/);
    click(el, '[data-act="dict-remove"]');
    expect(loadEntries(storage)).toEqual([]);
  });
  it('an entry for this language only applies to that language', () => {
    const { el, storage } = kit({ initialText: 'Hi Ana' });
    click(el, '[data-act="dict-toggle"]');
    const scope = el.querySelector('[data-dict-scope]'); scope.value = 'language'; scope.dispatchEvent(new Event('change', { bubbles: true }));
    type(el, '[data-dict-draft]', 'Ana = Ah-na');
    click(el, '[data-act="dict-save"]');
    expect(loadEntries(storage)[0]).toMatchObject({ layer: 'language', language: 'en' });
  });
  it('refuses IPA with a visible reason and saves nothing for that line', () => {
    const { el, storage } = kit();
    click(el, '[data-act="dict-toggle"]');
    type(el, '[data-dict-draft]', 'Acme = /ˈækmi/');
    click(el, '[data-act="dict-save"]');
    expect(loadEntries(storage)).toEqual([]);
    expect(el.querySelector('[data-dict-problems]').textContent).toMatch(/spelling, not IPA/);
  });
  it('"Hear it as written" asks the voice for the same text with the dictionary switched off, and Preview does not', async () => {
    const { el, generate } = kit();
    click(el, '[data-act="preview"]');
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    expect(generate.mock.calls[0][0].noDictionary).toBeUndefined();
    click(el, '[data-act="preview-raw"]');
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
    expect(generate.mock.calls[1][0]).toMatchObject({ text: 'Schedule your appointment today.', noDictionary: true });
  });
  it('is hidden for a provider that takes no pronunciation (paid voices)', () => {
    const { el } = kit({ initialProvider: undefined });
    expect(el.querySelector('[data-dict]')).toBeNull();
  });
});
