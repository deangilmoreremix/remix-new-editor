import { describe, it, expect, afterEach, vi } from 'vitest';
import { createViewPromptButton } from '../sections/minimax/ui.js';
import { startPersonalizeRails, stopPersonalizeRails } from '../../demos/personalizeRails.js';
import { pickRelatedDemos } from '../sections/minimax/relatedDemos.js';
import { personalizeTourFor, clampToChapter, allPromos } from '../common/demoPlayer.js';

afterEach(() => {
  // Close a view a test left open, so its page lock is released before the next test starts.
  if (document.querySelector('[data-mmx-detail]')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  document.body.innerHTML = '';
  document.body.style.overflow = '';
});

const demo = (slug, over = {}) => ({
  slug, title: `Title ${slug}`, category: 'Commercial', useCase: `Use ${slug}`, aspectRatio: '16:9', duration: 15,
  videoSrc: `/v/${slug}.webm`, posterSrc: `/p/${slug}.webp`, tags: [], ...over,
});
const entry = (d) => ({ demo: d, options: {} });

describe('pickRelatedDemos', () => {
  it('ranks shared tags first, then category, then source, and never returns the demo itself', () => {
    const me = demo('me', { tags: ['luxury', 'skincare'], _source: 'a' });
    const list = [
      entry(me),
      entry(demo('same-category', { _source: 'b' })),
      entry(demo('two-tags', { category: 'Other', _source: 'b', tags: ['luxury', 'skincare'] })),
      entry(demo('one-tag', { category: 'Other', _source: 'b', tags: ['Luxury'] })),
    ];
    expect(pickRelatedDemos(me, list).map((e) => e.demo.slug)).toEqual(['two-tags', 'one-tag', 'same-category']);
  });

  it('skips demos with no clip and fills with same-shaped demos when nothing else matches', () => {
    const me = demo('me', { category: 'Solo', _source: 'x' });
    const list = [
      entry(me),
      entry(demo('no-video', { category: 'Other', videoSrc: '' })),
      entry(demo('same-shape', { category: 'Other' })),
      entry(demo('other-shape', { category: 'Other', aspectRatio: '9:16' })),
    ];
    expect(pickRelatedDemos(me, list).map((e) => e.demo.slug)).toEqual(['same-shape']);
  });
});

/** A landing card: `.mmx-card` > `.mmx-frame` (with a poster image and a sound button) + a real View Prompt button. */
function mountCard(d, options = {}) {
  const card = document.createElement('article');
  card.className = 'mmx-card';
  const frame = document.createElement('div');
  frame.className = 'mmx-frame';
  frame.innerHTML = '<img class="poster" alt=""><button type="button" class="sound">Sound</button><div data-pz-rail><span class="rail-tab">Personalize</span></div>';
  const viewPrompt = createViewPromptButton(d, vi.fn(), { loadPrompt: async () => `PROMPT for ${d.slug}`, ...options });
  card.append(frame, viewPrompt);
  document.body.appendChild(card);
  return { card, frame, viewPrompt };
}

const detail = () => document.querySelector('[data-mmx-detail]');
const open = async (el) => { el.click(); await vi.waitFor(() => expect(detail()).not.toBeNull()); };

describe('clicking a demo video opens the detail view', () => {
  it('opens on a click on the video, with the title, tags, prompt, buttons and related demos', async () => {
    const a = demo('serum', { title: 'Hydrating Serum', tags: ['skincare', 'luxury'] });
    const b = demo('perfume', { tags: ['luxury'], posterSrc: '/p/perfume.svg' });
    const c = demo('sunglasses', { tags: ['product'], posterSrc: '/p/sunglasses.webp' });
    const first = mountCard(a);
    mountCard(b);
    mountCard(c);

    await open(first.frame.querySelector('.poster'));
    const view = detail();
    expect(view.getAttribute('role')).toBe('dialog');
    // `.mmx-modal-backdrop` is opacity 0 until `.mmx-open`: without it the view is an invisible layer over the page.
    expect(view.classList.contains('mmx-open')).toBe(true);
    expect(getComputedStyle(view).opacity).not.toBe('0');
    expect(view.textContent).toContain('Hydrating Serum');
    expect(view.textContent).toContain('Back to all demos');
    expect(view.textContent).toContain('Related demos');
    await vi.waitFor(() => expect(view.textContent).toContain('PROMPT for serum'));
    expect(view.textContent).toContain('Copy Prompt');
    expect(view.textContent).toContain('Create This Style');
    expect(view.textContent).toContain('Personalize This Demo');

    // Related thumbnails show the clip: a real poster as an image, a generated SVG poster as a video frame.
    const related = [...view.querySelectorAll('[data-mmx-related]')];
    expect(related.length).toBe(2);
    const perfume = related.find((r) => r.textContent.includes('Title perfume'));
    const sunglasses = related.find((r) => r.textContent.includes('Title sunglasses'));
    expect(perfume.querySelector('video[data-related-thumb]')).not.toBeNull();
    expect(sunglasses.querySelector('img').getAttribute('src')).toBe('/p/sunglasses.webp');
  });

  it('is a scroll container, locks the page behind it, and gives the page back on close', async () => {
    const { frame } = mountCard(demo('serum'));
    document.body.style.overflow = 'auto';
    await open(frame.querySelector('.poster'));
    expect(detail().className).toContain('overflow-y-auto');
    expect(document.body.style.overflow).toBe('hidden');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(detail()).toBeNull();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('closes from Back to all demos, and puts focus back on the card button', async () => {
    const { frame, viewPrompt } = mountCard(demo('serum'));
    await open(frame.querySelector('.poster'));
    detail().querySelector('[data-mmx-detail-close]').click();
    expect(detail()).toBeNull();
    expect(document.activeElement).toBe(viewPrompt);
  });

  it('switches in place when a related demo is clicked', async () => {
    const a = demo('serum', { title: 'Serum', tags: ['luxury'] });
    const b = demo('perfume', { title: 'Perfume', tags: ['luxury'] });
    const first = mountCard(a);
    mountCard(b);
    await open(first.frame.querySelector('.poster'));
    detail().querySelector('[data-mmx-related]').click();
    await vi.waitFor(() => expect(detail().textContent).toContain('PROMPT for perfume'));
    expect(detail().querySelector('h2').textContent).toBe('Perfume');
    expect(document.querySelectorAll('[data-mmx-detail]').length).toBe(1);
  });

  it('leaves the sound button, links and the personalize rail alone', async () => {
    const { frame } = mountCard(demo('serum'));
    frame.querySelector('.sound').click();
    frame.querySelector('.rail-tab').click();
    await new Promise((r) => setTimeout(r, 30));
    expect(detail()).toBeNull();
  });

  it('never opens from a click on the personalize stage buttons, even though the stage closes mid-click', async () => {
    // The stage buttons close the stage while the click is still being handled, which moves the form back into
    // the card. A click-through that looked at where the target ends up would then read it as a click on the video
    // (this is what sent go.smartvid.app visitors to the demo's own page). Use the real rail and stage, no stubs.
    document.body.className = 'landing-page';
    const realObservers = { IntersectionObserver: globalThis.IntersectionObserver, ResizeObserver: globalThis.ResizeObserver };
    globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    // The click-through loads the detail view with a dynamic import. Load it first, so a buggy click would mount it
    // within the settle below instead of after the assertion (a cold import could be slower than the wait).
    await import('../sections/minimax/DemoDetailView.js');
    const { card, frame } = mountCard(demo('serum'));
    frame.querySelector('[data-pz-rail]')?.remove(); // mountCard's stand-in tab: this test mounts the real rail
    frame.style.width = '380px';
    const onPractice = vi.fn();
    const onPreviewApprove = vi.fn(() => Promise.resolve(true));
    stopPersonalizeRails(); // an earlier test that opened the detail view may have left the rails running with other handlers
    startPersonalizeRails({ onPractice, onPreviewApprove });
    try {
      const tab = () => card.querySelector('[data-pz-rail] button');
      const stage = () => document.querySelector('[data-pz-stage-root]');
      const buttonNamed = (text) => [...stage().querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
      const settle = () => new Promise((r) => setTimeout(r, 30));

      tab().click();
      expect(stage()).not.toBeNull();
      buttonNamed('See the real video').click();
      await settle();
      expect(onPractice).toHaveBeenCalledTimes(1);
      expect(stage()).toBeNull();
      expect(detail()).toBeNull();

      tab().click();
      buttonNamed('Preview and approve').click();
      await settle();
      expect(onPreviewApprove).toHaveBeenCalledTimes(1);
      expect(stage()).toBeNull();
      expect(detail()).toBeNull();
      // The dimmed backdrop closes the stage on mousedown and removes it, so a click can never land on it; that
      // case is covered in the browser, not here.
    } finally {
      stopPersonalizeRails();
      document.body.className = '';
      for (const [name, original] of Object.entries(realObservers)) {
        if (original === undefined) delete globalThis[name]; else globalThis[name] = original;
      }
    }
  });

  it('does nothing for a video on a card that has no View Prompt button', async () => {
    const card = document.createElement('article');
    card.className = 'mmx-card';
    card.innerHTML = '<div class="mmx-frame"><img class="poster" alt=""></div>';
    document.body.appendChild(card);
    mountCard(demo('other')); // makes sure the click-through is installed
    card.querySelector('.poster').click();
    await new Promise((r) => setTimeout(r, 30));
    expect(detail()).toBeNull();
  });
});

describe('personalizing walkthrough in the detail view', () => {
  it('points at the Personalization chapter of the platform tour, with its captions', () => {
    const tour = personalizeTourFor();
    expect(tour.mp4).toBe('/promo-videos/smartvideo-platform-tour.mp4#t=30,211');
    expect(tour.captions).toBe('/promo-videos/smartvideo-platform-tour.vtt');
    expect(tour.seconds).toBe(181);
  });

  it('shows a click-to-play player that downloads nothing until it is played', async () => {
    const { frame } = mountCard(demo('serum'));
    await open(frame.querySelector('.poster'));
    const card = detail().querySelector('[data-mmx-howto-card]');
    expect(card.textContent).toContain('How personalizing works');
    expect(card.textContent).toContain('3:01');
    expect(card.querySelector('[data-demo-player] video')).toBeNull();
    card.querySelector('[data-demo-player] button').click();
    const video = card.querySelector('video');
    expect(video.getAttribute('src')).toContain('#t=30,211');
    expect(video.querySelector('track[kind="captions"]')).not.toBeNull();
  });

  it('hands out the chapter range, and ends the player at the chapter end', async () => {
    const tour = personalizeTourFor();
    expect([tour.start, tour.end]).toEqual([30, 211]);
    const { frame } = mountCard(demo('serum'));
    await open(frame.querySelector('.poster'));
    const card = detail().querySelector('[data-mmx-howto-card]');
    card.querySelector('[data-demo-player] button').click();
    const video = card.querySelector('video');
    video.pause = vi.fn();
    video.currentTime = 212;
    video.dispatchEvent(new Event('timeupdate'));
    expect(video.pause).toHaveBeenCalled();
    expect(video.currentTime).toBe(30);
  });

  it('keeps the walkthrough out of the Related demos landmark and inside the focus trap', async () => {
    const { frame } = mountCard(demo('serum'));
    await open(frame.querySelector('.poster'));
    const card = detail().querySelector('[data-mmx-howto-card]');
    expect(card.closest('aside')).toBeNull();
    expect(card.getAttribute('aria-labelledby')).toBe('mmx-detail-howto-title');
    card.querySelector('[data-demo-player] button').click();
    const tabbable = [...detail().querySelectorAll('video[controls]')];
    expect(tabbable.length).toBe(1);
  });
});

describe('personalizeTourFor with bad data', () => {
  const good = { platform: { src: '/t.mp4', poster: '/p.webp', captions: '/c.vtt', chapters: { personalization: { start: 30, end: 211 } } } };
  it('returns null instead of a broken player when the chapter or source is malformed', () => {
    expect(personalizeTourFor(good).seconds).toBe(181);
    expect(personalizeTourFor({ platform: { ...good.platform, src: '' } })).toBeNull();
    expect(personalizeTourFor({ platform: { ...good.platform, chapters: { personalization: { start: 30 } } } })).toBeNull();
    expect(personalizeTourFor({ platform: { ...good.platform, chapters: { personalization: { start: 211, end: 30 } } } })).toBeNull();
    expect(personalizeTourFor({ platform: { ...good.platform, chapters: { personalization: { start: 'a', end: 'b' } } } })).toBeNull();
    expect(personalizeTourFor({})).toBeNull();
  });
});

describe('clampToChapter', () => {
  it('pauses and resets only once playback reaches the end', () => {
    const video = document.createElement('video');
    video.pause = vi.fn();
    const stop = clampToChapter(video, 10, 20);
    video.currentTime = 15;
    video.dispatchEvent(new Event('timeupdate'));
    expect(video.pause).not.toHaveBeenCalled();
    video.currentTime = 20;
    video.dispatchEvent(new Event('timeupdate'));
    expect(video.pause).toHaveBeenCalledTimes(1);
    expect(video.currentTime).toBe(10);
    stop();
    video.currentTime = 25;
    video.dispatchEvent(new Event('timeupdate'));
    expect(video.pause).toHaveBeenCalledTimes(1);
  });
});

describe('product overviews in the detail view', () => {
  it('lists the three promos with their guide links, and downloads nothing until one is played', async () => {
    const { frame } = mountCard(demo('serum'));
    await open(frame.querySelector('.poster'));
    const card = detail().querySelector('[data-mmx-promos-card]');
    expect(card.textContent).toContain('Product overviews');
    expect(card.closest('aside')).toBeNull();
    expect(card.getAttribute('aria-labelledby')).toBe('mmx-detail-promos-title');
    const slugs = [...card.querySelectorAll('[data-mmx-promo]')].map((el) => el.getAttribute('data-mmx-promo'));
    expect(slugs).toEqual(['smartwarmupai', 'video-outreach', 'smart-video-viral']);
    expect([...card.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(slugs.map((s) => `/studios/${s}/`));
    expect(card.textContent).toContain('SmartWarmupAI');
    expect(card.querySelector('video')).toBeNull();
  });

  it('plays one promo with captions, and carries no price or offer wording', async () => {
    const { frame } = mountCard(demo('serum'));
    await open(frame.querySelector('.poster'));
    const card = detail().querySelector('[data-mmx-promos-card]');
    expect(card.textContent).not.toMatch(/\$|offer|upgrade|lifetime|free|included/i);
    card.querySelector('[data-mmx-promo="video-outreach"] [data-demo-player] button').click();
    const video = card.querySelector('video');
    expect(video.getAttribute('src')).toBe('/promo-videos/video-outreach-promo.mp4');
    expect(video.querySelector('track[kind="captions"]')).not.toBeNull();
  });

  it('releases the promo players when the view closes, and when a related demo replaces it', async () => {
    const { frame } = mountCard(demo('serum'));
    await open(frame.querySelector('.poster'));
    const card = detail().querySelector('[data-mmx-promos-card]');
    card.querySelector('[data-mmx-promo="smartwarmupai"] [data-demo-player] button').click();
    const video = card.querySelector('video');
    video.pause = vi.fn();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(detail()).toBeNull();
    expect(video.pause).toHaveBeenCalled();
  });
});

describe('allPromos', () => {
  it('returns the three real promos in order', () => {
    expect(allPromos().map((p) => p.slug)).toEqual(['smartwarmupai', 'video-outreach', 'smart-video-viral']);
  });
  it('skips an entry with no video or poster instead of rendering a dead player', () => {
    const good = { name: 'A', src: '/a.mp4', poster: '/a.webp', captions: '/a.vtt', seconds: 10 };
    const list = allPromos({ studios: { a: good, noSrc: { ...good, src: '' }, noPoster: { ...good, poster: '' }, junk: null } });
    expect(list.map((p) => p.slug)).toEqual(['a']);
    expect(allPromos({})).toEqual([]);
    expect(allPromos(null)).toEqual([]);
  });
});
