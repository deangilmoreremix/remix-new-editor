import { describe, it, expect, afterEach } from 'vitest';
import { GUIDES, getGuide } from '../data/studioGuides.js';
import { renderGuideHtml, wireTourVideo, wireWalkthrough } from '../components/guides/renderGuide.js';
import { PERSONALIZATION_GUIDE_SLUGS, PERSONALIZATION_TOUR } from '../data/personalizationTour.js';

afterEach(() => { document.body.innerHTML = ''; });

const mount = (slug) => {
  const app = document.createElement('div');
  app.innerHTML = renderGuideHtml(getGuide(slug), GUIDES.length);
  document.body.appendChild(app);
  wireTourVideo(app);
  wireWalkthrough(app);
  return app;
};

describe('guide pages: personalization walkthrough', () => {
  it('only the features that open the Personalization modal get the walkthrough', () => {
    const withIt = GUIDES.filter((g) => g.walkthrough).map((g) => g.slug).sort();
    expect(withIt).toEqual([...PERSONALIZATION_GUIDE_SLUGS].sort());
    for (const g of GUIDES.filter((x) => !x.walkthrough)) {
      expect(renderGuideHtml(g, GUIDES.length), g.slug).not.toContain('data-wt');
    }
  });

  it.each(PERSONALIZATION_GUIDE_SLUGS)('%s lists the full tour and all 13 chapters, and keeps its own studio tour (Personalizer: the walkthrough is its tour)', (slug) => {
    const html = renderGuideHtml(getGuide(slug), GUIDES.length);
    expect(html).toContain('id="walkthrough"');
    expect(html.match(/class="sg-wt-item"/g)).toHaveLength(14);
    for (const c of PERSONALIZATION_TOUR.chapters) expect(html, `${slug}: ${c.key}`).toContain(c.mp4);
    expect(html).toContain(PERSONALIZATION_TOUR.full.mp4);
    expect(html).toContain('<track kind="captions"');
    // The guide's own tour video is still there, before the walkthrough. Personalizer has none: the walkthrough is its tour.
    if (slug !== 'personalizer') {
      expect(html.indexOf('id="tour"')).toBeGreaterThan(-1);
      expect(html.indexOf('id="tour"')).toBeLessThan(html.indexOf('id="walkthrough"'));
    }
    expect(html.indexOf('id="walkthrough"')).toBeLessThan(html.indexOf('id="overview"'));
  });

  it('lists the walkthrough in the page contents', () => {
    expect(renderGuideHtml(getGuide('personalizer'), GUIDES.length)).toContain('href="#walkthrough"');
  });

  it('downloads nothing until a video is chosen or played', () => {
    const html = renderGuideHtml(getGuide('lead-finder'), GUIDES.length);
    const wt = html.slice(html.indexOf('data-wt'), html.indexOf('</ol>'));
    expect(wt).toContain('preload="none"');
  });

  it('choosing a chapter loads it into the player, explains it and marks it selected', () => {
    const app = mount('find-my-brand');
    const chapter = PERSONALIZATION_TOUR.chapters.find((c) => c.key === 'review-assets');
    const items = [...app.querySelectorAll('.sg-wt-item')];
    const item = items.find((i) => i.dataset.title === chapter.title);
    const video = app.querySelector('[data-wt] video');
    video.play = () => Promise.resolve();

    item.click();

    expect(video.getAttribute('src')).toBe(chapter.mp4);
    expect(video.poster).toContain(chapter.poster);
    expect(app.querySelector('[data-wt-title]').textContent).toBe(chapter.title);
    expect(app.querySelector('[data-wt-summary]').textContent).toBe(chapter.summary);
    expect(items.filter((i) => i.getAttribute('aria-pressed') === 'true')).toEqual([item]);
    // Only the full tour has captions.
    expect(video.querySelectorAll('track')).toHaveLength(0);
  });

  it('going back to the full tour brings its captions back', () => {
    const app = mount('personalizer');
    const items = [...app.querySelectorAll('.sg-wt-item')];
    const video = app.querySelector('[data-wt] video');
    video.play = () => Promise.resolve();
    items[3].click();
    expect(video.querySelectorAll('track')).toHaveLength(0);
    items[0].click();
    expect(video.getAttribute('src')).toBe(PERSONALIZATION_TOUR.full.mp4);
    expect(video.querySelector('track').getAttribute('src')).toBe(PERSONALIZATION_TOUR.full.captions);
  });

  it('wiring twice does not bind a chapter twice', () => {
    const app = mount('personalizer');
    wireWalkthrough(app);
    const video = app.querySelector('[data-wt] video');
    let plays = 0;
    video.play = () => { plays += 1; return Promise.resolve(); };
    app.querySelectorAll('.sg-wt-item')[2].click();
    expect(plays).toBe(1);
  });
});
