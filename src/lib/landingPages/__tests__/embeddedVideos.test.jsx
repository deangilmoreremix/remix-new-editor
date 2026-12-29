// @vitest-environment jsdom
/* global DOMParser, MessageEvent */
/* global createTracker, cleanBrowserEvent, normalizeVideo, withEmbedProviders, withPageTracking -- used only by skipped cases: those pieces are not ported to this repo */
// VP-007: embedded business videos (YouTube, Vimeo, Wistia) inside the page's video player.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
// the player keeps which events it already sent in sessionStorage (once per visit): every test starts a new visit
beforeEach(() => { try { window.sessionStorage.clear(); } catch { /* none */ } });
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { PageContext, ProfileVideosContext, ViewerContext } from '../editor/context.js';
import { VideoPlayer } from '../editor/components.jsx';
import { imageField } from '../editor/ImageField.jsx';
import { createEmbedPlayer } from '../editor/embedAdapters.js';
import { parseEmbed, embedPlayerSrc, isAllowedEmbedSrc, canonicalEmbedUrl, providerThumbnail, withEmbedMeta, readEmbedMeta, sanitizeVideoSlot, isProviderHost, EMBED_ORIGINS } from '../enhance/embedProviders.js';
import { classifyVideoUrl, videoPlayerSource } from '../enhance/factUtils.js';
import { approvedProfileVideos } from '../enhance/profileVideos.js';
import { sanitizePuck } from '../enhance/sanitizePuck.js';

const YT = 'abcDEF12345';
afterEach(() => { document.body.innerHTML = ''; document.head.innerHTML = ''; delete window.YT; delete window.__vpYouTubeApi; delete window.onYouTubeIframeAPIReady; delete window._wq; vi.useRealTimers(); });

describe('provider recognition and id normalisation', () => {
  it('YouTube: watch, youtu.be, embed, shorts, live, nocookie, mobile', () => {
    const same = [`https://www.youtube.com/watch?v=${YT}`, `https://youtube.com/watch?feature=share&v=${YT}&t=4`, `https://youtu.be/${YT}?t=3`, `https://www.youtube.com/embed/${YT}`, `https://www.youtube-nocookie.com/embed/${YT}?rel=0`, `https://www.youtube.com/shorts/${YT}`, `https://m.youtube.com/watch?v=${YT}`, `https://www.youtube.com/live/${YT}`];
    same.forEach((u) => expect(parseEmbed(u)).toMatchObject({ provider: 'youtube', id: YT, https: true, key: `youtube:${YT}` }));
  });
  it('Vimeo: vimeo.com/ID, player.vimeo.com/video/ID, with the unlisted hash from the path or h=', () => {
    expect(parseEmbed('https://vimeo.com/123456789')).toMatchObject({ provider: 'vimeo', id: '123456789' });
    expect(parseEmbed('https://vimeo.com/123456789').hash).toBeUndefined();
    expect(parseEmbed('https://player.vimeo.com/video/123456789')).toMatchObject({ provider: 'vimeo', id: '123456789' });
    expect(parseEmbed('https://vimeo.com/channels/staffpicks/123456789')).toMatchObject({ id: '123456789' });
    expect(parseEmbed('https://vimeo.com/123456789/AbCdEf0123')).toMatchObject({ id: '123456789', hash: 'abcdef0123' });
    expect(parseEmbed('https://player.vimeo.com/video/123456789?h=abcdef0123&dnt=1')).toMatchObject({ id: '123456789', hash: 'abcdef0123' });
    expect(parseEmbed('https://player.vimeo.com/video/123456789?h=not-a-hash!').hash).toBeUndefined();
  });
  it('Wistia: wistia.com/medias, fast.wistia.net/embed/iframe, account subdomains, wi.st', () => {
    for (const u of ['https://fast.wistia.net/embed/iframe/abc123xyz9', 'https://acme.wistia.com/medias/ABC123xyz9', 'https://wistia.com/medias/abc123xyz9', 'https://wi.st/medias/abc123xyz9', 'https://fast.wistia.net/embed/medias/abc123xyz9.json'.replace('.json', '')]) {
      expect(parseEmbed(u)).toMatchObject({ provider: 'wistia', id: 'abc123xyz9' });
    }
  });
  it('rejects everything else, including hostile and look-alike addresses', () => {
    const bad = [
      '', 'not a url', 'javascript:alert(1)', 'data:text/html,<iframe src=//evil>', 'vbscript:x', 'file:///etc/passwd', 'blob:https://youtube.com/1', 'ftp://youtube.com/watch?v=' + YT,
      `https://youtube.com.evil.com/watch?v=${YT}`, `https://evil.com/youtube.com/watch?v=${YT}`, `https://notyoutube.com/watch?v=${YT}`, `https://youtube.com@evil.com/embed/${YT}`, `https://youtube.com:8443/embed/${YT}`,
      `https://user:pw@www.youtube.com/watch?v=${YT}`, `https://www.youtube.com\\@evil.com/watch?v=${YT}`, `https://xn--youtub-0ya.com/watch?v=${YT}`, `https://youtubе.com/watch?v=${YT}`,
      'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv', 'https://www.youtube.com/watch?v=short', `https://www.youtube.com/watch?v=${YT}x`.replace(YT + 'x', 'abc'),
      'https://vimeo.com.evil.com/123456789', 'https://evilvimeo.com/123456789', 'https://player.vimeo.com.evil.com/video/123456789', 'https://vimeo.com/user123', 'https://vimeo.com/channels/staffpicks',
      'https://evilwistia.com/medias/abc123xyz9', 'https://wistia.com.evil.com/medias/abc123xyz9', 'https://fast.wistia.net.evil.com/embed/iframe/abc123xyz9', 'https://wi.st.evil.com/medias/abc123xyz9',
      'https://example.com/embed/' + YT, 'https://example.com/clip.mp4', '//youtube.com/watch?v=' + YT,
    ];
    bad.forEach((u) => expect(parseEmbed(u), u).toBeNull());
    expect(isProviderHost('https://www.youtube.com/channel/x')).toBe(true);
    expect(isProviderHost('https://youtube.com.evil.com/x')).toBe(false);
  });
  it('classifyVideoUrl agrees (same keys as before, files untouched) and the player now plays all three providers', () => {
    expect(classifyVideoUrl(`https://youtu.be/${YT}?t=3`).key).toBe(classifyVideoUrl(`https://www.youtube.com/watch?v=${YT}`).key);
    expect(classifyVideoUrl('https://cdn.test/a.mp4')).toMatchObject({ kind: 'file', playableFile: true });
    expect(classifyVideoUrl('https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv')).toBeNull();
    for (const [u, p] of [[`https://youtu.be/${YT}`, 'youtube'], ['https://vimeo.com/123456789', 'vimeo'], ['https://wi.st/medias/abc123xyz9', 'wistia']]) {
      expect(videoPlayerSource({ url: u, title: 'T' })).toMatch(/^https:\/\//);
      expect(classifyVideoUrl(u).provider).toBe(p);
    }
    expect(videoPlayerSource({ url: `http://www.youtube.com/watch?v=${YT}` })).toBe('');   // plain http is never played
  });
});

describe('the iframe address is built only from provider + id on an allow-listed origin', () => {
  it('builds the three players and nothing else', () => {
    expect(embedPlayerSrc(parseEmbed(`https://youtu.be/${YT}`))).toMatch(new RegExp(`^${EMBED_ORIGINS.youtube}/embed/${YT}\\?enablejsapi=1`));
    expect(embedPlayerSrc(parseEmbed('https://vimeo.com/123456789/abcdef0123'))).toBe('https://player.vimeo.com/video/123456789?h=abcdef0123&api=1&dnt=1&playsinline=1');
    expect(embedPlayerSrc(parseEmbed('https://wi.st/medias/abc123xyz9'))).toMatch(/^https:\/\/fast\.wistia\.net\/embed\/iframe\/abc123xyz9\?/);
    ['youtube', 'vimeo', 'wistia'].forEach((p) => expect(embedPlayerSrc({ provider: p, id: '../../evil"onload=1' })).toBe(''));
    expect(embedPlayerSrc({ provider: 'evil', id: YT })).toBe(''); expect(embedPlayerSrc(null)).toBe('');
  });
  it('isAllowedEmbedSrc refuses any other host, scheme, port, path or user info', () => {
    expect(isAllowedEmbedSrc(embedPlayerSrc(parseEmbed(`https://youtu.be/${YT}`)))).toBe(true);
    expect(isAllowedEmbedSrc(embedPlayerSrc(parseEmbed('https://vimeo.com/123456789')))).toBe(true);
    expect(isAllowedEmbedSrc(embedPlayerSrc(parseEmbed('https://wi.st/medias/abc123xyz9')))).toBe(true);
    for (const u of ['https://evil.com/embed/' + YT, `https://www.youtube.com/embed/${YT}`, `http://www.youtube-nocookie.com/embed/${YT}`, `https://www.youtube-nocookie.com.evil.com/embed/${YT}`, `https://www.youtube-nocookie.com:444/embed/${YT}`,
      `https://user@www.youtube-nocookie.com/embed/${YT}`, 'https://www.youtube-nocookie.com/watch?v=' + YT, 'https://player.vimeo.com/api/x', 'https://player.vimeo.com/video/abc', 'https://fast.wistia.net/assets/external/E-v1.js', 'javascript:alert(1)', 'data:text/html,x', '', null, undefined]) {
      expect(isAllowedEmbedSrc(u), String(u)).toBe(false);
    }
  });
  it('canonical address, provider picture (YouTube only) and saved meta round trip', () => {
    expect(canonicalEmbedUrl(parseEmbed(`https://www.youtube.com/embed/${YT}`))).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(providerThumbnail(parseEmbed(`https://youtu.be/${YT}`))).toBe(`https://img.youtube.com/vi/${YT}/hqdefault.jpg`);
    expect(providerThumbnail(parseEmbed('https://vimeo.com/123456789'))).toBe('');
    const url = withEmbedMeta(`https://youtu.be/${YT}`, { title: 'Our <b>story</b> (2026)', sourcePage: 'https://acme.example/about', thumbnail: 'https://cdn.example/t.jpg' });
    expect(url).toMatch(new RegExp(`^https://www\\.youtube\\.com/watch\\?v=${YT}#vp=`)); expect(url).not.toMatch(/[()'"<>\s]/);
    expect(readEmbedMeta(url)).toEqual({ title: 'Our b story /b (2026)'.replace('b story /b', 'b story /b'), sourcePage: 'https://acme.example/about', thumbnail: 'https://cdn.example/t.jpg' });
    expect(readEmbedMeta(withEmbedMeta(`https://youtu.be/${YT}`, { sourcePage: 'javascript:alert(1)', thumbnail: 'http://x.test/a.jpg' }))).toEqual({ title: '', sourcePage: '', thumbnail: '' });
    expect(withEmbedMeta('https://example.com/x.mp4', { title: 't' })).toBe('');
    expect(withEmbedMeta(`http://youtu.be/${YT}`, {})).toBe('');
    expect(withEmbedMeta(`https://youtu.be/${YT}`, { title: 'x'.repeat(500), sourcePage: 'https://a.example/' + 'p'.repeat(550), thumbnail: 'https://a.example/' + 't'.repeat(550) }).length).toBeLessThan(2000);
  });
});

describe('the saved config and the public render refuse any other src', () => {
  const hero = (slotVideo) => ({ content: [{ type: 'Hero', props: { id: 'h1', slotVideo } }], root: { props: {} }, zones: {} });
  const saved = (v) => sanitizePuck(hero(v)).content[0].props.slotVideo;
  it('an embed is kept in canonical form; files, tokens and empty values are untouched', () => {
    expect(saved(`https://youtu.be/${YT}?t=9&evil=1`)).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(saved('https://vimeo.com/channels/x/123456789')).toBe('https://vimeo.com/123456789');
    expect(saved('https://cdn.test/a.mp4')).toBe('https://cdn.test/a.mp4'); expect(saved('{{custom3}}')).toBe('{{custom3}}'); expect(saved('')).toBe('');
  });
  it('a provider address that is not a video, plain http, or a look-alike embed never survives as an embed', () => {
    expect(saved('https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv')).toBe('');
    expect(saved(`http://youtu.be/${YT}`)).toBe('');
    expect(saved('https://vimeo.com/user123')).toBe('');
    // not a provider host: stays a plain address that only ever becomes a <video src>, never an iframe
    const look = saved(`https://youtube.com.evil.com/embed/${YT}`);
    expect(parseEmbed(look)).toBeNull();
  });
  it('also sanitises components inside zones and slots', () => {
    const out = sanitizePuck({ content: [], root: { props: {} }, zones: { 'a:z': [{ type: 'Hero', props: { id: 'z1', slotVideo: 'https://www.youtube.com/channel/x' } }] } });
    expect(out.zones['a:z'][0].props.slotVideo).toBe('');
  });
});

// ------------------------------------------------------------------------------------------------ adapters (fake providers)
function installFakeYouTube() {
  const made = [];
  window.YT = { Player: class {
    constructor(el, opts) {
      this.opts = opts; made.push(this); this.t = 0; this.d = 120;
      const f = document.createElement('iframe'); f.src = `${opts.host}/embed/${opts.videoId}?enablejsapi=1`; el.replaceWith(f); this.frame = f;
      setTimeout(() => opts.events.onReady({}), 0);
    }
    playVideo() { this.opts.events.onStateChange({ data: 1 }); }
    pauseVideo() { this.opts.events.onStateChange({ data: 2 }); }
    seekTo(t) { this.t = t; }
    getCurrentTime() { return this.t; }
    getDuration() { return this.d; }
    destroy() { this.frame?.remove(); }
  } };
  return made;
}
const wait = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const ctx = (page, extra = {}) => ({ page, tokens: {}, handlers: {}, preview: false, ...extra });
async function mount(node) {
  const host = document.createElement('div'); document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(node); });
  return { host, root, unmount: () => act(async () => { root.unmount(); }) };
}

describe('the player shows a facade and loads nothing before play', () => {
  const embedUrl = withEmbedMeta(`https://youtu.be/${YT}`, { title: 'Our story', sourcePage: 'https://acme.example/about' });
  it('server render: a play button over the picture, no iframe, no script, no <video>', () => {
    const out = renderToString(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo={embedUrl} /></PageContext.Provider>);
    expect(out).toContain('pk-embed-facade'); expect(out).not.toContain('<iframe'); expect(out).not.toContain('<script'); expect(out).not.toContain('<video');
    expect(out).toContain(`https://img.youtube.com/vi/${YT}/hqdefault.jpg`); expect(out).toContain('aria-label="Play video: Our story"');
  });
  it('a discovered picture beats the provider picture; the owner\'s own slot picture beats both; a design stock picture loses', () => {
    const withThumb = withEmbedMeta(`https://youtu.be/${YT}`, { thumbnail: 'https://cdn.example/found.jpg' });
    const html = (props) => renderToString(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer {...props} /></PageContext.Provider>);
    expect(html({ slotVideo: withThumb, poster: '/landing-art/x/p.webp' })).toContain('https://cdn.example/found.jpg');
    expect(html({ slotVideo: withThumb, slotImage: 'https://cdn.example/mine.png' })).toContain('https://cdn.example/mine.png');
  });
  it('no third-party script or frame exists until the facade is pressed; pressing it loads the provider once', async () => {
    const made = installFakeYouTube();
    const m = await mount(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo={embedUrl} /></PageContext.Provider>);
    expect(m.host.querySelector('iframe')).toBeNull(); expect(document.querySelector('script[data-vp-embed]')).toBeNull(); expect(made).toHaveLength(0);
    await act(async () => { m.host.querySelector('.pk-embed-facade').click(); });
    await wait(5);
    expect(made).toHaveLength(1); expect(made[0].opts.host).toBe(EMBED_ORIGINS.youtube); expect(made[0].opts.videoId).toBe(YT);
    expect(isAllowedEmbedSrc(m.host.querySelector('iframe').src)).toBe(true);
    expect(m.host.querySelector('[data-embed-state]').getAttribute('data-embed-state')).toBe('ready');
    await m.unmount();
  });
  it('provider events become the existing play / progress / complete handlers, with the provider', async () => {
    const made = installFakeYouTube();
    const onPlay = vi.fn(); const onProgress = vi.fn(); const onComplete = vi.fn(); const onInteraction = vi.fn();
    const m = await mount(<PageContext.Provider value={ctx({ video_url: '' }, { handlers: { onPlay, onProgress, onComplete, onInteraction } })}><VideoPlayer slotVideo={embedUrl} /></PageContext.Provider>);
    await act(async () => { m.host.querySelector('.pk-embed-facade').click(); });
    await wait(5);
    const p = made[0];
    await act(async () => { p.playVideo(); });
    expect(onPlay).toHaveBeenCalledTimes(1); expect(onPlay).toHaveBeenCalledWith({ provider: 'youtube' });
    for (let t = 10; t <= 91; t += 2) { p.t = t; await act(async () => { p.opts.events.onStateChange({ data: 1 }); }); }
    expect(onPlay).toHaveBeenCalledTimes(1);   // once
    expect(onProgress.mock.calls.map((c) => c[0])).toEqual(['progress_25', 'progress_50', 'progress_75']);
    expect(onProgress.mock.calls.every((c) => c[1]?.provider === 'youtube')).toBe(true);
    p.t = 92.2; await act(async () => { p.opts.events.onStateChange({ data: 1 }); });
    await act(async () => { p.pauseVideo(); });
    expect(onInteraction.mock.calls.some((c) => c[0] === 'embed_watch' && c[1].provider === 'youtube' && c[1].to > c[1].from)).toBe(true);
    await act(async () => { p.opts.events.onStateChange({ data: 0 }); });
    expect(onComplete).toHaveBeenCalledWith({ provider: 'youtube' });
    await m.unmount();
  });
  it('the editor preview records nothing', async () => {
    const made = installFakeYouTube(); const onPlay = vi.fn();
    const m = await mount(<PageContext.Provider value={ctx({ video_url: '' }, { preview: true, handlers: { onPlay } })}><VideoPlayer slotVideo={embedUrl} /></PageContext.Provider>);
    await act(async () => { m.host.querySelector('.pk-embed-facade').click(); }); await wait(5);
    await act(async () => { made[0].playVideo(); });
    expect(onPlay).not.toHaveBeenCalled(); await m.unmount();
  });
  // Stays skipped: remix's interactive-video layer drives a <video> element; cues over a provider's iframe are a later change.
  it.skip('time-based cues follow the embed: a cue shows at its time and a chapter button seeks the provider', async () => {
    const made = installFakeYouTube();
    const cues = JSON.stringify([{ id: 'c1', type: 'cta', start: 20, end: 60, label: 'Book now', action: { kind: 'link', value: 'https://example.com/book' } }]);
    const m = await mount(<PageContext.Provider value={ctx({ video_url: '' })}><ViewerContext.Provider value={{ cues }}><VideoPlayer slotVideo={embedUrl} /></ViewerContext.Provider></PageContext.Provider>);
    await act(async () => { m.host.querySelector('.pk-embed-facade').click(); }); await wait(5);
    expect(m.host.textContent).not.toContain('Book now');
    made[0].t = 25; await act(async () => { made[0].playVideo(); });
    expect(m.host.textContent).toContain('Book now');
    await m.unmount();
  });
  it('speed / quality / captions are said to use the provider\'s own controls (a visible note), never silently dropped', async () => {
    const out = renderToString(<PageContext.Provider value={ctx({ video_url: '' })}><ViewerContext.Provider value={{ extras: 'yes' }}><VideoPlayer slotVideo={embedUrl} /></ViewerContext.Provider></PageContext.Provider>);
    expect(out).toContain('data-embed-note'); expect(out.replace(/<!-- -->/g, '')).toMatch(/YouTube&#x27;s own controls/);
    expect(out).not.toContain('Playback speed');
  });
});

describe('errors: "This video can\'t be played here", with a link and the source, never a loop', () => {
  const embedUrl = withEmbedMeta(`https://youtu.be/${YT}`, { title: 'Our story', sourcePage: 'https://acme.example/about' });
  const press = async (m) => { await act(async () => { m.host.querySelector('.pk-embed-facade').click(); }); };
  it('YouTube refuses embedding (150)', async () => {
    window.YT = { Player: class { constructor(el, opts) { this.f = document.createElement('iframe'); el.replaceWith(this.f); setTimeout(() => opts.events.onError({ data: 150 }), 0); } destroy() { this.f.remove(); } } };
    const m = await mount(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo={embedUrl} /></PageContext.Provider>);
    await press(m); await wait(5);
    const err = m.host.querySelector('[data-embed-error]'); expect(err.textContent).toContain("This video can't be played here.");
    expect(err.querySelector('a[href="https://www.youtube.com/watch?v=abcDEF12345"]').getAttribute('rel')).toBe('noopener noreferrer');
    expect(err.querySelector('[data-embed-source]').textContent).toMatch(/Source: YouTube.*Our story.*acme\.example/);
    expect(m.host.querySelector('iframe')).toBeNull(); expect(m.host.querySelector('.pk-embed-facade')).toBeNull();   // terminal: no retry button, no loop
    await m.unmount();
  });
  it('the provider script is blocked (network)', async () => {
    const m = await mount(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo={embedUrl} /></PageContext.Provider>);
    await press(m);
    const s = document.querySelector('script[data-vp-embed]'); expect(s.src).toBe('https://www.youtube.com/iframe_api');
    await act(async () => { s.dispatchEvent(new Event('error')); }); await wait(5);
    expect(m.host.querySelector('[data-embed-error]')).not.toBeNull();
    await m.unmount();
  });
  it('a player that never becomes ready fails after 8 seconds, once', async () => {
    vi.useFakeTimers();
    const onFail = vi.fn();
    window.YT = { Player: class { constructor(el) { el.replaceWith(document.createElement('iframe')); } destroy() {} } };
    const host = document.createElement('div'); document.body.appendChild(host); const root = createRoot(host);
    await act(async () => { root.render(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo={embedUrl} /></PageContext.Provider>); });
    await act(async () => { host.querySelector('.pk-embed-facade').click(); });
    await act(async () => { vi.advanceTimersByTime(7900); }); expect(host.querySelector('[data-embed-error]')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(300); }); expect(host.querySelector('[data-embed-error]')).not.toBeNull();
    await act(async () => { vi.advanceTimersByTime(30000); }); expect(host.querySelectorAll('[data-embed-error]')).toHaveLength(1); expect(onFail).not.toHaveBeenCalled();
    await act(async () => { root.unmount(); });
  });
});

describe('Vimeo and Wistia adapters', () => {
  it('Vimeo: speaks the postMessage protocol, only to and from player.vimeo.com and only this frame', async () => {
    const container = document.createElement('div'); document.body.appendChild(container);
    const events = { onReady: vi.fn(), onPlay: vi.fn(), onPause: vi.fn(), onEnded: vi.fn(), onTime: vi.fn(), onError: vi.fn() };
    const p = createEmbedPlayer({ embed: parseEmbed('https://vimeo.com/123456789/abcdef0123'), container, startAt: 0, title: 'T', events });
    const frame = container.querySelector('iframe');
    expect(frame.src).toBe('https://player.vimeo.com/video/123456789?h=abcdef0123&api=1&dnt=1&playsinline=1');
    const sent = []; Object.defineProperty(frame, 'contentWindow', { value: { postMessage: (m, o) => sent.push([JSON.parse(m), o]) } });
    const from = (origin, data, source = frame.contentWindow) => window.dispatchEvent(new window.MessageEvent('message', { origin, data, source }));
    from('https://evil.example', JSON.stringify({ event: 'ready' })); await wait();
    expect(events.onReady).not.toHaveBeenCalled();   // wrong origin
    from('https://player.vimeo.com', JSON.stringify({ event: 'ready' }), window); await wait();
    expect(events.onReady).not.toHaveBeenCalled();   // right origin, wrong frame
    from('https://player.vimeo.com', JSON.stringify({ event: 'ready' })); const h = await p;
    expect(events.onReady).toHaveBeenCalled(); expect(sent.filter(([m]) => m.method === 'addEventListener').map(([m]) => m.value)).toEqual(expect.arrayContaining(['play', 'pause', 'ended', 'timeupdate', 'error']));
    expect(sent.every(([, o]) => o === 'https://player.vimeo.com')).toBe(true);
    from('https://player.vimeo.com', JSON.stringify({ event: 'play' })); from('https://player.vimeo.com', JSON.stringify({ event: 'timeupdate', data: { seconds: 12.5, duration: 60 } }));
    from('https://player.vimeo.com', { event: 'pause' }); from('https://player.vimeo.com', JSON.stringify({ event: 'ended' })); from('https://player.vimeo.com', JSON.stringify({ event: 'finish' }));
    expect(events.onPlay).toHaveBeenCalledTimes(1); expect(events.onTime).toHaveBeenCalledWith(12.5, 60); expect(events.onPause).toHaveBeenCalledTimes(1); expect(events.onEnded).toHaveBeenCalledTimes(1);
    h.seek(33); h.play(); expect(sent.slice(-2).map(([m]) => m)).toEqual([{ method: 'setCurrentTime', value: 33 }, { method: 'play' }]);
    from('https://player.vimeo.com', JSON.stringify({ event: 'error', data: { name: 'PrivacyError' } })); expect(events.onError).toHaveBeenCalledWith('vimeo-PrivacyError');
    h.destroy(); expect(container.querySelector('iframe')).toBeNull();
  });
  it('Wistia: player and E-v1.js live in an isolated frame, and only events cross over', async () => {
    const container = document.createElement('div'); document.body.appendChild(container);
    const events = { onReady: vi.fn(), onPlay: vi.fn(), onPause: vi.fn(), onEnded: vi.fn(), onTime: vi.fn(), onError: vi.fn() };
    const p = createEmbedPlayer({ embed: parseEmbed('https://wi.st/medias/abc123xyz9'), container, events, title: '"><script>alert(1)</script>' });
    const frame = container.querySelector('iframe');
    expect(frame.getAttribute('sandbox')).toMatch(/allow-scripts/); expect(frame.getAttribute('sandbox')).not.toMatch(/same-origin/); // the owner's Wistia plugins would run as this site
    expect(document.querySelector('script[data-vp-embed]')).toBeNull(); expect(window._wq).toBeUndefined(); // nothing of Wistia in the page
    const inner = new DOMParser().parseFromString(frame.srcdoc, 'text/html');
    expect(inner.querySelector('iframe.wistia_embed').src).toMatch(/^https:\/\/fast\.wistia\.net\/embed\/iframe\/abc123xyz9\?/);
    expect([...inner.querySelectorAll('script[src]')].map((x) => x.src)).toEqual(['https://fast.wistia.net/assets/external/E-v1.js']); expect(inner.querySelectorAll('script')).toHaveLength(2);
    const sent = []; const player = { postMessage: (m) => sent.push(m) }; Object.defineProperty(frame, 'contentWindow', { value: player });
    const say = (data, source = player) => window.dispatchEvent(new MessageEvent('message', { data, source }));
    say({ svWistia: 'ready' }, window); say({ svWistia: 'play' }); expect(events.onReady).not.toHaveBeenCalled(); expect(events.onPlay).not.toHaveBeenCalled(); // another sender, or too early
    say({ svWistia: 'ready' }); const h = await p; expect(events.onReady).toHaveBeenCalledTimes(1);
    say({ svWistia: 'play' }); say({ svWistia: 'time', a: 7, b: 90 }); say({ svWistia: 'pause' }); say({ svWistia: 'end' }); say({ svWistia: 'time', a: 'x', b: {} }); say(null); say('play');
    expect(events.onPlay).toHaveBeenCalledTimes(1); expect(events.onTime.mock.calls).toEqual([[7, 90], [0, 0]]); expect(events.onPause).toHaveBeenCalledTimes(1); expect(events.onEnded).toHaveBeenCalledTimes(1);
    h.seek(15); h.play(); h.pause(); expect(sent).toEqual([{ svWistiaDo: 'seek', a: 15 }, { svWistiaDo: 'play', a: undefined }, { svWistiaDo: 'pause', a: undefined }]);
    h.destroy(); expect(container.querySelector('iframe')).toBeNull();
    const again = createEmbedPlayer({ embed: parseEmbed('https://wi.st/medias/abc123xyz9'), container });
    const f2 = container.querySelector('iframe'); const w2 = {}; Object.defineProperty(f2, 'contentWindow', { value: w2 }); say({ svWistia: 'blocked' }, w2);
    await expect(again).rejects.toThrow('script blocked'); expect(container.querySelector('iframe')).toBeNull();
  });
  it('only the two provider scripts can ever be requested, and an unknown provider is rejected', async () => {
    const container = document.createElement('div');
    await expect(createEmbedPlayer({ embed: { provider: 'evil', id: 'x' }, container })).rejects.toThrow();
    await expect(createEmbedPlayer({ embed: { provider: 'vimeo', id: '../x' }, container })).rejects.toThrow();
    expect(document.querySelector('script[data-vp-embed]')).toBeNull(); expect(container.querySelector('iframe')).toBeNull();
  });
});

describe('analytics: the same events as the native player, plus the provider', () => {
  // Stays skipped: needs the tracker, server/interactions, page CSP or the new-page chooser handoff, which are slice 3 / a later slice in remix.
  it.skip('the tracker turns embed watch / seek into watch / seek events with the provider and component id', () => {
    const sent = []; const doc = document; const win = window;
    const t = createTracker({ pageId: 'page1234', send: (b) => sent.push(...b.events), win, doc, setTimer: () => 0, clearTimer: () => {} });
    t.interaction('embed_watch', { from: 2, to: 14.26, provider: 'vimeo' }); t.interaction('embed_seek', { from: 14, to: 40, provider: 'vimeo' });
    t.interaction('embed_watch', { from: 5, to: 5, provider: 'vimeo' }); t.interaction('embed_watch', { from: 1, to: 9, provider: 'evil' });
    t.track('play', { componentId: 'embed-youtube', provider: 'youtube' });
    t.flush(); t.stop();
    expect(sent.filter((e) => e.kind === 'watch')).toEqual([expect.objectContaining({ from: 2, to: 14.3, provider: 'vimeo', componentId: 'embed-vimeo' })]);
    expect(sent.filter((e) => e.kind === 'seek')).toEqual([expect.objectContaining({ from: 14, to: 40, provider: 'vimeo' })]);
    expect(sent.find((e) => e.kind === 'play')).toMatchObject({ provider: 'youtube', componentId: 'embed-youtube' });
  });
  // Stays skipped: needs the tracker, server/interactions, page CSP or the new-page chooser handoff, which are slice 3 / a later slice in remix.
  it.skip('the server keeps only a known provider', () => {
    const base = { eventId: 'evt1abcdef', session: 'sess12345678' };
    expect(cleanBrowserEvent({ ...base, kind: 'watch', from: 1, to: 9, provider: 'wistia' })).toMatchObject({ provider: 'wistia', from: 1, to: 9 });
    expect(cleanBrowserEvent({ ...base, kind: 'play', provider: 'evil' }).provider).toBe('');
  });
});

describe('the editor: approved embeds are selectable, shown with their source, and can be removed', () => {
  const v = (extra) => ({ id: 'v1', url: `https://www.youtube.com/watch?v=${YT}`, title: 'Our story', thumbnail: 'https://cdn.example/t.jpg', sourcePage: 'https://acme.example/about', kind: 'embed', provider: 'youtube', playable: true, name: 'Our story', ...extra });
  it('approvedProfileVideos marks embeds playable and carries the value to save', () => {
    const profile = { videos: [{ id: 'v1', url: `https://youtu.be/${YT}`, kind: 'embed', provider: 'youtube', title: 'Our story', sourcePage: 'https://acme.example/about', thumbnail: 'https://cdn.example/t.jpg', approved: true, rights: 'owned' }, { id: 'v2', url: 'https://youtu.be/' + YT, kind: 'embed', provider: 'youtube', approved: true, rights: 'unreviewed' }] };
    const list = approvedProfileVideos(profile);
    expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ playable: true, provider: 'youtube' });
    expect(readEmbedMeta(list[0].useUrl)).toMatchObject({ title: 'Our story', sourcePage: 'https://acme.example/about', thumbnail: 'https://cdn.example/t.jpg' });
  });
  it('the video field lists the embed with "Use"; choosing it saves the canonical address and the field shows source + Remove', async () => {
    vi.stubGlobal('fetch', undefined);
    const field = imageField('Video in the video slot', 'video');
    let value = ''; const onChange = vi.fn((x) => { value = x; });
    const profileVideos = [{ ...v(), useUrl: withEmbedMeta(v().url, { title: 'Our story', sourcePage: 'https://acme.example/about', thumbnail: 'https://cdn.example/t.jpg' }) }];
    const Field = field.render;
    const m = await mount(<ProfileVideosContext.Provider value={profileVideos}><Field value="" onChange={onChange} name="slotVideo" /></ProfileVideosContext.Provider>);
    await act(async () => { [...m.host.querySelectorAll('button')].find((b) => /Choose a video/.test(b.textContent)).click(); });
    const item = m.host.querySelector('[data-profile-video="v1"]');
    expect(item.getAttribute('data-playable')).toBe('true'); expect(item.textContent).toMatch(/YouTube video/); expect(item.querySelector('a[href="https://acme.example/about"]')).not.toBeNull(); expect(item.textContent).not.toMatch(/link only/);
    await act(async () => { item.querySelector('[data-use-profile-video]').click(); });
    expect(onChange).toHaveBeenCalledTimes(1); expect(onChange.mock.calls[0][0]).toMatch(new RegExp(`^https://www\\.youtube\\.com/watch\\?v=${YT}#vp=`));
    await m.unmount();
    const m2 = await mount(<Field value={value} onChange={onChange} name="slotVideo" />);
    const sum = m2.host.querySelector('[data-embed-summary]'); expect(sum.textContent).toMatch(/YouTube video: Our story/); expect(sum.querySelector('a').getAttribute('href')).toBe('https://acme.example/about');
    await act(async () => { m2.host.querySelector('[data-remove-embed]').click(); });
    expect(onChange).toHaveBeenLastCalledWith(''); await m2.unmount(); vi.unstubAllGlobals();
  });
  it('an unplayable or http address is still just an "Open link"', async () => {
    vi.stubGlobal('fetch', undefined);
    const Field = imageField('Video you made', 'video').render;
    const m = await mount(<ProfileVideosContext.Provider value={[{ ...v({ id: 'v9', playable: false }) }]}><Field value="" onChange={() => {}} name="x" /></ProfileVideosContext.Provider>);
    await act(async () => { [...m.host.querySelectorAll('button')].find((b) => /Choose a video/.test(b.textContent)).click(); });
    const item = m.host.querySelector('[data-profile-video="v9"]'); expect(item.querySelector('[data-use-profile-video]')).toBeNull(); expect(item.textContent).toMatch(/Open link/);
    await m.unmount(); vi.unstubAllGlobals();
  });
  // Stays skipped: needs the tracker, server/interactions, page CSP or the new-page chooser handoff, which are slice 3 / a later slice in remix.
  it.skip('the new-page chooser hands over an embed with its picture and source (normalizeVideo)', () => {
    const n = normalizeVideo({ url: `https://youtu.be/${YT}`, kind: 'video', name: 'Our story', thumbnail_url: 'https://cdn.example/t.jpg', sourcePage: 'https://acme.example/about' }, { allowImage: true });
    expect(n).toMatchObject({ posterUrl: 'https://cdn.example/t.jpg', title: 'Our story', source: { kind: 'video', provider: 'youtube', sourcePage: 'https://acme.example/about' } });
    expect(n.url).toMatch(new RegExp(`^https://www\\.youtube\\.com/watch\\?v=${YT}#vp=`));
    expect(normalizeVideo({ url: 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv', kind: 'video' })).toBeNull();
    expect(normalizeVideo({ url: 'http://youtu.be/' + YT, kind: 'video' })).toBeNull();
    expect(normalizeVideo({ url: 'https://cdn.test/a.mp4', kind: 'video' })).toMatchObject({ url: 'https://cdn.test/a.mp4', posterUrl: null });
  });
});

describe('content-security policy', () => {
  const csp = "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; connect-src 'self'; frame-src 'self' https://clerk.go.smartvid.app; img-src 'self' https:";
  // Stays skipped: needs the tracker, server/interactions, page CSP or the new-page chooser handoff, which are slice 3 / a later slice in remix.
  it.skip('the three providers are allowed on published pages and the Video Pages studio only, and only as frames, two scripts and Wistia data', () => {
    const page = withEmbedProviders(csp, '/p/my-page'); const get = (d, name) => d.split('; ').find((x) => x.startsWith(`${name} `));
    expect(get(page, 'frame-src')).toContain('https://www.youtube-nocookie.com'); expect(get(page, 'frame-src')).toContain('https://player.vimeo.com'); expect(get(page, 'frame-src')).toContain('https://fast.wistia.net');
    expect(get(page, 'script-src')).toContain('https://www.youtube.com'); expect(get(page, 'script-src')).toContain('https://fast.wistia.net'); expect(get(page, 'script-src')).not.toContain('vimeo');
    expect(get(page, 'img-src')).toBe("img-src 'self' https:"); expect(page).not.toMatch(/\*/);
    expect(withEmbedProviders(csp, '/studio/video-pages')).not.toBe(csp);
    for (const p of ['/', '/studio', '/studio/other', '/api/landing-pages', '/pricing', '']) expect(withEmbedProviders(csp, p)).toBe(csp);
    expect(withEmbedProviders(withPageTracking(csp, '/p/x'), '/p/x')).toContain('googletagmanager');
  });
});
