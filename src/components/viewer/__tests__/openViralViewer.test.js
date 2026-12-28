// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaDetailView } from '../../MediaDetailView.js';
import { openViralViewer } from '../openViralViewer.js';

const items = [
  { imglumeId: 'a', title: 'First', prompt: 'one', mediaType: 'image', categories: ['x'], media: [{ previewUrl: 'https://x.test/1.jpg', sourceUrl: 'https://x.test/1-src.jpg' }] },
  { imglumeId: 'v', title: 'Clip', prompt: 'vid', mediaType: 'video', categories: ['x'], media: [] },
  { imglumeId: 2, title: 'Second', prompt: 'two', mediaType: 'image', categories: ['x'], media: [{ previewUrl: 'https://x.test/2.jpg' }] },
];
const q = (s) => document.querySelector(s);
beforeEach(() => { document.body.innerHTML = ''; vi.useFakeTimers(); });
afterEach(() => { MediaDetailView.closeActive(); vi.useRealTimers(); });

describe('openViralViewer', () => {
  it('opens a picture with tools, position and related pictures, and steps to the next picture', () => {
    openViralViewer(items, items[0]);
    expect(q('.ims')).not.toBeNull();
    expect(q('.mdv-nav-counter').textContent).toBe('1 / 2');
    expect(document.querySelectorAll('[data-action="related"]').length).toBe(1);
    q('[data-action="next"]').click();
    expect(q('.mdv-overlay, body').textContent).toContain('Second');
    expect(q('.ims-img').getAttribute('src')).toBe('https://x.test/2.jpg');
  });
  it('stays full screen when stepping to another picture', () => {
    openViralViewer(items, items[0]);
    q('[data-tool="fullscreen"]').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(q('.ims-img').getAttribute('src')).toBe('https://x.test/2.jpg');
    expect(q('.ims.is-fullscreen')).not.toBeNull();
  });
  it('ignores a video', () => {
    expect(openViralViewer(items, items[1])).toBeNull();
    expect(q('.ims')).toBeNull();
  });
  it('falls back to the source picture when the preview fails', () => {
    openViralViewer(items, items[0]);
    q('.ims-img').dispatchEvent(new Event('error'));
    expect(q('.ims-img').getAttribute('src')).toBe('https://x.test/1-src.jpg');
  });
});

describe('a prompt with no picture', () => {
  it('still opens a view with the prompt and Create This Style', () => {
    const onCreateStyle = vi.fn();
    const view = openViralViewer(items, { imglumeId: 't', title: 'Words', prompt: 'a long text only prompt', mediaType: 'image', media: [] }, { onCreateStyle });
    expect(view).toBeTruthy();
    expect(document.body.textContent).toContain('a long text only prompt');
    expect(document.body.textContent).toContain('Create This Style');
    expect(q('.ims')).toBeNull();
  });
});
