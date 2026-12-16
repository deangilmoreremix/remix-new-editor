import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { computeContentBox, createOverlayManager } from '../personalizeOverlayManager.js';
import { SAMPLE_INPUTS } from '../personalizeLiveRecipes.js';

describe('computeContentBox', () => {
  it('letterboxes a 16:9 picture inside a taller frame', () => {
    expect(computeContentBox(800, 800, 1920, 1080)).toEqual({ left: 0, top: 800 / 2 - 450 / 2, width: 800, height: 450 });
  });
  it('pillarboxes a vertical picture inside a wide frame', () => {
    const box = computeContentBox(1600, 900, 1080, 1920);
    expect(box.height).toBe(900);
    expect(box.width).toBeCloseTo(506.25);
    expect(box.left).toBeCloseTo((1600 - 506.25) / 2);
    expect(box.top).toBe(0);
  });
  it('uses the whole frame for cover or unknown video size', () => {
    const whole = { left: 0, top: 0, width: 400, height: 300 };
    expect(computeContentBox(400, 300, 1920, 1080, 'cover')).toEqual(whole);
    expect(computeContentBox(400, 300, 0, 0)).toEqual(whole);
  });
});

describe('createOverlayManager', () => {
  let manager;
  let frame;

  beforeEach(() => {
    document.body.className = 'landing-page';
    vi.useFakeTimers();
    // jsdom has no IntersectionObserver: treat every observed element as visible.
    globalThis.IntersectionObserver = class {
      constructor(cb) { this.cb = cb; }
      observe(el) { this.cb([{ target: el, isIntersecting: true }]); }
      unobserve() {}
      disconnect() {}
    };
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    document.body.innerHTML = '<article class="mmx-card"><div class="mmx-frame" data-mmx-slug="x"><video></video></div></article>';
    frame = document.querySelector('.mmx-frame');
    manager = createOverlayManager();
  });

  afterEach(() => {
    manager.stop();
    vi.useRealTimers();
  });

  const state = (over = {}) => ({ inputs: { ...SAMPLE_INPUTS, ...over }, brand: { logo: '', accent: '' } });

  it('attaches one decorative layer with the personalized text', () => {
    manager.start(state());
    const layers = frame.querySelectorAll('[data-pz-overlay]');
    expect(layers).toHaveLength(1);
    expect(layers[0].getAttribute('aria-hidden')).toBe('true');
    expect(layers[0].textContent).toContain('Hi Alex');
    expect(layers[0].textContent).toContain('ACME CO');
  });

  it('is idempotent and updates in place (debounced)', () => {
    manager.start(state());
    manager.start(state());
    expect(frame.querySelectorAll('[data-pz-overlay]')).toHaveLength(1);
    manager.update(state({ firstName: 'Jordan' }));
    expect(frame.textContent).toContain('Alex'); // not yet
    vi.advanceTimersByTime(150);
    expect(frame.textContent).toContain('Hi Jordan');
    expect(frame.querySelectorAll('[data-pz-overlay]')).toHaveLength(1);
  });

  it('renders visitor text as text, never as markup', () => {
    manager.start(state({ firstName: '<img src=x onerror=alert(1)>' }));
    expect(frame.querySelector('[data-pz-overlay] img')).toBeNull();
  });

  it('picks up frames that mount later', async () => {
    manager.start(state());
    const card = document.createElement('article');
    card.className = 'mmx-card';
    card.innerHTML = '<div class="mmx-frame"></div>';
    document.body.appendChild(card);
    await vi.advanceTimersByTimeAsync(200);
    expect(card.querySelector('[data-pz-overlay]')).not.toBeNull();
  });

  it('skips opted-out (before/after, decorative) frames and non-demo videos', async () => {
    document.body.insertAdjacentHTML('beforeend', `
      <article class="mmx-card" data-no-personalize><div class="mmx-frame" id="a"></div></article>
      <article class="mmx-card"><div class="mmx-frame" data-no-personalize id="b"></div></article>
      <div class="mmx-frame" data-no-personalize id="hero"></div>
      <div class="landing-video" id="c"></div><div class="demo-player" id="d"></div>`);
    manager.start(state());
    await vi.advanceTimersByTimeAsync(200);
    for (const id of ['a', 'b', 'hero', 'c', 'd']) {
      expect(document.getElementById(id).querySelector('[data-pz-overlay]')).toBeNull();
    }
  });

  it('stop removes every layer', () => {
    manager.start(state());
    manager.stop();
    expect(document.querySelector('[data-pz-overlay]')).toBeNull();
    expect(manager.isActive()).toBe(false);
  });
});
