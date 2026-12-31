// @vitest-environment jsdom
// #511 re-landed the promo clips for the landing page (a hero product video and one clip per engine card) without the
// landing component edits that would show them. These tests check the clips are in place, ready to use, and that the
// first screen and the engine cards still render their copy. Wiring the clips into the page is a separate change.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const CLIPS = ['p-hero-v1', 'p-engine-automate', 'p-engine-create', 'p-engine-enhance', 'p-engine-localize', 'p-engine-produce', 'p-engine-scale'];

// viewport width as the tests see it: the hero video frame is for md (768px) and up
let viewportWide = true;
const listeners = new Set();
beforeEach(() => {
  viewportWide = true;
  listeners.clear();
  window.matchMedia = vi.fn().mockImplementation((q) => ({
    matches: q.includes('min-width: 768px') ? viewportWide : false,
    media: q,
    addEventListener: (_t, fn) => { if (q.includes('min-width: 768px')) listeners.add(fn); },
    removeEventListener: (_t, fn) => { listeners.delete(fn); },
  }));
  global.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
  HTMLMediaElement.prototype.load = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { document.body.innerHTML = ''; vi.resetModules(); });

describe('promo clips from #511', () => {
  test('each clip has a non-empty video and poster in public/landing-videos', () => {
    for (const name of CLIPS) {
      for (const file of [`${name}.mp4`, `${name}.poster.webp`]) {
        const p = path.join('public', 'landing-videos', file);
        expect(fs.existsSync(p), file).toBe(true);
        expect(fs.statSync(p).size, file).toBeGreaterThan(1000);
      }
    }
  });
});

describe('landing copy is unchanged', () => {
  test('the first screen still shows its headline', async () => {
    const { CinematicVideoHero } = await import('../sections/CinematicVideoHero.jsx');
    expect(CinematicVideoHero().querySelector('#mmx-hero-headline').textContent).toContain('Create Anything.');
  });

  test('the engine cards still show their copy', async () => {
    const { SixEnginesSection } = await import('../sections/SixEnginesSection.jsx');
    expect(SixEnginesSection().textContent).toContain('Adapt content for global audiences');
  });
});

describe('first-screen product video is only created where it is shown', () => {
  test('desktop width: a muted looping video in the right-hand frame', async () => {
    const { CinematicVideoHero } = await import('../sections/CinematicVideoHero.jsx');
    const v = CinematicVideoHero().querySelector('[data-testid="hero-product-video"] video');
    expect(v).not.toBeNull();
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.playsInline).toBe(true);
    expect(v.getAttribute('poster')).toBe('/landing-videos/p-hero-v1.poster.webp');
  });

  test('phone width: nothing is created, so nothing is downloaded behind the hidden frame', async () => {
    viewportWide = false;
    const { CinematicVideoHero } = await import('../sections/CinematicVideoHero.jsx');
    const panel = CinematicVideoHero().querySelector('[data-testid="hero-product-video"]');
    expect(panel.querySelector('video')).toBeNull();
    expect(panel.querySelector('img')).toBeNull();
    expect(panel.childElementCount).toBe(0);
  });

  test('the video appears when the viewport grows to desktop width, and the listener is removed on cleanup', async () => {
    viewportWide = false;
    const { CinematicVideoHero } = await import('../sections/CinematicVideoHero.jsx');
    const hero = CinematicVideoHero();
    const panel = hero.querySelector('[data-testid="hero-product-video"]');
    expect(panel.querySelector('video')).toBeNull();
    expect(listeners.size).toBe(1);
    viewportWide = true;
    listeners.forEach((fn) => fn({ matches: true }));
    expect(panel.querySelector('video')).not.toBeNull();
    hero.cleanup();
    expect(listeners.size).toBe(0);
  });

  test('prefers-reduced-motion at desktop width: poster image only', async () => {
    window.matchMedia = vi.fn().mockImplementation((q) => ({ matches: q.includes('min-width: 768px') || q.includes('prefers-reduced-motion'), media: q, addEventListener() {}, removeEventListener() {} }));
    const { CinematicVideoHero } = await import('../sections/CinematicVideoHero.jsx');
    const panel = CinematicVideoHero().querySelector('[data-testid="hero-product-video"]');
    expect(panel.querySelector('video')).toBeNull();
    expect(panel.querySelector('img').getAttribute('src')).toBe('/landing-videos/p-hero-v1.poster.webp');
  });
});
