// Thumbnail Studio: reference images use the shared studio picker (same one as Image, Edit and Character
// Studio), and a pick lands in the list that keeps the remove button and purpose tag.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../lib/supabase.js', () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: null } })), getUser: vi.fn(async () => ({ data: { user: null } })) },
    from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(async () => ({ data: [], error: null })) })) })),
    storage: { from: vi.fn(() => ({ upload: vi.fn(), getPublicUrl: vi.fn() })) },
    functions: { invoke: vi.fn() },
  },
}));

const pickerCalls = [];
vi.mock('../../UploadPicker.js', () => ({
  createUploadPicker: vi.fn((cfg) => {
    pickerCalls.push(cfg);
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'fake-upload-picker-trigger';
    trigger.textContent = 'Upload';
    const panel = document.createElement('div');
    panel.className = 'fake-upload-picker-panel';
    return { trigger, panel, reset: vi.fn(), clear: vi.fn() };
  }),
}));

import { TemplateThumbnailModal } from '../TemplateThumbnailModal.jsx';

const openAdvanced = (modal) => {
  modal.open();
  const toggle = [...document.querySelectorAll('button')].find((b) => /Advanced/.test(b.textContent));
  toggle.click();
};

describe('Thumbnail Studio: reference image picker', () => {
  let modal;
  beforeEach(() => { document.body.innerHTML = ''; pickerCalls.length = 0; });
  afterEach(() => { try { modal?.close(); } catch { /* ignore */ } modal = null; });

  it('mounts the shared picker in place of the plain file input', () => {
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    openAdvanced(modal);
    const slot = document.querySelector('#thumb-reference-picker-slot');
    expect(slot).toBeTruthy();
    expect(slot.querySelector('.fake-upload-picker-trigger')).toBeTruthy();
    expect(document.querySelector('#thumb-reference-upload')).toBeNull();
    expect(document.querySelector('#thumb-reference-url')).toBeNull();
    const cfg = pickerCalls.at(-1);
    expect(cfg.acceptVideo).toBe(false);
    expect(cfg.acceptDocuments).toBe(false);
  });

  it('a pick is added to the reference list with a purpose tag, without duplicates', () => {
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    openAdvanced(modal);
    const { onSelect } = pickerCalls.at(-1);
    onSelect({ assets: [{ url: 'https://cdn.example.com/a.png', name: 'a.png' }, { url: 'https://cdn.example.com/b.png', name: 'b.png' }] });
    expect(modal.referenceImages.map((r) => r.value)).toEqual(['https://cdn.example.com/a.png', 'https://cdn.example.com/b.png']);
    expect(modal.referenceImages.every((r) => r.source === 'url' && r.purpose === 'content')).toBe(true);
    expect(modal.referenceImage.value).toBe('https://cdn.example.com/a.png');
    expect(document.querySelectorAll('.thumb-remove-ref').length).toBe(2);
    expect(document.querySelectorAll('.thumb-ref-purpose').length).toBe(2);

    // The panel re-rendered with a new picker; picking the same image again adds nothing.
    pickerCalls.at(-1).onSelect({ assets: [{ url: 'https://cdn.example.com/a.png', name: 'a.png' }] });
    expect(modal.referenceImages.length).toBe(2);
  });

  it('stops at the reference limit', () => {
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    openAdvanced(modal);
    const many = Array.from({ length: 30 }, (_, i) => ({ url: `https://cdn.example.com/${i}.png`, name: `${i}.png` }));
    pickerCalls.at(-1).onSelect({ assets: many });
    expect(modal.referenceImages.length).toBeLessThanOrEqual(16);
    expect(modal.referenceImages.length).toBeGreaterThan(0);
  });
});
