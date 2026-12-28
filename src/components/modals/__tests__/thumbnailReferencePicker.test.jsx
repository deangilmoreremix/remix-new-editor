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
import { apiKeyManager } from '../../../lib/apiKeyManager.js';

const openAdvanced = (modal) => {
  modal.open();
  const toggle = [...document.querySelectorAll('button')].find((b) => /Advanced/.test(b.textContent));
  toggle.click();
};

describe('Thumbnail Studio: reference image picker', () => {
  let modal;
  beforeEach(() => { document.body.innerHTML = ''; pickerCalls.length = 0; });
  afterEach(() => { vi.restoreAllMocks(); try { modal?.close(); } catch { /* ignore */ } modal = null; });

  it('mounts the shared picker in place of the plain file input', () => {
    vi.spyOn(apiKeyManager, 'getMuapiKey').mockReturnValue('muapi-key-present');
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

  it('keeps a device upload that needs no MuAPI key, and drops it once a key is saved', () => {
    const spy = vi.spyOn(apiKeyManager, 'getMuapiKey');
    spy.mockReturnValue('');
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    openAdvanced(modal);
    expect(document.querySelector('#thumb-reference-upload')).toBeTruthy();
    modal.close();
    document.body.innerHTML = '';
    spy.mockReturnValue('muapi-key-present');
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    openAdvanced(modal);
    expect(document.querySelector('#thumb-reference-upload')).toBeNull();
    spy.mockRestore();
  });

  it('refining from the side panel forwards picked URL references', async () => {
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    openAdvanced(modal);
    pickerCalls.at(-1).onSelect({ assets: [{ url: 'https://cdn.example.com/logo.png', name: 'logo.png' }] });
    const seen = [];
    modal.thumbnailService = { refineLastImage: vi.fn(async (o) => { seen.push(o); return { b64_json: 'x' }; }), refineLastImageStream: vi.fn() };
    modal.streaming = false;
    modal.candidates = [{ b64_json: 'AAAA' }];
    modal.selectedIndex = 0;
    const box = document.createElement('textarea');
    box.id = 'thumb-refine';
    box.value = 'sharper';
    document.body.appendChild(box);
    try { await modal._applyRefine(); } catch { /* the rest of the flow is not under test */ }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0].referenceImageUrl).toEqual(['https://cdn.example.com/logo.png']);
  });

  it('mounts the picker panel inside the drawer and leaves only one after a refresh', () => {
    vi.spyOn(apiKeyManager, 'getMuapiKey').mockReturnValue('muapi-key-present');
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    openAdvanced(modal);
    const cfg = pickerCalls.at(-1);
    expect(cfg.anchorContainer.classList.contains('studio-thumb-panel')).toBe(true);
    modal._refreshPanel();
    modal._refreshPanel();
    const panels = document.querySelectorAll('.fake-upload-picker-panel');
    expect(panels.length).toBe(1);
    expect(panels[0].parentElement.classList.contains('studio-thumb-panel')).toBe(true);
  });

  it('binds the Settings link once, so one click opens one Settings window', () => {
    vi.spyOn(apiKeyManager, 'getMuapiKey').mockReturnValue('');
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    const open = vi.spyOn(modal, '_openSettingsModal').mockImplementation(() => {});
    modal.open();
    const link = document.querySelector('.thumb-key-link');
    expect(link).toBeTruthy();
    link.click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('shows the OpenAI key for animated thumbnails even when a MuAPI image model is picked', () => {
    modal = new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9' });
    modal.model = 'nano-banana';
    modal.videoThumbEnabled = false;
    expect(modal._keyProvider().name).toBe('MuAPI');
    modal.videoThumbEnabled = true;
    expect(modal._keyProvider().name).toBe('OpenAI');
  });
});
