import { describe, it, expect, beforeAll } from 'vitest';
import { NAV_GROUPS } from '../lib/studioRoutes.js';
import { ALL_APPS, APP_COUNT, APP_GROUPS } from '../components/landing/appsData.js';
import { guideHrefFor } from '../components/landing/guideLinks.js';
import { clipUrl } from '../components/landing/common/clipPreview.js';

// Studios that were advertised on the landing page but do not exist in the product.
const DEAD_NAMES = /\b(Training|Chat|Assist|Community|TikTok|Dubbing|Agents|Social Content)\b/;

const menuIds = NAV_GROUPS.flatMap((g) => g.items).map((i) => i.id).filter((id) => !['explore', 'apps'].includes(id));

let sections;
beforeAll(async () => {
  // jsdom has no IntersectionObserver; the landing sections use it to lazy-load their videos.
  globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  const [grid, strip, engines, hero, offer, cta, cinematic] = await Promise.all([
    import('../components/landing/sections/AppsGridSection.jsx'),
    import('../components/landing/sections/ScrollingAppStrip.jsx'),
    import('../components/landing/sections/SixEnginesSection.jsx'),
    import('../components/landing/sections/HeroSection.jsx'),
    import('../components/landing/sections/OfferSection.jsx'),
    import('../components/landing/sections/FinalCTASection.jsx'),
    import('../components/landing/sections/CinematicVideoHero.jsx'),
  ]);
  sections = {
    grid: grid.AppsGridSection({ apps: ALL_APPS }),
    strip: strip.ScrollingAppStrip(),
    engines: engines.SixEnginesSection(),
    hero: hero.HeroSection(),
    offer: offer.OfferSection(),
    cta: cta.FinalCTASection(),
    cinematic: cinematic.CinematicVideoHero(),
  };
});

describe('landing apps come from the side menu', () => {
  it('has one app per studio in the side menu, in menu order', () => {
    expect(ALL_APPS.map((a) => a.id)).toEqual(menuIds);
    expect(APP_COUNT).toBe(menuIds.length);
  });

  it('groups apps like the Apps page', () => {
    expect(APP_GROUPS).toEqual(['Start here', 'Image', 'Video', 'Audio & Avatars', 'AI Agents', 'Editors', 'Marketing & Outreach', 'Utilities', 'My Work']);
  });

  it('gives every app a name, a description and a link to its public guide', () => {
    for (const app of ALL_APPS) {
      expect(app.title, app.id).toBeTruthy();
      expect(app.description, app.id).toBeTruthy();
      expect(app.href, app.id).toMatch(/^\/studios\/[a-z0-9-]+\/$/);
    }
  });

  it('does not list studios that no longer exist', () => {
    for (const app of ALL_APPS) expect(app.title).not.toMatch(DEAD_NAMES);
  });
});

describe('landing sections', () => {
  it('renders one card per app, and the filter tabs follow the groups', () => {
    const cards = sections.grid.querySelectorAll('.app-card');
    expect(cards).toHaveLength(APP_COUNT);
    expect(sections.grid.querySelectorAll('.category-tab')).toHaveLength(1 + APP_GROUPS.length);
    expect(sections.grid.querySelector('#apps-heading').textContent).toContain(`${APP_COUNT} AI Creative Apps`);
  });

  it('shows a thumbnail on every card: the looping clip where there is one, a screenshot otherwise', () => {
    for (const card of sections.grid.querySelectorAll('.app-card')) {
      const id = card.getAttribute('data-app-id');
      const hasMedia = card.querySelector('[data-landing-video]') || card.querySelector('img.app-thumb');
      expect(hasMedia, id).toBeTruthy();
    }
    for (const app of ALL_APPS) expect(app.thumbnail, app.id).toMatch(/^\/(guides|thumbnails)\/.+\.webp$/);
  });

  it('hooks every card without a landing loop into the hover clip preview', () => {
    for (const card of sections.grid.querySelectorAll('.app-card')) {
      const id = card.getAttribute('data-app-id');
      if (card.querySelector('[data-landing-video]')) {
        expect(card.hasAttribute('data-demo-slug'), id).toBe(false);
      } else {
        expect(card.getAttribute('data-demo-slug'), id).toBeTruthy();
        expect(card.querySelector('[data-clip-frame]'), id).toBeTruthy();
      }
    }
  });

  it('plays the studio clip on hover when there is one, and keeps the still when there is not', () => {
    const cards = [...sections.grid.querySelectorAll('.app-card[data-demo-slug]')];
    const withClip = cards.find((c) => clipUrl(c.getAttribute('data-demo-slug')));
    const withoutClip = cards.find((c) => !clipUrl(c.getAttribute('data-demo-slug')));
    expect(withClip, 'a card with a clip').toBeTruthy();
    expect(withoutClip, 'a card without a clip').toBeTruthy();

    withClip.dispatchEvent(new Event('pointerenter'));
    const video = withClip.querySelector('[data-clip-frame] video');
    expect(video).toBeTruthy();
    expect(video.getAttribute('src')).toBe(clipUrl(withClip.getAttribute('data-demo-slug')));
    expect(video.muted).toBe(true);

    withoutClip.dispatchEvent(new Event('pointerenter'));
    expect(withoutClip.querySelector('[data-clip-frame] video')).toBeNull();
    expect(withoutClip.querySelector('img.app-thumb')).toBeTruthy();
  });

  it('shows every app once in the scrolling strip, with no retired names', () => {
    const names = [...sections.strip.querySelectorAll('[data-app]')].map((el) => el.getAttribute('data-app'));
    for (const app of ALL_APPS) expect(names, app.title).toContain(app.title);
    for (const name of names) expect(name).not.toMatch(DEAD_NAMES);
  });

  it('only lists real studios in the Six Engines chips, each linking to a guide', () => {
    const chips = [...sections.engines.querySelectorAll('a[href^="/studios/"]')];
    expect(chips.length).toBeGreaterThan(20);
    expect(sections.engines.textContent).not.toMatch(DEAD_NAMES);
  });

  it('uses the same app count everywhere, with no leftover "34"', () => {
    for (const [name, el] of Object.entries(sections)) {
      expect(el.textContent, name).not.toMatch(/\b34\s+(AI|Professional)/);
    }
    expect(sections.hero.textContent).toContain(String(APP_COUNT));
    expect(sections.offer.textContent).toContain(`${APP_COUNT} AI Creative Apps`);
    expect(sections.engines.innerHTML).toContain(`data-target="${APP_COUNT}"`);
    expect(sections.cinematic.textContent.replace(/\s+/g, ' ')).toContain(`${APP_COUNT} Professional Studios`);
  });

  it('resolves the names the Six Engines chips use to guides', () => {
    for (const name of ['Image Studio', 'Product Shot Studio', 'Personalizer', 'Academy', 'Content', 'Cinema Templates']) {
      expect(guideHrefFor(name), name).toMatch(/^\/studios\//);
    }
  });
});

describe('landing thumbnails', () => {
  it('points every app at an image file that exists', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    for (const app of ALL_APPS) {
      expect(fs.existsSync(path.join(process.cwd(), 'public', app.thumbnail)), `${app.id}: ${app.thumbnail}`).toBe(true);
    }
  });
});
