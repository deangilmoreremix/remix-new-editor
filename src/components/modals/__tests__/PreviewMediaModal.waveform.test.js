import { describe, test, expect, vi } from 'vitest';
import { PreviewMediaModal } from '../PreviewMediaModal.jsx';

const ws = vi.hoisted(() => ({ load: vi.fn(), destroy: vi.fn(), on: {}, once: vi.fn((e, cb) => { ws.on[e] = cb; }), create: vi.fn() }));
vi.mock('wavesurfer.js', () => ({ default: { create: ws.create.mockReturnValue(ws) } }));

describe('PreviewMediaModal waveform', () => {
  test('loads the audio once, through create()', async () => {
    const modal = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video' });
    modal.open();
    modal.handleControlAction('toggle-waveform');
    await vi.waitFor(() => expect(ws.on.ready).toBeDefined());
    expect(modal.overlay.querySelector('[data-state="ready"]')).toBeNull();
    ws.on.ready();
    await vi.waitFor(() => expect(modal.overlay.querySelector('[data-state="ready"]')).not.toBeNull());
    expect(ws.create).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://example.com/clip.mp4' }));
    expect(ws.load).not.toHaveBeenCalled();
    modal.close();
  });

  test('closing mid-load does not leave the waveform stuck loading', async () => {
    ws.on = {};
    const modal = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video' });
    modal.open();
    modal.handleControlAction('toggle-waveform');
    await vi.waitFor(() => expect(ws.on.ready).toBeDefined());
    modal.close();
    await vi.waitFor(() => expect(modal._waveLoading).toBe(false));
  });

  test('a load torn down before the import resolves creates nothing', async () => {
    ws.create.mockClear();
    const modal = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video' });
    modal.open();
    modal.handleControlAction('toggle-waveform');
    modal.teardown();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ws.create).not.toHaveBeenCalled();
    modal.close();
  });
});
