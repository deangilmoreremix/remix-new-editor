// @vitest-environment jsdom
// #511 re-landed the promo clips for the landing page (a hero product video and one clip per engine card) without the
// landing component edits that would show them. These tests check the clips are in place, ready to use, and that the
// first screen and the engine cards still render their copy. Wiring the clips into the page is a separate change.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const CLIPS = ['p-hero-v1', 'p-engine-automate', 'p-engine-create', 'p-engine-enhance', 'p-engine-localize', 'p-engine-produce', 'p-engine-scale'];

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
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
