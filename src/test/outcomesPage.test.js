import { describe, it, expect } from 'vitest';
import GUIDE_INDEX from '../data/studioGuideIndex.json';
import GUIDE_VIDEOS from '../data/guideVideos.json';
import { STUDIO_GOALS } from '../components/landing/studioGoals.js';
import { renderOutcomesHtml, outcomesHead, topBar } from '../components/guides/renderGuide.js';

const total = GUIDE_INDEX.reduce((n, c) => n + c.guides.length, 0);
const html = renderOutcomesHtml(STUDIO_GOALS, GUIDE_INDEX, GUIDE_VIDEOS.studios);

describe('Outcomes page', () => {
  it('has one h1 and an h2 and anchor for every goal', () => {
    expect((html.match(/<h1>/g) || []).length).toBe(1);
    for (const g of STUDIO_GOALS) {
      expect(html).toContain(`id="${g.id}"`);
      expect(html).toContain(`href="#${g.id}"`);
    }
    expect((html.match(/<h2 /g) || []).length).toBe(STUDIO_GOALS.length);
  });

  it('links every studio of every goal to its guide page', () => {
    for (const slug of new Set(STUDIO_GOALS.flatMap((g) => g.slugs))) expect(html).toContain(`href="/studios/${slug}/"`);
  });

  it('shows the tour length on studios that have a tour', () => {
    expect(html).toMatch(/Watch tour · \d+:\d\d/);
  });

  it('has its own canonical, title and structured data', () => {
    const h = outcomesHead('https://smartvid.app/', STUDIO_GOALS, GUIDE_INDEX);
    expect(h.canonical).toBe('https://smartvid.app/outcomes/');
    expect(h.title).toContain('Pick your outcome');
    const list = h.jsonLd.find((x) => x['@type'] === 'CollectionPage').mainEntity.itemListElement;
    expect(list.length).toBe(new Set(STUDIO_GOALS.flatMap((g) => g.slugs)).size);
    expect(h.jsonLd.some((x) => x['@type'] === 'BreadcrumbList')).toBe(true);
  });

  it('is linked from the guide pages top bar', () => {
    expect(topBar()).toContain('href="/outcomes/"');
  });

  it('a tour entry without a length does not break the tiles', () => {
    const slug = STUDIO_GOALS[0].slugs[0];
    const out = renderOutcomesHtml(STUDIO_GOALS, GUIDE_INDEX, { [slug]: {} });
    expect(out).not.toContain('NaN');
    expect(out).not.toContain('undefined');
  });

  it('the studio count is taken from the guides, with no count passed in', () => {
    expect(html).toContain(`${total} studios and`);
  });
});
