// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('../../photo-editor/index.js', () => ({ openPhotoEditor: h.open }));
vi.mock('../pictureFetch.js', () => ({ pictureFetch: vi.fn(async () => new Response(new Blob(['x'], { type: 'image/jpeg' }))) }));

import { openViralViewer } from '../openViralViewer.js';

// The editor got the bare address, which some picture hosts refuse, and opened empty.
describe('Edit image → Photo Editor', () => {
  it('hands the editor the picture itself', async () => {
    const item = { id: 1, mediaType: 'image', title: 'T', media: [{ type: 'image', role: 'result', previewUrl: 'https://cdn.example.test/a.jpg' }], categories: [], source: {} };
    openViralViewer([item], item, { deps: {} });
    [...document.querySelectorAll('button')].find((b) => /edit image/i.test(b.textContent)).click();
    [...document.querySelectorAll('button, [role="menuitem"]')].find((b) => /photo editor/i.test(b.textContent)).click();
    await vi.waitFor(() => expect(h.open).toHaveBeenCalled());
    expect(h.open.mock.calls[0][0].imageBlob?.size).toBeGreaterThan(0);
  });
});
