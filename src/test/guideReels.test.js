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

  it('a guide with a reel renders a player below the tour hero; a guide without one renders none', () => {
    for (const g of GUIDES) {
      const html = renderGuideHtml(g, GUIDES.length);
      const entry = GUIDE_VIDEOS.studios[g.slug]?.reel;
      if (entry) {
        expect(html, g.slug).toContain('id="reel"');
        expect(html, g.slug).toContain(`src="${entry.src}"`);
        // Since #486 the tour video is the page's hero, so it opens the page and the reel follows it.
        if (g.tour) expect(html.indexOf('id="tour"'), g.slug).toBeLessThan(html.indexOf('id="reel"'));
      } else {
        expect(html, g.slug).not.toContain('id="reel"');
      }
    }
  });
});

describe('studios hub overview video', () => {
  it('the hub page has the overview player and its files exist', async () => {
    const { renderHubHtml, HUB_OVERVIEW } = await import('../components/guides/renderGuide.js');
    const html = renderHubHtml([], GUIDES.length);
    expect(html).toContain('id="overview"');
    expect(html).toContain(`src="${HUB_OVERVIEW.src}"`);
    expect(html).toContain('preload="none"');
    for (const f of [HUB_OVERVIEW.src, HUB_OVERVIEW.poster]) expect(fs.existsSync(path.join('public', f)), f).toBe(true);
  });
});
