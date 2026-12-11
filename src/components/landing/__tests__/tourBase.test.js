import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import GUIDE_VIDEOS from '../../../data/guideVideos.json';
import { tourFor } from '../common/demoPlayer.js';
import { tourVideoFor } from '../../../features/ask-smartvideo/askGuides.js';

// A studio can host its own tour via a per-studio `base` (smartagentsdr: /guides).
// The guide pages, the landing demos and the AI assistant must all resolve it the same way.
const withBase = Object.entries(GUIDE_VIDEOS.studios).filter(([, v]) => v.base);

describe('tour video base', () => {
  it('a studio with its own base resolves to it in the landing demos and the assistant', async () => {
    expect(withBase.length).toBeGreaterThan(0);
    for (const [slug, v] of withBase) {
      const demo = tourFor(slug);
      expect(demo.mp4).toBe(`${v.base}/${slug}/tour.mp4`);
      expect(demo.poster).toBe(`${v.base}/${slug}/poster.webp`);
      const ask = await tourVideoFor(slug);
      expect(ask.video).toBe(demo.mp4);
      expect(ask.poster).toBe(demo.poster);
      expect(ask.captions).toBe(demo.captions);
    }
  });

  it('every self-hosted tour has its video, poster and captions in public/', () => {
    for (const [slug, v] of withBase) {
      for (const f of ['tour.mp4', 'poster.webp', 'captions.vtt']) {
        expect(existsSync(resolve(process.cwd(), 'public', v.base.replace(/^\//, ''), slug, f)), `${slug}/${f}`).toBe(true);
      }
    }
  });

  it('a normal studio still uses the shared Supabase base', async () => {
    const slug = Object.keys(GUIDE_VIDEOS.studios).find((k) => !GUIDE_VIDEOS.studios[k].base);
    expect(tourFor(slug).mp4).toBe(`${GUIDE_VIDEOS.base}/${slug}/tour.mp4`);
    expect((await tourVideoFor(slug)).video).toBe(`${GUIDE_VIDEOS.base}/${slug}/tour.mp4`);
  });
});
