import { describe, it, expect } from 'vitest';
import { GUIDES, GUIDES_BY_CATEGORY } from '../data/studioGuides.js';
import DEMO_STEPS from '../data/demoSteps.json';
import { demoVideo, demoHead, renderDemoHtml, renderDemosHubHtml } from '../components/guides/renderDemo.js';

const demos = GUIDES.filter(demoVideo);
const hub = renderDemosHubHtml(GUIDES_BY_CATEGORY, GUIDES.length);

describe('Studio demo pages', () => {
  it('every studio with a video has exactly three summary steps', () => {
    expect(demos.filter((g) => DEMO_STEPS[g.slug]?.length !== 3).map((g) => g.slug)).toEqual([]);
  });

  it('the hub lists every studio: a demo page when it has a video, else its guide', () => {
    for (const g of GUIDES) expect(hub).toContain(`href="/${demoVideo(g) ? 'demos' : 'studios'}/${g.slug}/"`);
    expect(hub).not.toContain('undefined');
  });

  it('a demo page has the video, the three steps, every feature and a guide link', () => {
    for (const g of demos) {
      const html = renderDemoHtml(g, DEMO_STEPS[g.slug], GUIDES.length, GUIDES_BY_CATEGORY);
      expect(html).toContain(`src="${demoVideo(g).src}"`);
      expect((html.match(/<article class="sg-feature"/g) || []).length).toBe(g.features.length);
      expect(html).toContain(`href="/studios/${g.slug}/"`);
      expect(html).toContain('in three steps');
    }
  });

  it('has its own canonical and video structured data', () => {
    const h = demoHead(demos[0], 'https://smartvid.app/');
    expect(h.canonical).toBe(`https://smartvid.app/demos/${demos[0].slug}/`);
    expect(h.jsonLd[0]['@type']).toBe('VideoObject');
  });
});
