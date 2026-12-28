// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { OfflineStorageService } from '../offline-storage.js';

// Regression: saveMedia opened its IndexedDB transaction and THEN awaited the (asynchronous) base64 conversion of the file. The transaction
// auto-commits while idle, so the later put() failed with "The transaction has finished" and every offline upload fallback was lost.
describe('OfflineStorageService.saveMedia', () => {
  it('stores a file and reads it back (the transaction is not opened before the file is encoded)', async () => {
    const svc = new OfflineStorageService();
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const file = new File([bytes], 'clip.webm', { type: 'video/webm' });
    const saved = await svc.saveMedia({ id: 'clip.webm', path: 'smartvideo/u/clip.webm', name: 'clip.webm', type: 'video/webm', size: bytes.length, bucket: 'uploads', user_id: 'u' }, file);
    expect(saved.id).toBe('clip.webm');
    const back = await svc.loadMedia('clip.webm');
    expect(back).toBeTruthy();
    expect(back.type).toBe('video/webm');
    expect(back.blob.size).toBe(bytes.length);
  });
});
