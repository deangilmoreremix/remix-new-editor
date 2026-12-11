// The free, in-browser designer inside the Thumbnail Studio modal (panel layout): entry card, real designer mount,
// save through the same ThumbnailService path as the AI thumbnails, and cleanup.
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

const PNG_B64 = 'QUJD'; // "ABC": the modal only forwards it to the save call

const makeModal = (extra = {}) =>
  new TemplateThumbnailModal({ layout: 'panel', studioId: 'image-studio', studioName: 'Image Studio', aspectRatio: '16:9', ...extra });

const flush = async (ms = 0) => { await new Promise((r) => setTimeout(r, ms)); };

describe('Thumbnail Studio: free designer', () => {
  let modal;
  beforeEach(() => { document.body.innerHTML = ''; });
  afterEach(() => { try { modal?.close(); } catch { /* ignore */ } modal = null; });

  it('shows the free entry card beside the AI brief', () => {
    modal = makeModal();
    modal.open();
    const btn = document.querySelector('[data-action="open-free-designer"]');
    expect(btn).toBeTruthy();
    expect(document.body.textContent).toContain('no AI credits');
  });

  it('opens the real designer in the modal and releases it on close', async () => {
    modal = makeModal();
    modal.open();
    document.querySelector('[data-action="open-free-designer"]').click();
    expect(modal.step).toBe('free');
    // the lazy import + React mount are async
    for (let i = 0; i < 60 && !document.querySelector('[data-thumb-free-host] button'); i++) await flush(50);
    const host = document.querySelector('[data-thumb-free-host]');
    expect(host).toBeTruthy();
    expect(host.textContent).toContain('Personalize');
    expect(host.textContent).toContain('Video frames');
    expect(modal._freeMount).toBeTruthy();
    modal.close();
    expect(modal._freeMount).toBeNull();
    await flush(20);
    expect(document.querySelector('[data-thumb-free-host]')).toBeNull();
  }, 20000);

  it('an unrelated panel refresh keeps the live designer (and its unexported edits) mounted', async () => {
    modal = makeModal();
    modal.open();
    document.querySelector('[data-action="open-free-designer"]').click();
    for (let i = 0; i < 60 && !document.querySelector('[data-thumb-free-host] button'); i++) await flush(50);
    const hostBefore = document.querySelector('[data-thumb-free-host]');
    const mountBefore = modal._freeMount;
    expect(hostBefore && mountBefore).toBeTruthy();
    modal._refreshPanel(); // what dismissing an error banner or a finished reference upload does
    await flush(100);
    expect(document.querySelector('[data-thumb-free-host]')).toBe(hostBefore);
    expect(modal._freeMount).toBe(mountBefore);
    expect(hostBefore.textContent).toContain('Personalize');
    // leaving the free step still releases it
    modal.step = 'brief';
    modal._refreshPanel();
    expect(modal._freeMount).toBeNull();
  }, 20000);

  it('saves a free design through the same service as AI thumbnails, then applies it', async () => {
    const onApply = vi.fn();
    modal = makeModal({ onApply });
    modal.open();
    const save = vi.spyOn(modal.thumbnailService, 'saveToStorage').mockResolvedValue({ imageUrl: 'https://cdn.example/t.png' });
    await modal._saveFreeThumbnail({ dataUrl: `data:image/png;base64,${PNG_B64}`, type: 'image/png', project: { id: 'p1' } });
    expect(save).toHaveBeenCalledTimes(1);
    const arg = save.mock.calls[0][0];
    expect(arg.imageB64).toBe(PNG_B64);
    expect(arg.mime).toBe('image/png');
    expect(arg.controls.outputFormat).toBe('png');
    expect(modal.step).toBe('saved');
    expect(modal.savedFree).toBe(true);
    expect(modal._panel.textContent).toContain('no AI credits used');
    await modal.confirmApply();
    expect(onApply).toHaveBeenCalled();
    expect(onApply.mock.calls[0][0].imageUrl).toBe('https://cdn.example/t.png');
  });

  it('keeps the picture on this device when the cloud save fails', async () => {
    const onApply = vi.fn();
    modal = makeModal({ onApply });
    modal.open();
    vi.spyOn(modal.thumbnailService, 'saveToStorage').mockRejectedValue(new Error('network down'));
    const dataUrl = `data:image/jpeg;base64,${PNG_B64}`;
    await modal._saveFreeThumbnail({ dataUrl, type: 'image/jpeg' });
    expect(modal.step).toBe('saved');
    expect(modal.savedImageUrl).toBe(dataUrl);
    expect(modal.saveNotice).toMatch(/this device only/i);
  });

  it('remembers the design when the user steps back to the brief and returns', async () => {
    modal = makeModal();
    modal.open();
    const save = vi.spyOn(modal.thumbnailService, 'saveToStorage').mockResolvedValue({ imageUrl: 'https://cdn.example/t.png' });
    await modal._saveFreeThumbnail({ dataUrl: `data:image/png;base64,${PNG_B64}`, type: 'image/png', project: { id: 'keep-me' } });
    expect(save).toHaveBeenCalled();
    // the designer's onDone stores the project before saving; mimic that
    modal._freeProject = { id: 'keep-me' };
    modal.step = 'brief';
    modal._refreshPanel();
    expect(modal._freeProject).toEqual({ id: 'keep-me' });
  });
});
