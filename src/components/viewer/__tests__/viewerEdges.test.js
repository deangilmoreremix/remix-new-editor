// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ open: vi.fn(), fetch: vi.fn() }));
vi.mock('../../photo-editor/index.js', () => ({ openPhotoEditor: h.open }));
vi.mock('../pictureFetch.js', () => ({ pictureFetch: h.fetch }));

import { createImageStage } from '../imageStage.js';
import { openViralViewer } from '../openViralViewer.js';
import { MediaDetailView } from '../../MediaDetailView.js';

afterEach(() => { MediaDetailView.closeActive(); document.body.innerHTML = ''; });
const item = (id, url) => ({ id, mediaType: 'image', title: 'T', prompt: 'p', media: url ? [{ type: 'image', role: 'result', previewUrl: url }] : [], categories: [], source: {} });
const click = (re) => [...document.querySelectorAll('button, [role="menuitem"]')].find((b) => re.test(b.textContent)).click();

describe('viewer edge cases', () => {
  it('a prompt with no picture shows no empty picture box', () => {
    openViralViewer([], item(1), {});
    expect(document.querySelector('.mdv-overlay img[src=""]')).toBeNull();
  });

  it('a new picture drops "own size" at once, not at the next view change', () => {
    const s = createImageStage({ url: 'https://x.test/small.jpg' });
    document.body.appendChild(s.el);
    const frame = s.el.querySelector('.ims-frame');
    Object.defineProperties(frame, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    Object.defineProperties(s.img, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
    s.el.querySelector('[data-tool="actual"]').click();
    s.setUrl('https://x.test/b.jpg');
    expect(s.img.style.objectFit).toBe('contain');
    s.destroy();
  });

  it('does not open the Photo Editor after its viewer was closed', async () => {
    let done;
    h.fetch.mockReturnValue(new Promise((r) => { done = r; }));
    openViralViewer([item(1, 'https://x.test/a.jpg')], item(1, 'https://x.test/a.jpg'), { deps: {} });
    click(/edit image/i); click(/photo editor/i);
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalled());
    MediaDetailView.closeActive();
    done(new Response('x'));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.open).not.toHaveBeenCalled();
  });
});
