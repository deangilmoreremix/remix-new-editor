// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mounts = { mounted: 0, unmounted: 0, live: 0, fail: false };
vi.mock('../modals/EmbeddedMediaViewer.jsx', () => ({
  EmbeddedMediaViewer: class {
    constructor(o) { this.options = o; }
    mount(host) {
      if (mounts.fail) throw new Error('viewer exploded');
      mounts.mounted += 1; mounts.live += 1;
      host.innerHTML = '<div class="pm-root"><video class="media-el"></video></div>';
      this.host = host;
    }
    unmount() { mounts.unmounted += 1; mounts.live -= 1; if (this.host) this.host.innerHTML = ''; }
  },
}));
vi.mock('../studio/landingPageAction.js', () => ({ canMakeLandingPage: () => false, openLandingPageFor: vi.fn() }));
vi.mock('../studio/retargetAction.js', () => ({ canRetarget: () => false, retargetFor: vi.fn() }));
vi.mock('../../lib/security.js', () => ({ createSafeImage: vi.fn(), createSafeVideo: vi.fn() }));

import { MediaDetailView } from '../MediaDetailView.js';

const open = (o = {}) => { const v = new MediaDetailView({ mediaUrl: 'https://cdn.example.com/a.mp4', mediaType: 'video', title: 'Clip', prompt: 'a prompt', ...o }); v.show(); return v; };
const q = (s) => document.querySelector(s);

beforeEach(() => { mounts.mounted = 0; mounts.unmounted = 0; mounts.live = 0; mounts.fail = false; document.body.innerHTML = ''; vi.useFakeTimers(); });
afterEach(() => { MediaDetailView.closeActive(); vi.useRealTimers(); });

describe('MediaDetailView plays videos in the shared viewer', () => {
  it('mounts the shared viewer in place of the plain video', () => {
    open();
    expect(mounts.live).toBe(1);
    expect(q('.mdv-shared-viewer .pm-root')).not.toBeNull();
    expect(q('video.mdv-media-element')).toBeNull();
    expect(q('.mdv-media-inner').classList.contains('mdv-has-viewer')).toBe(true);
  });
  it('leaves images alone', () => {
    open({ mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.png' });
    expect(mounts.mounted).toBe(0);
    expect(q('img.mdv-media-element')).not.toBeNull();
  });
  it('sharedViewer:false keeps the plain video', () => {
    open({ sharedViewer: false });
    expect(mounts.mounted).toBe(0);
    expect(q('video.mdv-media-element')).not.toBeNull();
  });
  it('falls back to the plain video if the viewer cannot start (never a blank popup)', () => {
    mounts.fail = true;
    open();
    expect(q('video.mdv-media-element')).not.toBeNull();
    expect(q('.mdv-shared-viewer')).toBeNull();
  });
  it('releases the viewer on closeActive, destroy and hide', () => {
    open(); MediaDetailView.closeActive();
    expect(mounts.live).toBe(0);
    const v = open(); v.destroy(); vi.advanceTimersByTime(500);
    expect(mounts.live).toBe(0);
    const w = open(); w.hide(); vi.advanceTimersByTime(500);
    expect(mounts.live).toBe(0);
  });
  it('opening another popup never leaves two viewers behind', () => {
    open(); open({ title: 'Second' });
    vi.advanceTimersByTime(500);
    expect(mounts.live).toBe(1);
  });
  it('keeps the existing actions, prompt and Escape', () => {
    open();
    expect(q('[data-action="copy-prompt"]')).not.toBeNull();
    expect(q('[data-action="download"]')).not.toBeNull();
    expect(q('.mdv-prompt-text').textContent).toBe('a prompt');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    vi.advanceTimersByTime(500);
    expect(q('.mdv-container')).toBeNull();
    expect(mounts.live).toBe(0);
  });
  it('arrows pressed inside the viewer do not move the gallery; outside they still do', () => {
    const onNavigate = vi.fn();
    open({ galleryItems: [1, 2], onNavigate });
    q('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(onNavigate).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(onNavigate).toHaveBeenCalledWith('next');
  });
  it('setPrompt re-renders only the detail column, so the viewer is not restarted', () => {
    const v = open({ prompt: '', promptLoading: true });
    v.setPrompt('loaded');
    expect(mounts.mounted).toBe(1);
    expect(q('#mdv-prompt-text').textContent).toBe('loaded');
  });
});

describe('layout scoping classes', () => {
  it('are added while the viewer is hosted and removed when it is released', () => {
    open();
    expect(q('.mdv-media-wrap').classList.contains('mdv-wrap-has-viewer')).toBe(true);
    expect(q('.mdv-media-panel').classList.contains('mdv-panel-has-viewer')).toBe(true);
    MediaDetailView.closeActive();
    expect(document.querySelector('.mdv-wrap-has-viewer')).toBeNull();
  });
  it('a plain-video popup never gets them', () => {
    open({ sharedViewer: false });
    expect(q('.mdv-wrap-has-viewer')).toBeNull();
    expect(q('.mdv-panel-has-viewer')).toBeNull();
    expect(q('.mdv-media-badge')).not.toBeNull();
  });
});

describe('MediaDetailView action bar and more videos', () => {
  const bar = () => { const d = document.createElement('div'); d.id = 'bar'; d.textContent = 'Get link'; return d; };
  it('puts the action bar in the actions and drops the second Download button', () => {
    open({ actionsElement: bar() });
    expect(q('.mdv-actions > #bar')).not.toBeNull();
    expect(q('.mdv-actions [data-action="download"]')).toBeNull();
  });
  it('keeps the built-in Download when there is no action bar', () => {
    open();
    expect(q('.mdv-actions [data-action="download"]')).not.toBeNull();
  });
  it('keeps the action bar when the prompt is filled in later', () => {
    const view = open({ actionsElement: bar() });
    view.setPrompt('loaded later');
    expect(q('.mdv-actions > #bar')).not.toBeNull();
  });
  it('shows other videos with a video frame and opens the one picked', () => {
    const onRelatedClick = vi.fn();
    open({ relatedTitle: 'More of your videos', relatedItems: [{ url: 'https://cdn.example.com/b.mp4', type: 'video', title: 'B' }], onRelatedClick });
    expect(q('.mdv-related-title').textContent).toBe('More of your videos');
    expect(q('.mdv-related-item video').getAttribute('src')).toBe('https://cdn.example.com/b.mp4#t=0.1');
    q('.mdv-related-item').click();
    expect(onRelatedClick).toHaveBeenCalledWith(0);
  });
});

describe('MediaDetailView "Edit video"', () => {
  it('keeps the editors hidden until the button is pressed', () => {
    const onEdit = vi.fn();
    const view = new MediaDetailView({
      mediaUrl: 'https://cdn.example.com/a.mp4',
      mediaType: 'video',
      title: 'Clip',
      editGroups: [{ title: 'Change with AI', editors: [{ id: 'video', label: 'Video Studio' }] }],
      onEdit,
    });
    view.show();
    const menu = document.querySelector('.mdv-edit-menu');
    expect(menu.hidden).toBe(true);
    document.querySelector('.mdv-edit-toggle').click();
    expect(menu.hidden).toBe(false);
    menu.querySelector('[data-editor="video"]').click();
    expect(onEdit).toHaveBeenCalledWith('video');
    view.hide();
    document.body.innerHTML = '';
  });
});

describe('MediaDetailView image tools', () => {
  it('shows a plain picture unless imageTools is asked for', () => {
    open({ mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg' });
    expect(q('.ims')).toBeNull();
    expect(q('img.mdv-media-element')).not.toBeNull();
  });
  it('mounts the image stage, and Esc leaves full screen before closing', () => {
    const view = open({ mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg', imageTools: true });
    expect(q('.ims')).not.toBeNull();
    expect(q('[data-action="create-landing-page"]')).toBeNull();
    q('[data-tool="fullscreen"]').click();
    const press = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    press();
    expect(q('.ims.is-fullscreen')).toBeNull();
    expect(view.isOpen).toBe(true);
    press();
    vi.runAllTimers();
    expect(view.isOpen).toBe(false);
  });
});

describe('MediaDetailView with a window open over it', () => {
  it('leaves the keys to that window', () => {
    const onNavigate = vi.fn();
    const view = open({ mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg', imageTools: true, onNavigate });
    const editor = document.body.appendChild(document.createElement('div'));
    document.elementFromPoint = () => editor;
    for (const key of ['Escape', 'ArrowRight']) document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    vi.runAllTimers();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(view.isOpen).toBe(true);
    delete document.elementFromPoint;
  });
});
