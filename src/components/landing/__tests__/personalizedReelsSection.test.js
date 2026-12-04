import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PersonalizedReelsSection } from '../sections/PersonalizedReelsSection.jsx';
import REELS from '../../../data/personalizedReels.json';

afterEach(() => { document.body.innerHTML = ''; });

const BUSINESSES = REELS.filter((r) => !r.niche);
const INDUSTRY = REELS.filter((r) => r.niche);
const exists = (p) => fs.existsSync(path.join(process.cwd(), 'public', p));

describe('Personalized reels landing section', () => {
  it('has 32 sample businesses and some industry reels, and every video and poster file exists in public/', () => {
    expect(BUSINESSES).toHaveLength(32);
    expect(INDUSTRY.length).toBeGreaterThan(0);
    for (const r of REELS) {
      expect(exists(r.video), r.video).toBe(true);
      expect(exists(r.poster), r.poster).toBe(true);
      for (const shape of (r.shapes || []).filter((s) => s !== '16x9')) {
        for (const ext of ['mp4', 'jpg']) {
          const p = `/landing/personalized/${shape}/${r.id}.${ext}`;
          expect(exists(p), p).toBe(true);
        }
      }
    }
  });

  it('shows 9 cards first and all 32 sample businesses after "Show all"', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(s.id).toBe('personalized-for-every-business');
    expect(s.querySelector('h2').textContent).toMatch(/Every business made the star/);
    expect(s.textContent).toMatch(/tap the\s+speaker for sound/);
    expect(s.querySelectorAll('article[data-reel]')).toHaveLength(9);
    const btn = s.querySelector('[data-reels-more] button');
    expect(btn.textContent).toMatch(/Show all 32/);
    btn.click();
    expect(s.querySelectorAll('article[data-reel]')).toHaveLength(32);
    expect(s.querySelector('[data-reels-more] button')).toBeNull();
  });

  it('switches between sample businesses and industries, and between the four video shapes', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    const groups = [...s.querySelectorAll('[data-reels-groups] button')];
    expect(groups.map((b) => b.textContent)).toEqual(['Sample businesses', 'By industry']);
    const shapes = [...s.querySelectorAll('[data-reels-shapes] button')];
    expect(shapes.map((b) => b.textContent)).toEqual([
      '16:9 · YouTube',
      '9:16 · Reels & TikTok',
      '1:1 · Feed post',
      '4:5 · Feed portrait',
    ]);

    shapes[1].click();
    const frame = s.querySelector('article[data-reel] .mmx-frame');
    expect(frame.querySelector('img').getAttribute('src')).toMatch(/^\/landing\/personalized\/9x16\//);
    expect(s.querySelector('[data-reels-shapes] button[aria-pressed="true"]').textContent).toBe('9:16 · Reels & TikTok');

    s.querySelector('[data-reels-groups] button:nth-child(2)').click();
    const cards = s.querySelectorAll('article[data-reel]');
    expect(cards.length).toBe(Math.min(9, INDUSTRY.length));
    expect(cards[0].getAttribute('data-reel')).toBe(INDUSTRY[0].id);
  });

  it('cleanup() runs without error', () => {
    const s = PersonalizedReelsSection();
    document.body.appendChild(s);
    expect(() => s.cleanup()).not.toThrow();
  });
});
