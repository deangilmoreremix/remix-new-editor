import { describe, it, expect } from 'vitest';
import GUIDE_INDEX from '../data/studioGuideIndex.json';
import GUIDE_VIDEOS from '../data/guideVideos.json';
import { NAV_GROUPS } from '../lib/studioRoutes.js';
import { STUDIO_GOALS, outcomeSlugs } from '../components/landing/studioGoals.js';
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
    for (const slug of new Set(STUDIO_GOALS.flatMap(outcomeSlugs))) expect(html).toContain(`href="/studios/${slug}/"`);
  });

  it('gives a step a watch button to its tour, only when that studio has one', () => {
    for (const s of STUDIO_GOALS.flatMap((g) => g.steps)) {
      const link = `href="/studios/${s.slug}/#tour" class="sg-watch"`;
      expect(html.includes(link)).toBe(Boolean(GUIDE_VIDEOS.studios[s.slug]?.seconds));
    }
    expect(renderOutcomesHtml(STUDIO_GOALS, GUIDE_INDEX, {})).not.toContain('data-watch');
  });

  it('shows the tour length on studios that have a tour', () => {
    expect(html).toMatch(/Watch tour · \d+:\d\d/);
  });

  it('has its own canonical, title and structured data', () => {
    const h = outcomesHead('https://smartvid.app/', STUDIO_GOALS, GUIDE_INDEX);
    expect(h.canonical).toBe('https://smartvid.app/outcomes/');
    expect(h.title).toContain('Pick your outcome');
    const list = h.jsonLd.find((x) => x['@type'] === 'CollectionPage').mainEntity.itemListElement;
    expect(list.length).toBe(new Set(STUDIO_GOALS.flatMap(outcomeSlugs)).size);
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

  it('every menu studio with a guide is on the page', () => {
    const hubs = new Set(['explore', 'apps', 'templates', 'library', 'content-library']);
    const byRoute = new Map(GUIDE_INDEX.flatMap((c) => c.guides).map((g) => [g.route, g.slug]));
    const missing = NAV_GROUPS.flatMap((g) => g.items)
      .filter((it) => !hubs.has(it.id) && byRoute.has(it.id))
      .filter((it) => !html.includes(`class="sg-tile" href="/studios/${byRoute.get(it.id)}/"`))
      .map((it) => it.id);
    expect(missing).toEqual([]);
  });

  it('every outcome has steps, needs, results and limits, with real slugs and at most 4 featured', () => {
    const slugs = new Set(GUIDE_INDEX.flatMap((c) => c.guides).map((g) => g.slug));
    for (const g of STUDIO_GOALS) {
      expect(g.slugs.length, g.id).toBeLessThanOrEqual(4);
      expect(g.steps?.length, g.id).toBeGreaterThanOrEqual(3);
      expect(g.steps.length, g.id).toBeLessThanOrEqual(5);
      for (const key of ['need', 'get', 'limits']) expect(g[key]?.length, `${g.id} ${key}`).toBeGreaterThan(0);
      for (const slug of outcomeSlugs(g)) expect(slugs.has(slug), `${g.id} ${slug}`).toBe(true);
    }
  });
});
