import { describe, it, expect, beforeEach, vi } from 'vitest';

const { insertSpy, supabaseMock } = vi.hoisted(() => {
  const insertSpy = vi.fn();
  const supabaseMock = {
    from: () => ({
      insert: (record) => {
        insertSpy(record);
        return { select: () => ({ single: async () => ({ data: { id: 'row-1', ...record }, error: null }) }) };
      },
    }),
  };
  return { insertSpy, supabaseMock };
});

vi.mock('../lib/supabase.js', () => ({
  supabase: supabaseMock, isSupabaseConfigured: vi.fn(() => true), getUserKey: () => 'user-1', getClerkUserId: () => 'user-1', primeSupabaseIdentity: async () => {},
}));
vi.mock('../lib/uploadService.js', () => ({ uploadFileToStorage: vi.fn() }));

import { saveContentLibraryEntry } from '../lib/contentLibrary.js';

describe('content library source', () => {
  beforeEach(() => {
    insertSpy.mockClear();
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false });
  });

  it('tags a plain upload as "upload", never as stock media', async () => {
    await saveContentLibraryEntry('https://storage.test/uploads/u/take.mp3');
    expect(insertSpy.mock.calls[0][0].source).toBe('upload');
  });

  it('keeps an explicit source such as pexels', async () => {
    await saveContentLibraryEntry('https://storage.test/uploads/u/clip.mp4', { source: 'pexels', pexelsId: '42' });
    const record = insertSpy.mock.calls[0][0];
    expect(record.source).toBe('pexels');
    expect(record.pexels_id).toBe('42');
  });
});
