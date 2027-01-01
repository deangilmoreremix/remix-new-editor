// Studio Demos: captioned tour videos for every studio.
// Sits right after the apps grid, when the visitor has just seen the list of apps.
// One featured player plus a tabbed picker (Featured, All, then one tab per category).
// A tour only downloads when its play button is clicked.
import GUIDE_INDEX from '../../../data/studioGuideIndex.json';
import { createDemoPlayer, tourFor, reelFor, promoFor, formatDuration } from '../common/demoPlayer.js';
import { attachClipPreviews, startClip, stopClip } from '../common/clipPreview.js';
import { isShowable, qualityRank, OK_RANK } from '../common/demoQuality.js';
import { onAnchorClick } from '../common/scrollToSection.js';
import { upgradeProductFor, openUpgradePricing, upgradePriceSummary, watchUpgradeExit } from '../common/upgradePricing.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Headline studios, shown on the first tab, in this order. Only studios whose best video was reviewed as ok or
// better are featured (src/data/demoVideoQuality.json); the others are replaced from FEATURED_BACKUP, in order.
const FEATURED = [
  'video-studio', 'image-studio', 'cinema-studio', 'director',
  'character-studio', 'avatar-studio', 'lip-sync-studio', 'ai-vfx-studio',
  'edit-studio', 'storyboard-studio', 'brand-studio', 'timeline-editor',
];
const FEATURED_BACKUP = ['product-shot-studio', 'templates', 'explore', 'smartagentsdr', 'zack-d-studio', 'text-to-image'];
const FEATURED_COUNT = FEATURED.length;

/** The video that plays first: the reel unless the tour was reviewed as better. */
function bestMode(slug, reel, tour) {
  if (reel && tour) return qualityRank(slug, 'reel') >= qualityRank(slug, 'tour') ? 'reel' : 'tour';
  return reel ? 'reel' : 'tour';
}

/** Every studio with something watchable, plus the tabs that group them. */
function buildTabs() {
  const bySlug = new Map();
  const categories = [];
  for (const c of GUIDE_INDEX) {
    const items = [];
    for (const g of c.guides) {
      if (!tourFor(g.slug)) continue;
      // A video reviewed as broken is left out; a studio with nothing else to show drops out of the picker
      // (it keeps its guide page).
      const tour = isShowable(g.slug, 'tour') ? tourFor(g.slug) : null;
      const reel = isShowable(g.slug, 'reel') ? reelFor(g.slug) : null;
      if (!tour && !reel) continue;
      const best = bestMode(g.slug, reel, tour);
      const rank = Math.max(reel ? qualityRank(g.slug, 'reel') : 0, tour ? qualityRank(g.slug, 'tour') : 0);
      const entry = { guide: g, tour, reel, promo: promoFor(g.slug), best, rank };
      bySlug.set(g.slug, entry);
      items.push(entry);
    }
    if (items.length) categories.push({ key: c.id, label: c.title, items });
  }
  const featured = [];
  for (const slug of [...FEATURED, ...FEATURED_BACKUP]) {
    const entry = bySlug.get(slug);
    if (entry && entry.rank >= OK_RANK && !featured.includes(entry) && featured.length < FEATURED_COUNT) featured.push(entry);
  }
  const all = categories.flatMap((c) => c.items);
  const tabs = [];
  if (featured.length) tabs.push({ key: 'featured', label: 'Featured', items: featured });
  tabs.push({ key: 'all', label: 'All', items: all });
  tabs.push(...categories);
  return { tabs, all };
}

export function StudioDemosSection() {
  const { tabs, all } = buildTabs();
  const guideTotal = GUIDE_INDEX.reduce((n, c) => n + c.guides.length, 0);

  const section = document.createElement('section');
  section.id = 'studio-demos';
  section.className = 'relative py-20 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'studio-demos-heading');
  section.setAttribute('data-testid', 'studio-demos-section');

  if (!all.length) return section;

  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="text-center mb-10">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Studio demos</span>
        <h2 id="studio-demos-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Watch each studio <span class="text-cyan-400 italic">in action.</span>
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          ${all.length} captioned walkthroughs of the real studios, control by control. Pick one to watch.
        </p>
      </div>

      <div class="max-w-4xl mx-auto">
        <div data-demo-stage></div>
        <div data-demo-mode class="mt-4 flex gap-2" role="group" aria-label="Video type" hidden>
          <button type="button" data-demo-mode-btn="reel" aria-pressed="true" class="px-4 py-1.5 rounded-full text-sm font-medium text-gray-300">Step-by-step reel</button>
          <button type="button" data-demo-mode-btn="tour" aria-pressed="false" class="px-4 py-1.5 rounded-full text-sm font-medium text-gray-300">Narrated tour</button>
          <button type="button" data-demo-mode-btn="promo" aria-pressed="false" hidden class="px-4 py-1.5 rounded-full text-sm font-medium text-gray-300">Promo video</button>
        </div>
        <div data-demo-upgrade-card hidden class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/30 bg-gradient-to-r from-cyan-400/10 to-purple-500/10 p-4">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-[0.25em] text-cyan-300">Upgrade</p>
            <p data-demo-upgrade-name class="text-lg font-black text-white"></p>
            <p data-demo-upgrade-price class="text-sm text-white/70"></p>
          </div>
          <button type="button" data-demo-upgrade-cta class="rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 px-5 py-2 text-sm font-bold text-black hover:opacity-90">See every feature and buy</button>
        </div>
        <div class="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2" aria-live="polite">
          <div>
            <h3 data-demo-name class="text-xl font-bold text-white"></h3>
            <p data-demo-desc class="text-sm text-gray-400 mt-1"></p>
          </div>
          <span class="flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <button type="button" data-demo-upgrade hidden class="text-sm font-bold rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 text-black px-4 py-1.5 whitespace-nowrap hover:opacity-90">Upgrade: see pricing</button>
            <a data-demo-features href="#timeline-editor-demos" hidden class="text-sm font-semibold text-cyan-300 hover:text-cyan-200 whitespace-nowrap">See all feature demos →</a>
            <a data-demo-guide href="#" class="text-sm font-semibold text-cyan-300 hover:text-cyan-200 whitespace-nowrap">Read the full guide →</a>
          </span>
        </div>
      </div>

      <div class="mt-8">
        <div class="flex flex-wrap justify-center gap-2 mb-6" role="group" aria-label="Studio demo categories" data-demo-tabs>
          ${tabs.map((t) => `<button type="button" data-demo-tab="${esc(t.key)}" aria-pressed="false" class="px-4 py-2 rounded-full text-sm font-medium text-gray-300">${esc(t.label)} <span class="text-gray-500">${t.items.length}</span></button>`).join('')}
        </div>
        <ul class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3" data-demo-picker></ul>
      </div>

      <div class="text-center mt-10">
        <a href="/studios/" class="inline-flex items-center gap-2 text-cyan-300 font-semibold hover:text-cyan-200 transition-colors">Browse all ${guideTotal} studio guides →</a>
      </div>
    </div>`;

  const stage = section.querySelector('[data-demo-stage]');
  const nameEl = section.querySelector('[data-demo-name]');
  const descEl = section.querySelector('[data-demo-desc]');
  const guideEl = section.querySelector('[data-demo-guide]');
  // The Timeline Editor also has one demo clip per feature (the Timeline Editor section below): link to it from its tile.
  const featuresEl = section.querySelector('[data-demo-features]');
  featuresEl.addEventListener('click', onAnchorClick('timeline-editor-demos'));
  const upgradeEl = section.querySelector('[data-demo-upgrade]');
  upgradeEl.addEventListener('click', () => openUpgradePricing(currentSlug));
  const upgradeCard = section.querySelector('[data-demo-upgrade-card]');
  section.querySelector('[data-demo-upgrade-cta]').addEventListener('click', () => openUpgradePricing(currentSlug));
  const picker = section.querySelector('[data-demo-picker]');
  const tabButtons = Array.from(section.querySelectorAll('[data-demo-tab]'));
  const modeBox = section.querySelector('[data-demo-mode]');
  const modeButtons = Array.from(section.querySelectorAll('[data-demo-mode-btn]'));
  let current = null;
  let currentSlug = null;
  // The video type the visitor picked, if any; until then each studio plays its better video first (reel, then tour).
  let userMode = null;

  const markSelected = () => {
    picker.querySelectorAll('[data-demo-slug]').forEach((b) => {
      const on = b.getAttribute('data-demo-slug') === currentSlug;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('ring-2', on);
      b.classList.toggle('ring-cyan-400', on);
      if (on) startClip(b); else stopClip(b);
    });
  };

  const select = (slug) => {
    const entry = all.find((s) => s.guide.slug === slug);
    if (!entry) return;
    const { guide, tour, reel, promo } = entry;
    if (current) current.stop();
    currentSlug = slug;
    // The modes this studio offers. A studio without the chosen mode falls back to reel, then tour.
    const available = { reel: Boolean(reel), tour: Boolean(tour), promo: Boolean(promo) };
    const shown = userMode && available[userMode] ? userMode : entry.best;
    const media = shown === 'promo' ? promo : shown === 'reel' ? reel : tour;
    current = createDemoPlayer({
      label: shown === 'promo' ? `${promo.name} promo video` : shown === 'reel' ? `${guide.name} step-by-step reel` : `${guide.name} tour`,
      poster: media.poster,
      fallbackPoster: guide.thumbnail,
      src: media.mp4,
      captions: media.captions, // the reel has none; tour and promo do
      className: 'rounded-2xl border border-white/10 shadow-2xl shadow-cyan-400/10',
    });
    stage.replaceChildren(current);
    modeBox.hidden = Object.values(available).filter(Boolean).length < 2;
    modeButtons.forEach((b) => {
      const key = b.getAttribute('data-demo-mode-btn');
      b.hidden = !available[key];
      const on = key === shown;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('ring-2', on);
      b.classList.toggle('ring-cyan-400', on);
    });
    nameEl.textContent = `${guide.name} · ${formatDuration(media.seconds)}`;
    descEl.textContent = guide.shortDescription || '';
    guideEl.href = `/studios/${guide.slug}/`;
    featuresEl.hidden = guide.slug !== 'timeline-editor';
    const up = upgradeProductFor(guide.slug);
    upgradeEl.hidden = !up;
    upgradeCard.hidden = !up;
    if (up) {
      section.querySelector('[data-demo-upgrade-name]').textContent = up.name;
      section.querySelector('[data-demo-upgrade-price]').textContent = upgradePriceSummary(up);
    }
    markSelected();
  };

  const showTab = (key) => {
    const tab = tabs.find((t) => t.key === key);
    if (!tab) return;
    tabButtons.forEach((b) => {
      const on = b.getAttribute('data-demo-tab') === key;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('ring-2', on);
      b.classList.toggle('ring-cyan-400', on);
    });
    picker.innerHTML = tab.items.map(({ guide, tour, reel, best }) => `
      <li>
        <button type="button" data-demo-slug="${esc(guide.slug)}" aria-pressed="false"
          class="demo-pick group w-full text-left rounded-xl border border-white/10 bg-white/5 overflow-hidden hover:border-cyan-400/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          <span class="relative block aspect-video bg-black">
            <img src="${esc(guide.thumbnail)}" alt="" loading="lazy" decoding="async" class="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity">
            <span data-clip-frame class="absolute inset-0 block"></span>
            <span class="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white">${formatDuration((best === 'reel' ? reel : tour).seconds)}</span>
          </span>
          <span class="block px-3 py-2 text-sm font-semibold text-gray-200 group-hover:text-white">${esc(guide.name)}${upgradeProductFor(guide.slug) ? ' <span class="ml-1 rounded-full bg-cyan-400/15 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-cyan-200">Upgrade</span>' : ''}</span>
        </button>
      </li>`).join('');
    markSelected();
  };

  modeButtons.forEach((b) => b.addEventListener('click', () => {
    userMode = b.getAttribute('data-demo-mode-btn');
    if (currentSlug) select(currentSlug);
  }));
  tabButtons.forEach((b) => b.addEventListener('click', () => showTab(b.getAttribute('data-demo-tab'))));
  picker.addEventListener('click', (e) => {
    const b = e.target.closest('[data-demo-slug]');
    if (b) select(b.getAttribute('data-demo-slug'));
  });

  attachClipPreviews(picker, (tile) => tile.getAttribute('data-demo-slug') === currentSlug);

  showTab(tabs[0].key);
  select(tabs[0].items[0].guide.slug);

  // Deep links: the header's "All studios" menu points at #studio-demos-<guide slug>. The section is lazy,
  // so it also reads the hash when it is first built; later picks arrive as a hashchange or a studio-demos:select event.
  const slugFromHash = () => (/^#studio-demos-([a-z0-9-]+)$/.exec(window.location.hash) || [])[1];
  const openSlug = (slug) => {
    if (!slug || !all.some((s) => s.guide.slug === slug)) return;
    showTab('all');
    select(slug);
  };
  const onHash = () => openSlug(slugFromHash());
  const onSelect = (e) => openSlug(e.detail && e.detail.slug);
  openSlug(slugFromHash());
  window.addEventListener('hashchange', onHash);
  window.addEventListener('studio-demos:select', onSelect);

  const stopExitWatch = watchUpgradeExit(() => currentSlug);

  section.cleanup = () => {
    stopExitWatch();
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('studio-demos:select', onSelect);
    if (current) current.stop();
    picker.querySelectorAll('[data-demo-slug]').forEach(stopClip);
  };
  return section;
}

export default StudioDemosSection;
