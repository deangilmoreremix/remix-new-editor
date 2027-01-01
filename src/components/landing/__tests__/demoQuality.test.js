import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import QUALITY from '../../../data/demoVideoQuality.json';
import { qualityRank, isShowable, isGoodEnough } from '../common/demoQuality.js';
import { clipUrl } from '../common/clipPreview.js';
import { hasWatchableDemo } from '../common/demoPlayer.js';
import { StudioDemosSection } from '../sections/StudioDemosSection.jsx';

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { document.body.innerHTML = ''; });

const tab = (s, key) => s.querySelector(`[data-demo-tab="${key}"]`);
const slugs = (s) => Array.from(s.querySelectorAll('[data-demo-slug]')).map((b) => b.getAttribute('data-demo-slug'));

describe('demo video quality gate', () => {
  it('reads verdicts, and treats a video that was never reviewed as ok', () => {
    expect(qualityRank('video-studio', 'clip')).toBe(3);
    expect(qualityRank('website-builder', 'tour')).toBe(0);
    expect(qualityRank('no-such-studio', 'tour')).toBe(2);
    expect(isShowable('website-builder', 'tour')).toBe(false);
    expect(isShowable('director', 'tour')).toBe(true); // weak is still shown, broken is not
    expect(isGoodEnough('director', 'tour')).toBe(false);
  });

  it('only uses verdicts from the review scale', () => {
    const valid = new Set(['strong', 'ok', 'weak', 'broken']);
    for (const v of Object.values(QUALITY.studios)) for (const k of Object.keys(v)) expect(valid.has(v[k])).toBe(true);
  });

  it('skips hover previews that were reviewed as weak or broken, keeps the good ones', () => {
    expect(clipUrl('smart-video-scheduler')).toBeNull(); // one unchanging empty calendar
    expect(clipUrl('library')).toBeNull();               // empty state
    expect(clipUrl('video-studio')).toMatch(/\/clips\/video-studio\.mp4$/);
  });

  it('a studio whose only video is broken has no demo for the header menu to link to', () => {
    expect(hasWatchableDemo('website-builder')).toBe(false);
    expect(hasWatchableDemo('smartviddownloader')).toBe(false);
    expect(hasWatchableDemo('video-studio')).toBe(true);
    expect(hasWatchableDemo('director')).toBe(true); // weak videos are still shown
  });

  it('applies the clip verdict to local clips too, and keeps the good local ones', () => {
    expect(clipUrl('timeline-editor')).toBe('/timeline-demo/timeline-editor-preview.mp4');
    expect(clipUrl('smartagentsdr')).toBe('/guides/smartagentsdr/clip.mp4');
    expect(clipUrl('smartviddownloader')).toBeNull();
  });

  it('leaves out studios whose only video is broken, but keeps weak ones', () => {
    const s = StudioDemosSection();
    tab(s, 'all').click();
    const all = slugs(s);
    expect(all).not.toContain('website-builder');      // title cards only, no reel
    expect(all).not.toContain('smartviddownloader');   // title cards only, no reel
    expect(all).toContain('director');                 // weak, still listed
  });

  it('features only studios whose best video is ok or better, and still fills the tab', () => {
    const s = StudioDemosSection();
    const featured = slugs(s);
    expect(featured.length).toBe(12);
    for (const weak of ['director', 'lip-sync-studio', 'brand-studio']) expect(featured).not.toContain(weak);
    expect(featured).toContain('video-studio');
    expect(featured).toContain('product-shot-studio'); // backfill
  });

  it('plays the tour first when it was reviewed as better than the reel, and the reel otherwise', () => {
    const s = StudioDemosSection();
    tab(s, 'all').click();
    const pick = (slug) => s.querySelector(`[data-demo-slug="${slug}"]`).click();
    const mode = (m) => s.querySelector(`[data-demo-mode-btn="${m}"]`).getAttribute('aria-pressed');
    pick('cinema-templates'); // reel weak, tour ok
    expect(mode('tour')).toBe('true');
    expect(mode('reel')).toBe('false');
    pick('video-studio');     // both fine: the reel stays first
    expect(mode('reel')).toBe('true');
  });
});
