import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const openModal = vi.fn();
vi.mock('../../../lib/editor/agent/smartSpeechModal.js', () => ({ openSmartSpeechModal: (o: unknown) => openModal(o) }));
vi.mock('../../../lib/editor/agent/audioGen.js', () => ({ generateAudio: vi.fn(), persistAudio: vi.fn(), probeDuration: vi.fn() }));

import { openSmartSpeech } from '../../lib/occ/smart-speech';

const host = { clips: () => [], toast: () => {} } as unknown as Parameters<typeof openSmartSpeech>[0];

describe('Smart Speech in the Timeline Editor: Verify timing can download the recogniser', () => {
  beforeEach(() => { openModal.mockClear(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('gives the modal a confirmTimingDownload that asks first, naming the model and its size', async () => {
    openSmartSpeech(host);
    const opts = openModal.mock.calls[0][0] as { confirmTimingDownload?: (i: { sizeMB: number; model?: string }) => boolean };
    expect(typeof opts.confirmTimingDownload, 'without it "Verify timing" silently never downloads Whisper in the Timeline Editor').toBe('function');
    const ask = vi.fn(() => true);
    vi.stubGlobal('confirm', ask);
    expect(opts.confirmTimingDownload!({ sizeMB: 80, model: 'Whisper base' })).toBe(true);
    expect(ask.mock.calls[0][0]).toMatch(/Whisper base[\s\S]*80 MB/);
    vi.stubGlobal('confirm', () => false);
    expect(opts.confirmTimingDownload!({ sizeMB: 80, model: 'Whisper base' })).toBe(false);
  });
});
