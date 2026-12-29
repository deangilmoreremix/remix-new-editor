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
  it('shows a video the feed labels as a picture as a video, and opens it in the video viewer', () => {
    const items = [pic(1), pic(2)];
    const openVideo = vi.fn();
    openViralViewer(items, items[0], { deps: {}, openVideo });
    const button = document.querySelector('.mdv-related-item');
    button.querySelector('img').dispatchEvent(new Event('error'));
    button.querySelector('img').dispatchEvent(new Event('error'));
    expect(button.querySelector('video').getAttribute('src')).toBe('https://cdn.example.test/2-preview.jpg#t=0.1');
    button.click();
    expect(openVideo).toHaveBeenCalledWith(expect.objectContaining({ id: 2, mediaType: 'video' }));
    expect(document.querySelector('.ims')).toBeNull();
  });
  it('drops a More like this entry that is neither a picture nor a video', () => {
    const items = [pic(1), pic(2)];
    openViralViewer(items, items[0], { deps: {}, openVideo: vi.fn() });
    const button = document.querySelector('.mdv-related-item');
    button.querySelector('img').dispatchEvent(new Event('error'));
    button.querySelector('img').dispatchEvent(new Event('error'));
    button.querySelector('video').dispatchEvent(new Event('error'));
    button.querySelector('video').dispatchEvent(new Event('error'));
    expect(document.querySelector('.mdv-related-item')).toBeNull();
  });
  it('moves a picture that turns out to be a video into the video viewer', () => {
    const openVideo = vi.fn();
    const items = [pic(1)];
    const made = [];
    const create = document.createElement.bind(document);
    const spy = vi.spyOn(document, 'createElement').mockImplementation((tag) => { const e = create(tag); if (tag === 'video') made.push(e); return e; });
    openViralViewer(items, items[0], { deps: {}, openVideo });
    const img = document.querySelector('.ims-img');
    img.dispatchEvent(new Event('error'));
    img.dispatchEvent(new Event('error'));
    spy.mockRestore();
    made.at(-1).dispatchEvent(new Event('loadedmetadata'));
    expect(openVideo).toHaveBeenCalledWith(expect.objectContaining({ id: 1, mediaType: 'video' }));
    expect(document.querySelector('.ims')).toBeNull();
  });
  it('ignores a late video check for a picture you have already stepped past', () => {
    const openVideo = vi.fn();
    const items = [pic(1), pic(2)];
    const made = [];
    const create = document.createElement.bind(document);
    const spy = vi.spyOn(document, 'createElement').mockImplementation((tag) => { const e = create(tag); if (tag === 'video') made.push(e); return e; });
    const view = openViralViewer(items, items[0], { deps: {}, openVideo });
    const img = document.querySelector('.ims-img');
    img.dispatchEvent(new Event('error'));
    img.dispatchEvent(new Event('error'));
    spy.mockRestore();
    view.onNavigate('next');
    made.at(-1).dispatchEvent(new Event('loadedmetadata'));
    expect(openVideo).not.toHaveBeenCalled();
    expect(document.querySelector('.ims-img').getAttribute('src')).toBe('https://cdn.example.test/2-preview.jpg');
  });
  it('tries every address as a video, not only the last', () => {
    const openVideo = vi.fn();
    const items = [pic(1), pic(2)];
    const made = [];
    const create = document.createElement.bind(document);
    const spy = vi.spyOn(document, 'createElement').mockImplementation((tag) => { const e = create(tag); if (tag === 'video') made.push(e); return e; });
    openViralViewer(items, items[0], { deps: {}, openVideo });
    const thumb = document.querySelector('img.mdv-related-img');
    thumb.dispatchEvent(new Event('error'));
    thumb.dispatchEvent(new Event('error'));
    const video = document.querySelector('video.mdv-related-img');
    expect(video.getAttribute('src')).toBe('https://cdn.example.test/2-preview.jpg#t=0.1');
    video.dispatchEvent(new Event('error'));
    expect(video.getAttribute('src')).toBe('https://cdn.example.test/2-source.jpg#t=0.1');
    const img = document.querySelector('.ims-img');
    img.dispatchEvent(new Event('error'));
    img.dispatchEvent(new Event('error'));
    made.at(-1).dispatchEvent(new Event('error'));
    spy.mockRestore();
    made.at(-1).dispatchEvent(new Event('loadedmetadata'));
    expect(openVideo.mock.calls[0][0].media[0].previewUrl).toBe('https://cdn.example.test/1-source.jpg');
  });
});
