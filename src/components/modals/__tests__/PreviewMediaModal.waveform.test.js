import { describe, test, expect, vi } from 'vitest';
import { PreviewMediaModal } from '../PreviewMediaModal.jsx';

const ws = vi.hoisted(() => ({ load: vi.fn(), destroy: vi.fn(), once: vi.fn((e, cb) => { if (e === 'ready') cb(); }), create: vi.fn() }));
vi.mock('wavesurfer.js', () => ({ default: { create: ws.create.mockReturnValue(ws) } }));

describe('PreviewMediaModal waveform', () => {
  test('loads the audio once, through create()', async () => {
    const modal = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video' });
    modal.open();
    modal.handleControlAction('toggle-waveform');
    await vi.waitFor(() => expect(modal.overlay.querySelector('[data-state="ready"]')).not.toBeNull());
    expect(ws.create).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://example.com/clip.mp4' }));
    expect(ws.load).not.toHaveBeenCalled();
    modal.close();
  });
});
