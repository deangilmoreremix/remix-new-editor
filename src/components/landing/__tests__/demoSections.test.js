import { describe, it, expect, afterEach, vi } from 'vitest';
import { createDemoPlayer, tourFor, reelFor, promoFor, formatDuration } from '../common/demoPlayer.js';
import PROMOS from '../../../data/promoVideos.json';
import { isShowable } from '../common/demoQuality.js';
import { ProductDemoSection } from '../sections/ProductDemoSection.jsx';
import { PromoVideosSection } from '../sections/PromoVideosSection.jsx';
import { StudioDemosSection } from '../sections/StudioDemosSection.jsx';
import { StudioGuidesSection } from '../sections/StudioGuidesSection.jsx';
import { HookSection } from '../sections/HookSection.jsx';
import { FinalCTASection } from '../sections/FinalCTASection.jsx';
import { SixEnginesSection } from '../sections/SixEnginesSection.jsx';
import { StudioGoalsSection } from '../sections/StudioGoalsSection.jsx';
import { STUDIO_GOALS } from '../studioGoals.js';
import GUIDE_INDEX from '../../../data/studioGuideIndex.json';
import { FeaturesSection } from '../sections/FeaturesSection.jsx';
import GUIDE_VIDEOS from '../../../data/guideVideos.json';

afterEach(() => { document.body.innerHTML = ''; });

describe('demo player', () => {
  it('formats durations', () => {
    expect(formatDuration(112)).toBe('1:52');
    expect(formatDuration(59)).toBe('0:59');
  });

  it('downloads nothing until play is clicked, then shows a controlled video with captions', () => {
    const el = createDemoPlayer({ label: 'Demo', poster: '/p.webp', src: '/v.mp4', captions: '/c.vtt' });
    document.body.appendChild(el);
    expect(el.querySelector('video')).toBeNull();
    el.querySelector('button').click();
    const v = el.querySelector('video');
    expect(v.controls).toBe(true);
    expect(v.getAttribute('src')).toBe('/v.mp4');
    expect(v.crossOrigin).toBe('anonymous'); // needed for cross-origin caption tracks
    expect(v.querySelector('track[kind="captions"]').getAttribute('src')).toBe('/c.vtt');
  });

  it('builds tour URLs and returns null for a studio with no tour', () => {
    expect(tourFor('cinema-studio').mp4).toMatch(/\/cinema-studio\/tour\.mp4$/);
    expect(tourFor('nope')).toBeNull();
  });
});

describe('promo videos', () => {
  it('Promo Videos shows one click-to-play card per offer with a guide link, no video loaded yet', () => {
    const s = PromoVideosSection();
    expect(s.id).toBe('promo-videos');
    const cards = [...s.querySelectorAll('[data-promo]')].map((c) => c.getAttribute('data-promo'));
    expect(cards).toEqual(['smartwarmupai', 'video-outreach', 'smart-video-viral']);
    expect(s.querySelectorAll('[data-demo-player]').length).toBe(3);
    expect(s.querySelector('video')).toBeNull();
    expect(s.querySelector('a[href="/studios/video-outreach/"]')).not.toBeNull();
    expect(s.textContent).not.toMatch(/\$\d/);
  });

  it('Product Demo also offers the full narrated platform tour', () => {
    const s = ProductDemoSection();
    expect(s.querySelectorAll('[data-demo-player]').length).toBe(2);
    expect(s.querySelector('[data-full-tour]').textContent).toMatch(/full tour/i);
  });
});

describe('landing demo sections', () => {
  it('Product Demo renders its heading and a play button, no video yet', () => {
    const s = ProductDemoSection();
    expect(s.id).toBe('product-demo');
    expect(s.querySelector('h2').textContent).toMatch(/whole platform/);
    expect(s.querySelector('button[aria-label^="Play video"]')).not.toBeNull();
    expect(s.querySelector('video')).toBeNull();
  });

  it('the Product Demo link reaches Studio Demos even before that section has lazy-loaded', () => {
    vi.useFakeTimers();
    const placeholder = document.createElement('div');
    placeholder.id = 'section-studio-demos';
    placeholder.scrollIntoView = vi.fn();
    document.body.appendChild(placeholder);
    const s = ProductDemoSection();
    document.body.appendChild(s);
    s.querySelector('a[href="#studio-demos"]').click();
    expect(placeholder.scrollIntoView).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(placeholder.scrollIntoView).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it('Studio Demos shows the featured picker and switches the featured tour', () => {
    const s = StudioDemosSection();
    const picks = () => s.querySelectorAll('[data-demo-slug]');
    expect(picks().length).toBe(12);
    expect(picks()[0].getAttribute('aria-pressed')).toBe('true');
    picks()[2].click();
    expect(picks()[2].getAttribute('aria-pressed')).toBe('true');
    expect(picks()[0].getAttribute('aria-pressed')).toBe('false');
    expect(s.querySelector('[data-demo-guide]').getAttribute('href')).toMatch(/^\/studios\/.+\/$/);
    expect(s.querySelector('[data-demo-player] video')).toBeNull();
  });

  it('builds reel URLs and returns null for a studio with no reel', () => {
    expect(reelFor('cinema-studio').mp4).toBe('/guide-reels/cinema-studio.mp4');
    expect(reelFor('cinema-studio').poster).toBe('/guide-reels/cinema-studio.poster.webp');
    expect(reelFor('smartagentsdr')).toBeNull();
  });

  it('Studio Demos plays the reel first and lets the visitor switch to the narrated tour', () => {
    const s = StudioDemosSection();
    const modeBox = s.querySelector('[data-demo-mode]');
    expect(modeBox.hidden).toBe(false);
    const btn = (m) => s.querySelector(`[data-demo-mode-btn="${m}"]`);
    expect(btn('reel').getAttribute('aria-pressed')).toBe('true');
    s.querySelector('[data-demo-player] button').click();
    expect(s.querySelector('[data-demo-player] video').getAttribute('src')).toMatch(/^\/guide-reels\/.+\.mp4$/);
    btn('tour').click();
    expect(btn('tour').getAttribute('aria-pressed')).toBe('true');
    s.querySelector('[data-demo-player] button').click();
    const v = s.querySelector('[data-demo-player] video');
    expect(v.getAttribute('src')).toMatch(/\/tour\.mp4$/);
    expect(v.querySelector('track[kind="captions"]')).not.toBeNull();
  });

  it('builds promo URLs and returns null for a studio with no promo', () => {
    expect(promoFor('smartwarmupai').mp4).toBe('/promo-videos/smartwarmupai-promo.mp4');
    expect(promoFor('video-outreach').seconds).toBe(52);
    expect(promoFor('cinema-studio')).toBeNull();
  });

  it('every promo studio has a guide and a tour, so it can reach the Studio Demos stage', () => {
    const slugs = new Set(GUIDE_INDEX.flatMap((c) => c.guides.map((g) => g.slug)));
    Object.keys(PROMOS.studios).forEach((slug) => {
      expect(slugs.has(slug), `${slug} guide`).toBe(true);
      expect(tourFor(slug), `${slug} tour`).not.toBeNull();
    });
  });

  it('Studio Demos offers a click-to-play Promo video for the three promo studios only', () => {
    const s = StudioDemosSection();
    s.querySelector('[data-demo-tab="all"]').click();
    const promoBtn = s.querySelector('[data-demo-mode-btn="promo"]');
    // A studio without a promo does not offer it.
    s.querySelector('[data-demo-slug="cinema-studio"]').click();
    expect(promoBtn.hidden).toBe(true);
    // A promo studio does, and nothing downloads until play is pressed.
    s.querySelector('[data-demo-slug="video-outreach"]').click();
    expect(promoBtn.hidden).toBe(false);
    promoBtn.click();
    expect(promoBtn.getAttribute('aria-pressed')).toBe('true');
    expect(s.querySelector('[data-demo-player] video')).toBeNull();
    s.querySelector('[data-demo-player] button').click();
    const v = s.querySelector('[data-demo-player] video');
    expect(v.getAttribute('src')).toBe(PROMOS.studios['video-outreach'].src);
    // Picking a studio with no promo falls back to the reel or tour.
    s.querySelector('[data-demo-slug="cinema-studio"]').click();
    s.querySelector('[data-demo-player] button').click();
    expect(s.querySelector('[data-demo-player] video').getAttribute('src')).not.toMatch(/promo-videos/);
  });

  it('Studio Demos makes every tour reachable through the All and category tabs', () => {
    const s = StudioDemosSection();
    // Every studio that has a guide page and something watchable: a tour or reel not reviewed as broken.
    const inGuides = new Set(GUIDE_INDEX.flatMap((c) => c.guides.map((g) => g.slug)));
    const total = Object.keys(GUIDE_VIDEOS.studios).filter((slug) => inGuides.has(slug)
      && (isShowable(slug, 'tour') || (reelFor(slug) && isShowable(slug, 'reel')))).length;
    const tab = (key) => s.querySelector(`[data-demo-tab="${key}"]`);
    tab('all').click();
    expect(s.querySelectorAll('[data-demo-slug]').length).toBe(total);
    expect(tab('all').getAttribute('aria-pressed')).toBe('true');
    // category tabs together cover every tour exactly once
    const cats = Array.from(s.querySelectorAll('[data-demo-tab]')).map((b) => b.getAttribute('data-demo-tab')).filter((k) => k !== 'featured' && k !== 'all');
    const seen = new Set();
    cats.forEach((k) => { tab(k).click(); s.querySelectorAll('[data-demo-slug]').forEach((b) => seen.add(b.getAttribute('data-demo-slug'))); });
    expect(seen.size).toBe(total);
    // a tour picked from a non-featured tab still loads into the player
    const last = Array.from(s.querySelectorAll('[data-demo-slug]')).pop();
    last.click();
    expect(s.querySelector('[data-demo-guide]').getAttribute('href')).toBe(`/studios/${last.getAttribute('data-demo-slug')}/`);
  });

  it('Features section keeps every studio guide link and shows tour lengths', () => {
    const s = FeaturesSection();
    expect(s.querySelector('#features-heading').textContent).toMatch(/60\+ AI Features/);
    expect(s.querySelectorAll('a[href^="/studios/"]').length).toBeGreaterThan(40);
    expect(s.textContent).toMatch(/▶\s*\d+:\d\d/);
    expect(s.textContent).toMatch(/Browse all \d+ guides/);
  });

  it('Features cards are never left hidden: the hidden state is only armed with a reveal observer', () => {
    const s = FeaturesSection();
    const cards = Array.from(s.querySelectorAll('.fg-card'));
    expect(cards.length).toBe(7);
    // jsdom has no IntersectionObserver, so nothing may be left in the hidden state.
    expect(cards.some((c) => c.classList.contains('fg-pending'))).toBe(false);
  });

  it('Studio Guides is a footer that keeps every link', () => {
    const s = StudioGuidesSection();
    expect(s.tagName).toBe('FOOTER');
    expect(s.querySelectorAll('a[href^="/studios/"]').length).toBeGreaterThan(40);
    expect(s.textContent).toMatch(/Browse all studio guides/);
  });

  it('Studio goals only point at real guides and keep a clean heading order', () => {
    const slugs = new Set(GUIDE_INDEX.flatMap((c) => c.guides.map((g) => g.slug)));
    STUDIO_GOALS.forEach((g) => g.slugs.forEach((slug) => expect(slugs.has(slug), slug).toBe(true)));
    const s = StudioGoalsSection();
    expect(s.querySelectorAll('h2').length).toBe(1);
    expect(s.querySelectorAll('h3').length).toBe(STUDIO_GOALS.length);
    expect(s.querySelectorAll('a[href^="/studios/"]').length).toBe(STUDIO_GOALS.reduce((n, g) => n + g.slugs.length + g.steps.length, 0) + 1);
    expect(s.querySelector('li > a.group[href="/studios/ai-influencer/"]').textContent).toMatch(/consistent AI influencer/i);
    expect(s.querySelector('li > a.group[href="/studios/ai-influencer/"]').textContent).toMatch(/Watch tour · \d+:\d\d/);
  });

  it('Studio goals show the same outcome details as /outcomes, collapsed in a native <details>', () => {
    const s = StudioGoalsSection();
    const details = s.querySelectorAll('details');
    expect(details.length).toBe(STUDIO_GOALS.length);
    STUDIO_GOALS.forEach((g, i) => {
      const d = details[i];
      expect(d.open).toBe(false);
      for (const text of [...g.steps.map((x) => x.text), ...g.need, ...g.get, ...g.limits]) expect(d.textContent).toContain(text);
      expect(d.querySelector(`a[href="/outcomes/#${g.id}"]`)).toBeTruthy();
    });
    expect(s.querySelector('a[href="/outcomes/"]')).toBeTruthy();
  });

  it('former dead buttons are real in-page links, and engine app links are always visible', () => {
    // FinalCTASection starts a scroll-reveal observer; jsdom has no IntersectionObserver.
    globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    expect(HookSection().querySelector('a[href="#studio-demos"]')).toBeTruthy();
    expect(FinalCTASection().querySelector('a[href="#made-with-smartvideo"]')).toBeTruthy();
    const tags = SixEnginesSection().querySelectorAll('a.engine-app-tag');
    expect(tags.length).toBeGreaterThan(0);
    tags.forEach((a) => expect(a.className).not.toMatch(/opacity-0/));
  });

  it('footer links the real legal pages and no dead /docs, /community shells', () => {
    const hrefs = Array.from(StudioGuidesSection().querySelectorAll('a')).map((a) => a.getAttribute('href'));
    for (const dead of ['/docs', '/community']) expect(hrefs).not.toContain(dead);
    expect(hrefs).toContain('/apps');
    expect(hrefs).toContain('/studios/');
    expect(hrefs).toContain('/privacy/');
    expect(hrefs).toContain('/terms/');
  });
});
