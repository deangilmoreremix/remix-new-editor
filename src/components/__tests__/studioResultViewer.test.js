// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = { live: 0, mounted: 0, fail: false, noVideo: false };
vi.mock('../modals/EmbeddedMediaViewer.jsx', () => ({
  EmbeddedMediaViewer: class {
    constructor(o) { this.o = o; }
    mount(host) {
      if (state.fail) throw new Error('boom');
      state.mounted += 1; state.live += 1;
      host.innerHTML = state.noVideo ? '<div class="pm-root"></div>' : `<div class="pm-root"><video class="media-el" src="${this.o.mediaUrl}"></video></div>`;
      this.host = host;
    }
    unmount() { state.live -= 1; if (this.host) this.host.innerHTML = ''; }
  },
}));
import { mountResultViewer, releaseResultViewer } from '../studio/resultViewer.js';

const box = () => { const b = document.createElement('div'); b.innerHTML = '<video id="plain" src="https://x/old.mp4"></video>'; document.body.appendChild(b); return b; };
beforeEach(() => { state.live = 0; state.mounted = 0; state.fail = false; state.noVideo = false; document.body.innerHTML = ''; });
afterEach(() => { document.body.innerHTML = ''; });

describe('mountResultViewer', () => {
  it('replaces the plain video with the viewer and hands back the real <video>', () => {
    const b = box();
    const h = mountResultViewer(b, { url: 'https://x/a.mp4' });
    expect(h).not.toBeNull();
    expect(b.querySelector('#plain')).toBeNull();
    expect(b.querySelectorAll('.result-shared-viewer')).toHaveLength(1);
    expect(h.media.getAttribute('src')).toBe('https://x/a.mp4');
    expect(b.querySelector('video')).toBe(h.media);
  });
  it('autoplays and loops by default; the studio can switch that off', () => {
    const h = mountResultViewer(box(), { url: 'https://x/a.mp4' });
    expect(h.viewer.o).toMatchObject({ autoplay: true, loop: true, compact: true, remember: false });
    const g = mountResultViewer(box(), { url: 'https://x/a.mp4', autoplay: false, loop: false });
    expect(g.viewer.o).toMatchObject({ autoplay: false, loop: false });
  });
  it('returns null and leaves the plain video alone if the viewer cannot start', () => {
    state.fail = true;
    const b = box();
    expect(mountResultViewer(b, { url: 'https://x/a.mp4' })).toBeNull();
    expect(b.querySelector('#plain')).not.toBeNull();
    expect(b.querySelector('.result-shared-viewer')).toBeNull();
  });
  it('returns null when the viewer made no video, or there is no url', () => {
    state.noVideo = true;
    const b = box();
    expect(mountResultViewer(b, { url: 'https://x/a.mp4' })).toBeNull();
    expect(b.querySelector('#plain')).not.toBeNull();
    state.noVideo = false;
    expect(mountResultViewer(b, {})).toBeNull();
    expect(mountResultViewer(null, { url: 'https://x/a.mp4' })).toBeNull();
  });
  it('release frees the viewer and is safe twice or with null', () => {
    const h = mountResultViewer(box(), { url: 'https://x/a.mp4' });
    expect(state.live).toBe(1);
    releaseResultViewer(h);
    expect(state.live).toBe(0);
    expect(() => { releaseResultViewer(h); releaseResultViewer(null); }).not.toThrow();
  });
  it('a second result replaces the first without stacking viewers', () => {
    const b = box();
    let h = mountResultViewer(b, { url: 'https://x/1.mp4' });
    releaseResultViewer(h);
    h = mountResultViewer(b, { url: 'https://x/2.mp4' });
    expect(state.live).toBe(1);
    expect(b.querySelectorAll('.result-shared-viewer')).toHaveLength(1);
    expect(b.querySelector('video').getAttribute('src')).toBe('https://x/2.mp4');
  });
});

import { upgradeResultVideo } from '../studio/resultViewer.js';
describe('upgradeResultVideo', () => {
  const page = () => { document.body.innerHTML = '<div id="card"><video id="plain" src="https://x/a.mp4"></video><a download>Download</a></div>'; return document.querySelector('#plain'); };
  it('wraps the plain video in a holder in the same place and puts the viewer in it', () => {
    const plain = page();
    const h = upgradeResultVideo(plain, { autoplay: false });
    expect(h).not.toBeNull();
    const card = document.querySelector('#card');
    expect(card.firstElementChild.className).toBe('result-viewer-holder');
    expect(card.querySelector('a[download]')).not.toBeNull(); // everything else untouched
    expect(card.querySelector('video').getAttribute('src')).toBe('https://x/a.mp4');
    expect(h.viewer.o.autoplay).toBe(false);
  });
  it('if the viewer cannot start, the plain video is still there, in its holder', () => {
    state.fail = true;
    const plain = page();
    expect(upgradeResultVideo(plain)).toBeNull();
    expect(document.querySelector('#plain')).not.toBeNull();
  });
  it('does nothing without a video or a source', () => {
    expect(upgradeResultVideo(null)).toBeNull();
    document.body.innerHTML = '<video></video>';
    expect(upgradeResultVideo(document.querySelector('video'))).toBeNull();
  });
});
