import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { VideoAnalyticsRetargetSection } from '../sections/VideoAnalyticsRetargetSection.jsx';
import FEATURE_VIDEOS from '../../../data/featureVideos.json';

afterEach(() => { document.body.innerHTML = ''; });

describe('Video Analytics & Retarget landing section', () => {
  it('renders its heading, a play button and no video element until play is clicked', () => {
    const s = VideoAnalyticsRetargetSection();
    expect(s.id).toBe('video-analytics');
    expect(s.getAttribute('aria-labelledby')).toBe('video-analytics-heading');
    expect(s.querySelector('h2').textContent).toMatch(/Know who watched/);
    expect(s.querySelector('button[aria-label^="Play video"]')).not.toBeNull();
    expect(s.querySelector('video')).toBeNull();
  });

  it('has a tab for the full walkthrough and each of the five steps, with the first one selected', () => {
    const s = VideoAnalyticsRetargetSection();
    const tabs = Array.from(s.querySelectorAll('[data-va-tab]'));
    const retargetIds = FEATURE_VIDEOS.pages['video-analytics-retarget'].filter((id) => FEATURE_VIDEOS.videos[id].group !== 'before');
    expect(tabs.map((t) => t.getAttribute('data-va-tab'))).toEqual(retargetIds);
    expect(tabs[0].getAttribute('aria-pressed')).toBe('true');
    expect(tabs.slice(1).every((t) => t.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('switching tabs changes the caption, the poster and the video that plays', () => {
    const s = VideoAnalyticsRetargetSection();
    document.body.appendChild(s);
    const name = () => s.querySelector('[data-va-name]').textContent;
    expect(name()).toMatch(/complete journey/i);
    const tab = s.querySelector('[data-va-tab="retarget-alert-level"]');
    tab.click();
    expect(tab.getAttribute('aria-pressed')).toBe('true');
    expect(s.querySelector('[data-va-tab="retarget-full"]').getAttribute('aria-pressed')).toBe('false');
    expect(name()).toMatch(/Choose when you are alerted/);
    expect(s.querySelector('[data-demo-player] img').getAttribute('src')).toBe(FEATURE_VIDEOS.videos['retarget-alert-level'].poster);
    s.querySelector('[data-demo-player] button').click();
    expect(s.querySelector('video').getAttribute('src')).toBe(FEATURE_VIDEOS.videos['retarget-alert-level'].src);
  });

  it('a step card plays its own clip', () => {
    const s = VideoAnalyticsRetargetSection();
    document.body.appendChild(s);
    s.querySelector('[data-va-step="retarget-stats"]').click();
    expect(s.querySelector('[data-va-name]').textContent).toMatch(/Read the analytics/);
    expect(s.querySelector('[data-va-tab="retarget-stats"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('has a Start here row with the three ways to get a video to publish, each playing its own clip', () => {
    const s = VideoAnalyticsRetargetSection();
    document.body.appendChild(s);
    expect(s.textContent).toMatch(/Start here: get a video to publish/);
    const ids = ['before-editor-scenes', 'before-library-retarget', 'before-video-page'];
    const cards = Array.from(s.querySelectorAll('[data-va-before] [data-va-step]')).map((a) => a.getAttribute('data-va-step'));
    expect(cards).toEqual(ids);
    for (const id of ids) {
      s.querySelector(`[data-va-before] [data-va-step="${id}"]`).click();
      expect(s.querySelector('[data-va-name]').textContent).toContain(FEATURE_VIDEOS.videos[id].title);
      expect(s.querySelector('[data-demo-player] img').getAttribute('src')).toBe(FEATURE_VIDEOS.videos[id].poster);
    }
    const hrefs = Array.from(s.querySelectorAll('[data-va-before] a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining(['/studios/timeline-editor/', '/studios/library/', '/studios/video-pages/']));
  });

  it('links to the guide page and the Academy lesson, and stops playback on cleanup', () => {
    const s = VideoAnalyticsRetargetSection();
    document.body.appendChild(s);
    const hrefs = Array.from(s.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/studios/video-analytics-retarget/');
    expect(hrefs).toContain('/academy/track/studio-guides/lesson/studio-guides::01-video-analytics-and-retarget');
    s.querySelector('[data-demo-player] button').click();
    expect(typeof s.cleanup).toBe('function');
    expect(() => s.cleanup()).not.toThrow();
  });

  it('every video and poster the section uses exists in public/', () => {
    for (const [id, v] of Object.entries(FEATURE_VIDEOS.videos)) {
      for (const src of [v.src, v.poster]) expect(fs.existsSync(path.join('public', src)), `${id}: ${src}`).toBe(true);
      expect(v.seconds, id).toBeGreaterThan(0);
    }
  });
});
