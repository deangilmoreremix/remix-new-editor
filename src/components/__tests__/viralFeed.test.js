// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/studioChrome.js', () => ({ mountStudioChrome: () => {} }));

const record = (i, type = 'image') => ({ imglumeId: i, title: `Item ${i}`, prompt: `prompt ${i}`, mediaType: type, language: 'en',
  media: [{ type, role: 'result', previewUrl: `https://cdn.example.test/${i}`, sourceUrl: `https://cdn.example.test/${i}` }] });

let observers;
beforeEach(() => {
  observers = [];
  vi.stubGlobal('IntersectionObserver', class { constructor(cb) { this.cb = cb; this.els = new Set(); observers.push(this); } observe(e) { this.els.add(e); } unobserve(e) { this.els.delete(e); } disconnect() {} });
  vi.stubGlobal('requestAnimationFrame', (fn) => { fn(); return 1; });
  vi.stubGlobal('fetch', vi.fn(async (u) => ({ ok: true, json: async () => ({ items: String(u).includes('seedance') ? [] : Array.from({ length: 40 }, (_, i) => record(i + 1, i === 0 ? 'video' : 'image')) }) })));
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  HTMLMediaElement.prototype.pause = () => {};
  HTMLMediaElement.prototype.load = () => {};
  Element.prototype.scrollIntoView = () => {};
});
afterEach(async () => {
  const { MediaDetailView } = await import('../MediaDetailView.js');
  MediaDetailView.closeActive();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount() {
  const { SmartVideoViral } = await import('../SmartVideoViral.js');
  const page = SmartVideoViral();
  document.body.appendChild(page);
  await vi.waitFor(() => expect(page.querySelectorAll('.smart-card').length).toBeGreaterThan(0));
  return page;
}
const loadMore = () => observers.find((o) => [...o.els].some((e) => e.id === 'viral-sentinel')).cb([{ isIntersecting: true }]);
const card = (page, i) => page.querySelector(`.smart-card[data-imglume-id="${i}"]`);

describe('Viral feed', () => {
  it('copies a prompt once after more cards have loaded', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const page = await mount();
    loadMore();
    card(page, 2).querySelector('.copy-prompt-btn').click();
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  it('closes the video popup on Create This Style', async () => {
    const page = await mount();
    card(page, 1).querySelector('.smart-card-media').click();
    const overlay = document.querySelector('.mdv-overlay');
    const create = [...overlay.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Create This Style');
    create.click();
    await vi.waitFor(() => expect(document.querySelector('.mdv-overlay:not(.mdv-exit)')).toBeNull());
  });
  it('does not act on shortcuts while a popup is open or after leaving the page', async () => {
    const page = await mount();
    card(page, 2).querySelector('.smart-card-media').click();
    const before = fetch.mock.calls.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
    expect(fetch.mock.calls.length).toBe(before);
    const { MediaDetailView } = await import('../MediaDetailView.js');
    MediaDetailView.closeActive();
    page.remove();
    await new Promise((r) => setTimeout(r, 0));
    const slash = new KeyboardEvent('keydown', { key: '/', cancelable: true });
    window.dispatchEvent(slash);
    expect(slash.defaultPrevented).toBe(false);
  });
  it('keeps your place: no auto refresh once you have loaded further down', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const page = await mount();
    loadMore();
    const before = fetch.mock.calls.length;
    vi.advanceTimersByTime(5 * 60 * 1000);
    expect(fetch.mock.calls.length).toBe(before);
  });
  it('shows the video on a card the feed labels as a picture', async () => {
    const page = await mount();
    const img = card(page, 2).querySelector('img.smart-card-preview');
    img.dispatchEvent(new Event('error'));
    img.dispatchEvent(new Event('error'));
    expect(card(page, 2).querySelector('video').getAttribute('src')).toBe('https://cdn.example.test/2#t=0.1');
  });
});
