import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PersonalizedReelsSection } from '../sections/PersonalizedReelsSection.jsx';
import REELS from '../../../data/personalizedReels.json';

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

  it('has the voiceover copy and a speaker button on every card', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(s.textContent).toMatch(/follow a voiceover over a music bed/);
    expect(s.textContent).toMatch(/tap the speaker for sound/);
    const cards = s.querySelectorAll('article[data-reel]');
    expect(s.querySelectorAll('article[data-reel] [data-sound-toggle]')).toHaveLength(cards.length);
    expect(s.querySelector('[data-sound-toggle]').getAttribute('aria-pressed')).toBe('false');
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

  it('cleanup() runs without error', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(() => s.cleanup()).not.toThrow();
  });
});
