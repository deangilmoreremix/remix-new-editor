// Thumbnail Studio panel, AI path: the Advanced controls must drive what the Generate button says
// and which key the badge claims will be used.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../lib/supabase.js', () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: null } })), getUser: vi.fn(async () => ({ data: { user: null } })) },
    from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(async () => ({ data: [], error: null })) })) })),
    storage: { from: vi.fn(() => ({ upload: vi.fn(), getPublicUrl: vi.fn() })) },
    functions: { invoke: vi.fn() },
  },
}));

import { TemplateThumbnailModal } from '../TemplateThumbnailModal.jsx';

const makeModal = () =>
  new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });

const generateLabels = () => [...document.querySelectorAll('[data-action="generate"], .thumb-panel-footer button')]
  .map((b) => b.textContent.trim()).filter((t) => /^Generate/.test(t) || /Generat/.test(t));

describe('Thumbnail Studio: generate controls', () => {
  let modal;
  beforeEach(() => { document.body.innerHTML = ''; });
  afterEach(() => { try { modal?.close(); } catch { /* ignore */ } modal = null; });

  it('the Generate button follows the candidates count', () => {
    modal = makeModal();
    modal.open();
    modal.brief = 'Hi Priya, a video for Nair Dental';
    modal._refreshPanel();
    expect(generateLabels().some((t) => /Generate 3 Thumbnails/.test(t))).toBe(true);

    const toggle = [...document.querySelectorAll('button')].find((b) => /Advanced/.test(b.textContent));
    expect(toggle).toBeTruthy();
    toggle.click();
    const select = document.querySelector('#thumb-n-candidates');
    expect(select).toBeTruthy();
    select.value = '1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(modal.n).toBe(1);
    expect(typeof modal.n).toBe('number');
    expect(generateLabels().some((t) => /Generate 1 Thumbnail$/.test(t))).toBe(true);
    expect(generateLabels().some((t) => /Generate 3/.test(t))).toBe(false);
  });

  it('the key badge names the provider of the selected model', () => {
    modal = makeModal();
    modal.open();
    const badge = () => document.querySelector('.thumb-key-badge').textContent;
    expect(badge()).toContain('OpenAI key');

    modal.model = 'nano-banana';
    modal._syncKeyBadge();
    expect(badge()).toContain('MuAPI key');
    expect(badge()).not.toContain('OpenAI');

    modal.model = 'gpt-image-2';
    modal._syncKeyBadge();
    expect(badge()).toContain('OpenAI key');
  });
});
