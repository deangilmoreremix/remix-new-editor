import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PersonalizedReelsSection } from '../sections/PersonalizedReelsSection.jsx';
import REELS from '../../../data/personalizedReels.json';
import { untrackedPublicFiles } from './landingAssetsTracked.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('Personalized reels landing section', () => {
  it('has 32 sample-business reels plus the industry reels, and every video and poster file exists in public/', () => {
    expect(REELS.filter((r) => !r.niche)).toHaveLength(32);
    expect(REELS.filter((r) => r.niche).length).toBeGreaterThan(0);
    for (const r of REELS) {
      expect(fs.existsSync(path.join(process.cwd(), 'public', r.video)), r.video).toBe(true);
      expect(fs.existsSync(path.join(process.cwd(), 'public', r.poster)), r.poster).toBe(true);
    }
  });

  it('every reel clip and poster, in every shape, exists and is tracked by git', () => {
    const urls = [];
    for (const r of REELS) {
      for (const sh of r.shapes || ['16x9']) {
        urls.push(sh === '16x9' ? r.video : `/landing/personalized/${sh}/${r.id}.mp4`);
        urls.push(sh === '16x9' ? r.poster : `/landing/personalized/${sh}/${r.id}.jpg`);
      }
    }
    for (const u of urls) expect(fs.existsSync(path.join(process.cwd(), 'public', u)), u).toBe(true);
    const missing = untrackedPublicFiles(urls);
    if (missing) expect(missing).toEqual([]);
  });

  it('offers all four video shapes for the sample businesses and switches the cards to the tall files', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    const shapes = [...s.querySelectorAll('[data-reel-shape]')].map((b) => b.getAttribute('data-reel-shape'));
    expect(shapes).toEqual(['16x9', '9x16', '1x1', '4x5']);
    s.querySelector('[data-reel-shape="9x16"]').click();
    expect(s.querySelector('[data-reels-grid]').getAttribute('data-shape')).toBe('9x16');
    expect(s.querySelectorAll('article[data-reel]')).toHaveLength(9);
    expect(s.querySelector('article[data-reel] img').getAttribute('src')).toMatch(/\/landing\/personalized\/9x16\/[a-z0-9-]+\.jpg$/);
    expect(s.querySelector('[data-reel-shape="9x16"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('industry reels are 16:9 only, so the shape buttons hide for them and come back for the businesses', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    s.querySelector('[data-reel-shape="1x1"]').click();
    s.querySelector('[data-reel-group="industry"]').click();
    expect(s.querySelector('[data-reels-shapes]').hidden).toBe(true);
    expect(s.querySelector('[data-reels-grid]').getAttribute('data-shape')).toBe('16x9');
    s.querySelector('[data-reel-group="business"]').click();
    expect(s.querySelector('[data-reels-shapes]').hidden).toBe(false);
    expect(s.querySelector('[data-reels-grid]').getAttribute('data-shape')).toBe('1x1');
  });

  it('has the voiceover copy and a speaker button on every card', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(s.textContent).toMatch(/follow a voiceover over a music bed/);
    expect(s.textContent).toMatch(/tap the speaker for sound/);
    const cards = s.querySelectorAll('article[data-reel]');
    expect(s.querySelectorAll('article[data-reel] [data-sound-toggle]')).toHaveLength(cards.length);
    expect(s.querySelector('[data-sound-toggle]').getAttribute('aria-pressed')).toBe('false');
  });

  it('the speaker works before the clip has loaded: it makes the video and plays it with sound', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    const card = s.querySelector('article[data-reel]');
    const button = card.querySelector('[data-sound-toggle]');
    expect(card.querySelector('video')).toBeNull();
    button.click();
    const video = card.querySelector('video');
    expect(video).not.toBeNull();
    expect(video.muted).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    button.click();
    expect(video.muted).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('only one card plays with sound: turning it on in a second card mutes the first', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    const [first, second] = [...s.querySelectorAll('article[data-reel]')];
    const [firstButton, secondButton] = [first, second].map((c) => c.querySelector('[data-sound-toggle]'));
    firstButton.click();
    secondButton.click();
    expect(first.querySelector('video').muted).toBe(true);
    expect(firstButton.getAttribute('aria-pressed')).toBe('false');
    expect(second.querySelector('video').muted).toBe(false);
    expect(secondButton.getAttribute('aria-pressed')).toBe('true');
  });

  it('the speaker goes back to off when the browser refuses to start the clip', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('blocked'));
    try {
      const s = PersonalizedReelsSection();
      document.body.appendChild(s);
      const card = s.querySelector('article[data-reel]');
      const button = card.querySelector('[data-sound-toggle]');
      button.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(card.querySelector('video').muted).toBe(true);
      expect(button.getAttribute('aria-pressed')).toBe('false');
      // The refused card no longer holds the sound, so the next card can take it.
      const next = s.querySelectorAll('article[data-reel]')[1];
      play.mockRestore();
      next.querySelector('[data-sound-toggle]').click();
      expect(next.querySelector('video').muted).toBe(false);
    } finally {
      play.mockRestore();
    }
  });

  it('the speaker goes back to off when the clip fails to load', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    const card = s.querySelector('article[data-reel]');
    const button = card.querySelector('[data-sound-toggle]');
    button.click();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    card.querySelector('video').dispatchEvent(new Event('error'));
    expect(card.querySelector('video')).toBeNull();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    // A card whose clip failed has nothing to play, so the speaker stays off.
    button.click();
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('puts the feature chips in a closed dropdown on every card', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    const cards = [...s.querySelectorAll('article[data-reel]')];
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      const reel = REELS.find((r) => r.id === card.getAttribute('data-reel'));
      const details = card.querySelector('details[data-reel-features]');
      expect(details).toBeTruthy();
      expect(details.open).toBe(false);
      expect(details.querySelectorAll('ul li')).toHaveLength(reel.features.length);
      expect(details.querySelector('summary').textContent).toContain(`${reel.features.length} features`);
    }
  });

  it('switches to the industry reels and back', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    s.querySelector('[data-reel-group="industry"]').click();
    const industry = REELS.filter((r) => r.niche);
    expect(s.querySelectorAll('article[data-reel]')).toHaveLength(Math.min(9, industry.length));
    s.querySelector('[data-reel-group="business"]').click();
    expect(s.querySelector('[data-reels-more] button').textContent).toMatch(/Show all 32/);
  });

  it('shows 9 cards first and all 32 after "Show all"', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(s.id).toBe('personalized-for-every-business');
    expect(s.querySelector('h2').textContent).toMatch(/Every business made the star/);
    expect(s.querySelectorAll('article[data-reel]')).toHaveLength(9);
    const btn = s.querySelector('[data-reels-more] button');
    expect(btn.textContent).toMatch(/Show all 32/);
    btn.click();
    expect(s.querySelectorAll('article[data-reel]')).toHaveLength(32);
    expect(s.querySelector('[data-reels-more] button')).toBeNull();
  });

  it('reveals its heading block (it starts hidden), not only the cards', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(s.querySelector(':scope > .container > .mmx-reveal').classList.contains('mmx-revealed')).toBe(true);
  });

  it('cleanup() runs without error', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(() => s.cleanup()).not.toThrow();
  });
});
