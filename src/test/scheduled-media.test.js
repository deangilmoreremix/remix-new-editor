// Durable media for scheduled posts: what gets uploaded, what is referenced, and what is never touched.

import { describe, test, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  call: vi.fn(),
  uploadToSignedUrl: vi.fn(),
  from: vi.fn(),
  prepareThumbnailFile: vi.fn(),
}));

vi.mock('../lib/supabase.js', () => ({
  supabase: { storage: { from: (b) => { h.from(b); return { uploadToSignedUrl: h.uploadToSignedUrl }; } } },
  getSupabaseUrl: () => 'https://proj.supabase.co',
}));
vi.mock('../lib/socialSchedule.js', () => ({ callScheduleFunction: h.call }));
vi.mock('../features/personalization/lib/thumbnailUpload', () => ({ prepareThumbnailFile: h.prepareThumbnailFile }));

const { prepareScheduledMedia, uploadScheduledFile, isDurableUrl } = await import('../lib/scheduledMedia.js');

const blobOf = (type, size = 10) => new Blob([new Uint8Array(size)], { type });

beforeEach(() => {
  vi.clearAllMocks();
  h.call.mockResolvedValue({ path: 'user_1/3f2b8c1e-5d4a-4b7e-9a10-0c2d3e4f5a6b.mp4', token: 'tok' });
  h.uploadToSignedUrl.mockResolvedValue({ error: null });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => blobOf('video/mp4', 50) })));
});

describe('isDurableUrl', () => {
  test('only public links in this project\'s own storage are durable', () => {
    expect(isDurableUrl('https://proj.supabase.co/storage/v1/object/public/uploads/a.mp4')).toBe(true);
    expect(isDurableUrl('https://proj.supabase.co/storage/v1/object/sign/uploads/a.mp4?token=x')).toBe(false);
    expect(isDurableUrl('https://other.supabase.co/storage/v1/object/public/uploads/a.mp4')).toBe(false);
    expect(isDurableUrl('http://proj.supabase.co/storage/v1/object/public/uploads/a.mp4')).toBe(false);
    expect(isDurableUrl('blob:https://app/xyz')).toBe(false);
    expect(isDurableUrl('not a url')).toBe(false);
  });
});

describe('prepareScheduledMedia', () => {
  test('an empty video link does nothing at all: no request, no upload, no read', async () => {
    for (const mediaUrl of ['', null, undefined]) {
      await expect(prepareScheduledMedia({ mediaUrl, thumbnailSource: 'data:image/png;base64,AAAA' })).rejects.toThrow(/choose a video/i);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(h.call).not.toHaveBeenCalled();
    expect(h.uploadToSignedUrl).not.toHaveBeenCalled();
    expect(h.prepareThumbnailFile).not.toHaveBeenCalled();
  });

  test('a video already in our public storage is referenced, not copied', async () => {
    const url = 'https://proj.supabase.co/storage/v1/object/public/uploads/u/a.mp4';
    const out = await prepareScheduledMedia({ mediaUrl: url });
    expect(out).toMatchObject({ mediaUrl: url, mediaPath: null, thumbnailPath: null });
    expect(fetch).not.toHaveBeenCalled();
    expect(h.call).not.toHaveBeenCalled();
  });

  test('any other video is saved once and referenced by its stored path', async () => {
    const out = await prepareScheduledMedia({ mediaUrl: 'https://cdn.example.com/out.mp4' });
    expect(out).toMatchObject({ mediaUrl: null, mediaPath: 'user_1/3f2b8c1e-5d4a-4b7e-9a10-0c2d3e4f5a6b.mp4' });
    expect(h.call).toHaveBeenCalledWith({ action: 'prepare_upload', kind: 'video', content_type: 'video/mp4', size: 50 });
    expect(h.from).toHaveBeenCalledWith('scheduled-media');
    expect(h.uploadToSignedUrl).toHaveBeenCalledWith('user_1/3f2b8c1e-5d4a-4b7e-9a10-0c2d3e4f5a6b.mp4', 'tok', expect.any(Blob), { contentType: 'video/mp4' });
  });

  test('a video link the browser cannot read is refused with a way forward, never silently kept as a link that may expire', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(prepareScheduledMedia({ mediaUrl: 'https://cdn.example.com/out.mp4' })).rejects.toThrow(/cannot be saved for later/i);
    expect(h.call).not.toHaveBeenCalled();
  });

  test('a generated thumbnail (data: URL) is compressed and saved, not dropped', async () => {
    h.prepareThumbnailFile.mockResolvedValue(blobOf('image/jpeg', 900));
    h.call.mockResolvedValueOnce({ path: 'user_1/aaaaaaaa-5d4a-4b7e-9a10-0c2d3e4f5a6b.mp4', token: 'v' })
      .mockResolvedValueOnce({ path: 'user_1/bbbbbbbb-5d4a-4b7e-9a10-0c2d3e4f5a6b.jpg', token: 't' });
    const out = await prepareScheduledMedia({ mediaUrl: 'https://cdn.example.com/out.mp4', thumbnailSource: 'data:image/png;base64,AAAA' });
    expect(h.prepareThumbnailFile).toHaveBeenCalledWith('data:image/png;base64,AAAA');
    expect(out.thumbnailPath).toBe('user_1/bbbbbbbb-5d4a-4b7e-9a10-0c2d3e4f5a6b.jpg');
    expect(h.call).toHaveBeenLastCalledWith({ action: 'prepare_upload', kind: 'thumbnail', content_type: 'image/jpeg', size: 900 });
  });

  test('a thumbnail that cannot be saved stops scheduling instead of vanishing', async () => {
    h.prepareThumbnailFile.mockRejectedValue(new Error('The thumbnail could not be read, so it cannot be saved for the scheduled post.'));
    await expect(prepareScheduledMedia({ mediaUrl: 'https://proj.supabase.co/storage/v1/object/public/uploads/a.mp4', thumbnailSource: 'blob:https://app/x' }))
      .rejects.toThrow(/thumbnail/i);
  });

  test('a thumbnail already in our storage is referenced', async () => {
    const t = 'https://proj.supabase.co/storage/v1/object/public/uploads/t.jpg';
    const out = await prepareScheduledMedia({ mediaUrl: 'https://proj.supabase.co/storage/v1/object/public/uploads/a.mp4', thumbnailSource: t });
    expect(out.thumbnailUrl).toBe(t);
    expect(h.prepareThumbnailFile).not.toHaveBeenCalled();
  });
});

describe('uploadScheduledFile', () => {
  test.each([
    ['video', 'application/pdf'], ['video', 'image/png'], ['thumbnail', 'video/mp4'], ['thumbnail', ''],
  ])('refuses %s with type "%s" before asking the server', async (kind, type) => {
    await expect(uploadScheduledFile(blobOf(type), kind)).rejects.toThrow();
    expect(h.call).not.toHaveBeenCalled();
  });

  test('refuses empty files and oversized thumbnails', async () => {
    await expect(uploadScheduledFile(new Blob([], { type: 'video/mp4' }), 'video')).rejects.toThrow(/under 500 MB/);
    await expect(uploadScheduledFile(blobOf('image/jpeg', 2 * 1024 * 1024 + 1), 'thumbnail')).rejects.toThrow(/under 2 MB/);
    expect(h.call).not.toHaveBeenCalled();
  });

  test('a failed upload is reported, not hidden', async () => {
    h.uploadToSignedUrl.mockResolvedValue({ error: { message: 'boom' } });
    await expect(uploadScheduledFile(blobOf('video/mp4'), 'video')).rejects.toThrow(/could not be uploaded/i);
  });
});
