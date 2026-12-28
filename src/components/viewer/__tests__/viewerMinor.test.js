// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openViralViewer } from '../openViralViewer.js';
import { MediaDetailView } from '../../MediaDetailView.js';

const pic = (id) => ({ id, mediaType: 'image', title: `P${id}`, categories: ['a'], source: {},
  media: [{ type: 'image', role: 'result', previewUrl: `https://cdn.example.test/${id}-preview.jpg`, sourceUrl: `https://cdn.example.test/${id}-source.jpg` }] });
afterEach(() => { MediaDetailView.closeActive(); document.body.innerHTML = ''; });

describe('viewer minor items', () => {
  it('uses the other address when a More like this thumbnail is broken', () => {
    const items = [pic(1), pic(2)];
    openViralViewer(items, items[0], { deps: {} });
    const thumb = document.querySelector('img.mdv-related-img');
    thumb.dispatchEvent(new Event('error'));
    expect(thumb.getAttribute('src')).toBe('https://cdn.example.test/2-source.jpg');
  });
  it('does not reload a lone picture on the arrow keys', () => {
    const view = openViralViewer([pic(1)], pic(1), { deps: {} });
    expect(view.onNavigate).toBeFalsy();
    expect(document.querySelector('[data-tool="next"]')).toBeNull();
  });
  it('steps to the next picture from inside full screen', () => {
    const items = [pic(1), pic(2)];
    const view = openViralViewer(items, items[0], { deps: {} });
    view.stage.enterFullscreen();
    view.stage.el.querySelector('[data-tool="next"]').click();
    const img = document.querySelector('.ims-img');
    expect(img.getAttribute('src')).toBe('https://cdn.example.test/2-preview.jpg');
    expect(document.querySelector('.ims').classList.contains('is-fullscreen')).toBe(true);
  });
});
