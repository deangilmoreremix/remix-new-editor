import { describe, it, expect } from 'vitest';
import {
  EXAMPLE_ASSETS,
  STUDIO_SPECS,
  MIN_EXAMPLES_PER_STUDIO,
  getAssetsForStudio,
  isCleanTitle,
} from '../data/exampleGalleryAssets.js';
import { minimaxPresets } from '../data/minimax/presets.js';

// Real, unmocked data: each studio that has a gallery shows 20+ demos, and only
// demos of the media type that studio generates.
describe('studio demo galleries match studio type', () => {
  it('only these studios have a gallery', () => {
    expect(Object.keys(STUDIO_SPECS).sort()).toEqual(
      ['animate', 'avatar', 'character', 'cinema', 'commercial', 'image', 'influencer', 'video'],
    );
  });

  for (const [studio, spec] of Object.entries(STUDIO_SPECS)) {
    it(`${studio} shows ${MIN_EXAMPLES_PER_STUDIO}+ demos, all ${spec.types.join('/')}`, () => {
      const assets = getAssetsForStudio(studio, { limit: Infinity });
      expect(assets.length).toBeGreaterThanOrEqual(MIN_EXAMPLES_PER_STUDIO);
      expect(assets.filter((a) => !spec.types.includes(a.mediaType))).toEqual([]);
    });

    // ExampleGallery filters by `asset.studio === studioId` again, so anything
    // that fails this is silently dropped from the page.
    it(`${studio} gallery keeps every demo it is given`, () => {
      const assets = getAssetsForStudio(studio, { limit: Infinity });
      expect(assets.filter((a) => a.studio !== studio).map((a) => a.id)).toEqual([]);
    });

    // Borrowed items must say where they came from, so "Create This Style" can
    // keep the studio they are shown in (academy items would otherwise go back to
    // their own studio).
    it(`${studio} marks items borrowed from another studio`, () => {
      const assets = getAssetsForStudio(studio, { limit: Infinity });
      const original = new Map(EXAMPLE_ASSETS.map((a) => [`${a.id}|${a.studio}`, a]));
      for (const a of assets) {
        const own = original.get(`${a.id}|${a.studio}`);
        if (own) expect(a.pooledFrom, a.id).toBeUndefined();
        else expect(a.pooledFrom, a.id).toBeTruthy();
      }
    });

    it(`${studio} gives academy images the image media type`, () => {
      const bad = getAssetsForStudio(studio, { limit: Infinity })
        .filter((a) => a.source === 'academy' && /\.(jpe?g|png|webp)(\?|$)/i.test(a.videoSrc || '') && a.mediaType !== 'image');
      expect(bad.map((a) => a.id)).toEqual([]);
    });

    it(`${studio} shows no duplicate ids or titles`, () => {
      const assets = getAssetsForStudio(studio, { limit: Infinity });
      const ids = assets.map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
      const titles = assets.map((a) => `${a.mediaType}|${a.title.trim().toLowerCase()}`);
      expect(new Set(titles).size).toBe(titles.length);
    });
  }

  it('studios that should not have demo templates show nothing', () => {
    const none = [
      'audio', 'lipsync', 'edit', 'effects', 'ai-vfx', 'upscale', 'videotools', 'brand',
      'templates', 'cinema-template', 'storyboard', 'zackd', 'video-agent', 'motion-director',
      'director', 'timeline', 'workbench',
    ];
    for (const studio of none) {
      expect(getAssetsForStudio(studio), studio).toEqual([]);
    }
  });

  it('video clips only appear in studios that make video', () => {
    const videoStudios = new Set(
      Object.entries(STUDIO_SPECS).filter(([, s]) => s.types.includes('video')).map(([k]) => k),
    );
    const stray = EXAMPLE_ASSETS.filter(
      (a) => a.mediaType === 'video' && a.source !== 'academy' && !videoStudios.has(a.studio),
    );
    expect(stray.map((a) => `${a.studio}:${a.id}`)).toEqual([]);
  });

  it('clips in video galleries have clean, readable titles', () => {
    for (const studio of ['video', 'cinema', 'animate', 'avatar', 'commercial']) {
      const bad = getAssetsForStudio(studio, { limit: Infinity })
        .filter((a) => a.mediaType === 'video' && a.source !== 'academy' && !isCleanTitle(a.title));
      expect(bad.map((a) => a.title), studio).toEqual([]);
    }
  });

  it('video-only minimax presets never target image/audio/edit studios', () => {
    const bad = minimaxPresets.filter(
      (p) => /t2v|i2v/.test(p.model) && ['ImageStudio', 'AudioStudio', 'EditStudio'].includes(p.targetStudio),
    );
    expect(bad.map((p) => p.slug)).toEqual([]);
  });
});
