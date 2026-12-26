import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import FEATURE_VIDEOS from '../data/featureVideos.json';
import { GUIDES, ALL_GUIDES, getGuide } from '../data/studioGuides.js';
import { searchGuides, guideForStudio, studioOpenUrl, walkthroughFor } from '../features/ask-smartvideo/askGuides.js';
import { renderGuideHtml } from '../components/guides/renderGuide.js';
import { ACADEMY_TRACKS, ACADEMY_LESSONS, getTrack, getLessonById, getAssetsForLesson, getAssetById } from '../data/academy/catalog.js';
import { ACADEMY_LESSONS as RICH_LESSONS } from '../data/academy/lessons.js';

const PAGES = Object.keys(FEATURE_VIDEOS.pages);
const FEATURE_SLUG = 'video-analytics-retarget';
const LESSON_ID = 'studio-guides::01-video-analytics-and-retarget';

describe('feature videos on guide pages', () => {
  it('every listed page is a real guide and every listed video exists', () => {
    for (const slug of PAGES) {
      expect(getGuide(slug), slug).not.toBeNull();
      for (const id of FEATURE_VIDEOS.pages[slug]) expect(FEATURE_VIDEOS.videos[id], `${slug}: ${id}`).toBeTruthy();
    }
  });

  it('the feature guide and the pages that cover the feature show every video; other guides show none', () => {
    // Studios with their own deep dive show just that; the retarget pages show every retarget video.
    const all = Object.keys(FEATURE_VIDEOS.videos).filter((id) => !id.endsWith('-deep-dive'));
    for (const g of GUIDES) {
      if (PAGES.includes(g.slug)) {
        expect(g.videos.map((v) => v.id), g.slug).toEqual(FEATURE_VIDEOS.pages[g.slug]);
        if (!FEATURE_VIDEOS.pages[g.slug].every((id) => id.endsWith('-deep-dive'))) expect(new Set(g.videos.map((v) => v.id)), g.slug).toEqual(new Set(all));
      } else {
        expect(g.videos, g.slug).toEqual([]);
      }
    }
  });

  it('renders a Video walkthroughs section with a player for each video, only on those pages', () => {
    for (const g of GUIDES) {
      const html = renderGuideHtml(g, GUIDES.length);
      if (PAGES.includes(g.slug)) {
        expect(html, g.slug).toContain('id="walkthroughs"');
        expect(html, g.slug).toContain('href="#walkthroughs"');
        for (const v of g.videos) expect(html, `${g.slug}: ${v.id}`).toContain(`src="${v.src}"`);
        expect((html.match(/class="sg-tour"/g) || []).length, g.slug).toBeGreaterThanOrEqual(g.videos.length);
      } else {
        expect(html, g.slug).not.toContain('id="walkthroughs"');
      }
    }
  });

  it('groups the videos under "Get a video to publish" then "Retarget" when they carry a group', () => {
    const g = getGuide(FEATURE_SLUG);
    const html = renderGuideHtml(g, GUIDES.length);
    const before = html.indexOf('Get a video to publish</h3>');
    const retarget = html.indexOf('>Retarget</h3>');
    expect(before).toBeGreaterThan(-1);
    expect(retarget).toBeGreaterThan(before);
    for (const v of g.videos) expect(html).toContain(`src="${v.src}"`);
    const grouped = g.videos.filter((v) => v.group === 'before').map((v) => v.id);
    expect(grouped).toEqual(['before-editor-scenes', 'before-library-retarget', 'before-video-page']);
  });

  it('the feature guide opens the Timeline Editor, where the feature lives, not a page of its own', () => {
    const g = getGuide(FEATURE_SLUG);
    expect(g.openRoute).toBe('timeline');
    expect(renderGuideHtml(g, GUIDES.length)).toContain('href="/timeline"');
    expect(g.features.length).toBeGreaterThanOrEqual(5);
  });
});

describe('Studio Guides Academy track', () => {
  it('has the track, its lesson and one asset per video, all consistent', () => {
    const track = getTrack('studio-guides');
    expect(track.order).toBe(16); // tracks 17-23 (the studio course) come after it
    expect(track.lessonIds).toEqual([LESSON_ID]);
    const lesson = getLessonById(LESSON_ID);
    expect(lesson.trackSlug).toBe('studio-guides');
    const assets = getAssetsForLesson(LESSON_ID);
    expect(assets.map((a) => a.videoSrc).sort()).toEqual(Object.entries(FEATURE_VIDEOS.videos).filter(([id]) => !id.endsWith('-deep-dive')).map(([, v]) => v.src).sort());
    expect(new Set(track.assetIds)).toEqual(new Set(assets.map((a) => a.id)));
    expect(new Set(lesson.relatedAssetIds)).toEqual(new Set(assets.map((a) => a.id)));
    for (const a of assets) expect(a.walkthrough, a.id).toBe(true);
  });

  it('the rich lesson matches the catalog lesson and points at real assets', () => {
    const rich = RICH_LESSONS.find((l) => l.id === LESSON_ID);
    const cat = ACADEMY_LESSONS.find((l) => l.id === LESSON_ID);
    expect(rich.title).toBe(cat.title);
    expect(rich.order).toBe(cat.order);
    for (const id of rich.relatedAssetIds) expect(getAssetById(id), id).toBeTruthy();
  });

  it('every file the lesson and its videos point at exists', () => {
    const lesson = getLessonById(LESSON_ID);
    expect(fs.existsSync(path.join('public', lesson.rawPath)), lesson.rawPath).toBe(true);
    expect(fs.existsSync('src/content/academy/studio-guides/lessons/01-video-analytics-and-retarget.md')).toBe(true);
    for (const a of getAssetsForLesson(LESSON_ID)) for (const src of [a.videoSrc, a.thumbnail, a.src]) expect(fs.existsSync(path.join('public', src)), src).toBe(true);
  });
});

describe('Ask SmartVideo and the Video Analytics & Retarget guide', () => {
  it('finds the feature with its local keyword search', async () => {
    for (const q of ['retarget recommendations', 'high interest threshold alert', 'audience segments for my published video']) {
      const hits = await searchGuides(q, { limit: 5 });
      expect(hits.map((h) => h.guide.slug), q).toContain(FEATURE_SLUG);
    }
  });

  it('"Open" goes to the page the feature lives in, not to a route that does not exist', async () => {
    const g = await guideForStudio(FEATURE_SLUG);
    expect(g.route).toBe(FEATURE_SLUG);
    expect(studioOpenUrl(g)).toBe('#/timeline');
    expect(studioOpenUrl({ route: 'image' })).toBe('#/image');
  });

  it('shows the full walkthrough for the pages that cover the feature, and none for other studios', async () => {
    for (const slug of PAGES) {
      const g = ALL_GUIDES.find((x) => x.slug === slug);
      expect(walkthroughFor(g)?.id, slug).toBe(FEATURE_VIDEOS.pages[slug][0]);
    }
    expect(walkthroughFor(ALL_GUIDES.find((x) => x.slug === 'image-studio'))).toBeNull();
    expect(walkthroughFor(null)).toBeNull();
  });
});
