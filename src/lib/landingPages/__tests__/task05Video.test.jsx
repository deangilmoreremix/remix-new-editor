// @vitest-environment jsdom
// Task 05 (per-prospect video, VP-049): which videos a prospect's variant may carry, that an unapproved one never reaches the page, and that
// the existing player never keeps the previous prospect's video, state or error when the prospect changes. Vitest/jsdom only: not a browser.
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { PageContext } from '../editor/context.js';
import { VideoPlayer } from '../editor/components.jsx';
import { sanitizeVariant, sanitizeVariantVideo, applyVariantToPuck, stripUnapprovedAssets, unapprovedAssetUrls } from '../enhance/variants.js';

afterEach(() => { document.body.innerHTML = ''; });
const YT = 'abcDEF12345';

describe('which video a prospect variant may carry', () => {
  it('direct https files (mp4, webm, mov, m4v, m3u8) and YouTube / Vimeo / Wistia addresses are kept; providers are rewritten to the canonical watch address', () => {
    expect(sanitizeVariantVideo('https://cdn.test/a.mp4?x=1')).toBe('https://cdn.test/a.mp4?x=1');
    expect(sanitizeVariantVideo('https://cdn.test/live/a.m3u8')).toMatch(/\.m3u8$/);
    expect(sanitizeVariantVideo(`https://youtu.be/${YT}?t=3`)).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(sanitizeVariantVideo('https://player.vimeo.com/video/123456789')).toContain('vimeo.com/123456789');
    expect(sanitizeVariantVideo('https://acme.wistia.com/medias/abc123xyz9')).toContain('abc123xyz9');
  });
  it('refuses plain http, javascript:, data:, credentials, a provider address that is not a video, a picture and a web page', () => {
    for (const u of ['http://cdn.test/a.mp4', 'javascript:alert(1)', 'data:video/mp4;base64,AAAA', 'https://user:pw@cdn.test/a.mp4', 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv', 'https://vimeo.com/user', 'https://cdn.test/a.png', 'https://example.com/page', 'https://youtube.com.evil.com/watch?v=' + YT, '']) {
      expect(sanitizeVariantVideo(u), u).toBe('');
    }
  });
  it('sanitizeVariant keeps the embed and drops the rest; the page gets it in the hero video slot', () => {
    const v = sanitizeVariant({ headline: 'Hey Sarah', video: `https://youtu.be/${YT}` });
    expect(v.video).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(sanitizeVariant({ video: 'https://user:pw@cdn.test/a.mp4' }).video).toBeUndefined();
    const data = { root: { props: {} }, content: [{ type: 'Hero', props: { id: 'h', slotVideo: '' } }], zones: {} };
    const out = applyVariantToPuck(data, v);
    expect(out.data.content[0].props.slotVideo).toBe(v.video);
    expect(data.content[0].props.slotVideo).toBe('');   // the saved page is not rewritten
  });
  it('a video the business profile does not approve is excluded, whatever way it was typed (youtu.be = watch?v=)', () => {
    const config = { businessProfile: { assets: [{ url: `https://www.youtube.com/watch?v=${YT}`, approved: false, rights: 'unknown' }, { url: 'https://cdn.test/ok.mp4', approved: true, rights: 'owned' }, { url: 'https://cdn.test/no.mp4', approved: true, rights: 'unknown' }] } };
    const blocked = unapprovedAssetUrls(config);
    expect(stripUnapprovedAssets({ video: `https://youtu.be/${YT}` }, blocked).video).toBeUndefined();
    expect(stripUnapprovedAssets({ video: 'https://cdn.test/no.mp4' }, blocked).video).toBeUndefined();
    expect(stripUnapprovedAssets({ video: 'https://cdn.test/ok.mp4' }, blocked).video).toBe('https://cdn.test/ok.mp4');
  });
});

const ctx = (page, extra = {}) => ({ page, handlers: {}, preview: false, tokens: {}, ...extra });
async function mount(node) {
  const host = document.createElement('div'); document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(node); });
  return { host, render: (n) => act(async () => { root.render(n); }) };
}

describe('the existing player after the prospect changes', () => {
  it('a new prospect gets their own video, a fresh player and no error left from the previous one', async () => {
    const a = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://cdn.test/sunshine.mp4" /></PageContext.Provider>;
    const b = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://cdn.test/dune.mp4" /></PageContext.Provider>;
    const m = await mount(a);
    expect(m.host.querySelector('video').getAttribute('src')).toBe('https://cdn.test/sunshine.mp4');
    // the first prospect's video fails to load: a clear message with a link to the video
    await act(async () => { m.host.querySelector('video').dispatchEvent(new Event('error')); });
    const err = m.host.querySelector('[data-video-error]');
    expect(err.textContent).toContain('could not be played');
    expect(err.querySelector('a').getAttribute('href')).toBe('https://cdn.test/sunshine.mp4');
    await m.render(b);   // a different prospect: nothing of the first one stays
    expect(m.host.querySelector('video').getAttribute('src')).toBe('https://cdn.test/dune.mp4');
    expect(m.host.querySelector('[data-video-error]')).toBeNull();
    expect(m.host.innerHTML).not.toContain('sunshine');
  });
  it('an embed for one prospect is replaced by another prospect\'s embed, never kept', async () => {
    const yt = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo={`https://www.youtube.com/watch?v=${YT}`} /></PageContext.Provider>;
    const vm = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://vimeo.com/123456789" /></PageContext.Provider>;
    const m = await mount(yt);
    expect(m.host.querySelector('[data-embed="youtube"]')).not.toBeNull();
    await m.render(vm);
    expect(m.host.querySelector('[data-embed="youtube"]')).toBeNull();
    expect(m.host.querySelector('[data-embed="vimeo"]')).not.toBeNull();
    await m.render(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://cdn.test/dune.mp4" /></PageContext.Provider>);
    expect(m.host.querySelector('[data-embed]')).toBeNull();
    expect(m.host.querySelector('video').getAttribute('src')).toBe('https://cdn.test/dune.mp4');
  });
});
