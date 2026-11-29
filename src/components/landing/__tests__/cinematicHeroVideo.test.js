// @vitest-environment jsdom
// The first screen shows a framed product video on the right of the copy; six engine cards use the promo clips.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const setReducedMotion = (on) => {
  window.matchMedia = vi.fn().mockImplementation((q) => ({ matches: on && q.includes('prefers-reduced-motion'), media: q, addEventListener() {}, removeEventListener() {} }));
};
beforeEach(() => {
  setReducedMotion(false);
  global.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
  HTMLMediaElement.prototype.load = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { document.body.innerHTML = ''; vi.resetModules(); });

describe('first-screen product video', () => {
  test('is a muted looping inline video with a poster, eager, in the right-hand frame, copy untouched', async () => {
    const { CinematicVideoHero } = await import('../sections/CinematicVideoHero.jsx');
    const hero = CinematicVideoHero();
    const panel = hero.querySelector('[data-testid="hero-product-video"]');
    expect(panel).not.toBeNull();
    const v = panel.querySelector('video');
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.playsInline).toBe(true);
    expect(v.getAttribute('poster')).toBe('/landing-videos/p-hero-v1.poster.webp');
    expect(v.querySelectorAll('source')).toHaveLength(1); // eager: attached at once
    expect(hero.querySelector('#mmx-hero-headline').textContent).toContain('Create Anything.');
  });

  test('prefers-reduced-motion: poster image only', async () => {
    setReducedMotion(true);
    const { CinematicVideoHero } = await import('../sections/CinematicVideoHero.jsx');
    const panel = CinematicVideoHero().querySelector('[data-testid="hero-product-video"]');
    expect(panel.querySelector('video')).toBeNull();
    expect(panel.querySelector('img').getAttribute('src')).toBe('/landing-videos/p-hero-v1.poster.webp');
  });
});

describe('six engine cards', () => {
  test('each card gets its own clip slot and no card text changed', async () => {
    const { SixEnginesSection } = await import('../sections/SixEnginesSection.jsx');
    const section = SixEnginesSection();
    const names = [...section.querySelectorAll('[data-landing-video]')].map((e) => e.getAttribute('data-landing-video'));
    expect(names.sort()).toEqual(['p-engine-automate', 'p-engine-create', 'p-engine-enhance', 'p-engine-localize', 'p-engine-produce', 'p-engine-scale']);
    expect(section.textContent).toContain('Adapt content for global audiences');
  });
});
