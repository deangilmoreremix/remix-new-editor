import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import GUIDE_VIDEOS from '../data/guideVideos.json';
import { GUIDES } from '../data/studioGuides.js';
import { renderGuideHtml } from '../components/guides/renderGuide.js';

const withReel = Object.entries(GUIDE_VIDEOS.studios).filter(([, v]) => v.reel);

describe('step-by-step reels on guide pages', () => {
  it('every reel has its video and poster file in public/guide-reels', () => {
    expect(withReel.length).toBeGreaterThan(0);
    for (const [slug, v] of withReel) {
      for (const f of [v.reel.src, v.reel.poster]) expect(fs.existsSync(path.join('public', f)), `${slug}: ${f}`).toBe(true);
      expect(v.reel.seconds, slug).toBeGreaterThan(30);
    }
  });

  it('a guide with a reel renders a player above the tour; a guide without one renders none', () => {
    for (const g of GUIDES) {
      const html = renderGuideHtml(g, GUIDES.length);
      const entry = GUIDE_VIDEOS.studios[g.slug]?.reel;
      if (entry) {
        expect(html, g.slug).toContain('id="reel"');
        expect(html, g.slug).toContain(`src="${entry.src}"`);
        if (g.tour) expect(html.indexOf('id="reel"'), g.slug).toBeLessThan(html.indexOf('id="tour"'));
      } else {
        expect(html, g.slug).not.toContain('id="reel"');
      }
    }
  });
});
