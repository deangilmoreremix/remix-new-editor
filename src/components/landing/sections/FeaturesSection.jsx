// Features Section: the "60+ AI Features" headline over the studio feature-guide grid.
//
// Every entry links to its /studios/<slug>/ guide page. Data is the small generated index
// (scripts/build-studio-guides.mjs --index-only), not the full guide content.
// Mounted directly by LandingPage (not lazy) so the guide links are in the page from the
// start, for crawlers.
import GUIDE_INDEX from '../../../data/studioGuideIndex.json';
import { tourFor, formatDuration } from '../common/demoPlayer.js';
import { onAnchorClick } from '../common/scrollToSection.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// One accent per guide category. Full class names so Tailwind can see them.
const THEMES = {
  Image: { icon: '🖼️', card: 'from-cyan-500/10 to-cyan-400/[0.03] border-cyan-400/25 hover:border-cyan-400/50', chip: 'from-cyan-500 to-cyan-400', text: 'group-hover:text-cyan-300' },
  Video: { icon: '🎬', card: 'from-emerald-500/10 to-emerald-400/[0.03] border-emerald-400/25 hover:border-emerald-400/50', chip: 'from-emerald-500 to-emerald-400', text: 'group-hover:text-emerald-300' },
  Generate: { icon: '⚡', card: 'from-purple-500/10 to-purple-400/[0.03] border-purple-400/25 hover:border-purple-400/50', chip: 'from-purple-500 to-purple-400', text: 'group-hover:text-purple-300' },
  Brand: { icon: '🏷️', card: 'from-pink-500/10 to-pink-400/[0.03] border-pink-400/25 hover:border-pink-400/50', chip: 'from-pink-500 to-pink-400', text: 'group-hover:text-pink-300' },
  Agents: { icon: '🤖', card: 'from-yellow-500/10 to-yellow-400/[0.03] border-yellow-400/25 hover:border-yellow-400/50', chip: 'from-yellow-500 to-yellow-400', text: 'group-hover:text-yellow-300' },
  Home: { icon: '🧭', card: 'from-indigo-500/10 to-indigo-400/[0.03] border-indigo-400/25 hover:border-indigo-400/50', chip: 'from-indigo-500 to-indigo-400', text: 'group-hover:text-indigo-300' },
  'My Work': { icon: '📁', card: 'from-orange-500/10 to-orange-400/[0.03] border-orange-400/25 hover:border-orange-400/50', chip: 'from-orange-500 to-orange-400', text: 'group-hover:text-orange-300' }
};
const FALLBACK_THEME = THEMES.Image;

function studioRow(g, theme) {
  const tour = tourFor(g.slug);
  return `
    <li>
      <a href="/studios/${esc(g.slug)}/" class="group flex items-center justify-between gap-3 rounded-lg px-3 py-2 -mx-3 text-gray-200 hover:bg-white/[0.06] transition-colors">
        <span class="font-medium text-sm ${theme.text} transition-colors">${esc(g.name)}</span>
        <span class="flex items-center gap-2 whitespace-nowrap text-xs text-gray-500">
          <span>${g.features} features</span>
          ${tour ? `<span class="inline-flex items-center gap-1 rounded-full bg-cyan-400/10 text-cyan-300 px-2 py-0.5" title="Video tour"><span aria-hidden="true">▶</span>${formatDuration(tour.seconds)}</span>` : ''}
        </span>
      </a>
    </li>`;
}

function categoryCard(c) {
  const theme = THEMES[c.id] || FALLBACK_THEME;
  const featureCount = c.guides.reduce((n, g) => n + g.features, 0);
  return `
    <article class="fg-card feature-category mb-6 break-inside-avoid rounded-2xl border bg-gradient-to-br ${theme.card} p-6 transition-colors duration-300" data-category="${esc(c.id)}">
      <header class="flex items-start gap-4 mb-4">
        <div class="w-11 h-11 shrink-0 bg-gradient-to-br ${theme.chip} rounded-xl flex items-center justify-center shadow-lg text-xl" aria-hidden="true">${theme.icon}</div>
        <div class="min-w-0">
          <h3 class="text-lg font-bold text-white leading-tight">${esc(c.title)}</h3>
          <p class="text-xs text-gray-400 mt-1">${c.guides.length} guides · ${featureCount} features</p>
        </div>
      </header>
      <p class="text-sm text-gray-300 mb-3">${esc(c.blurb)}</p>
      <ul class="divide-y divide-white/5">
        ${c.guides.map((g) => studioRow(g, theme)).join('')}
      </ul>
    </article>`;
}

export function FeaturesSection() {
  const guides = GUIDE_INDEX.reduce((n, c) => n + c.guides.length, 0);
  const features = GUIDE_INDEX.reduce((n, c) => n + c.guides.reduce((m, g) => m + g.features, 0), 0);
  const tours = GUIDE_INDEX.reduce((n, c) => n + c.guides.filter((g) => tourFor(g.slug)).length, 0);

  const section = document.createElement('section');
  section.className = 'py-20 px-4 bg-[#020205]';
  section.id = 'studio-guides';
  section.setAttribute('aria-labelledby', 'features-heading');
  section.setAttribute('data-testid', 'studio-guides-section');

  section.innerHTML = `
    <div class="container mx-auto max-w-7xl">
      <div class="text-center mb-10">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Feature guides</span>
        <h2 id="features-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          <span class="text-cyan-400 italic">60+ AI Features</span> Designed To Help You Create, Edit, Automate, Package & Sell AI Video Services
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">
          Every feature is designed to help you produce professional-quality content faster, scale your creative output, and build a sustainable AI video agency business.
        </p>
      </div>

      <dl class="grid grid-cols-3 gap-3 max-w-2xl mx-auto mb-12 text-center">
        <div class="rounded-xl border border-white/10 bg-white/[0.03] py-4 px-2">
          <dd class="text-2xl md:text-3xl font-black text-cyan-400">${guides}</dd>
          <dt class="text-xs md:text-sm text-gray-400">feature guides</dt>
        </div>
        <div class="rounded-xl border border-white/10 bg-white/[0.03] py-4 px-2">
          <dd class="text-2xl md:text-3xl font-black text-cyan-400">${features}</dd>
          <dt class="text-xs md:text-sm text-gray-400">features, explained</dt>
        </div>
        <div class="rounded-xl border border-white/10 bg-white/[0.03] py-4 px-2">
          <dd class="text-2xl md:text-3xl font-black text-cyan-400">${tours}</dd>
          <dt class="text-xs md:text-sm text-gray-400">video tours</dt>
        </div>
      </dl>

      <div id="features-grid" class="columns-1 md:columns-2 lg:columns-3 gap-6">
        ${GUIDE_INDEX.map(categoryCard).join('')}
      </div>

      <div class="flex flex-col sm:flex-row items-center justify-center gap-4 mt-6">
        <a href="/studios/" class="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-cyan-400 to-cyan-300 text-[#020205] font-bold text-lg rounded-lg hover:from-cyan-300 hover:to-cyan-200 transition-all duration-300 shadow-2xl shadow-cyan-400/30 hover:shadow-cyan-300/50">Browse all ${guides} guides →</a>
        <button type="button" class="px-8 py-4 border border-cyan-400/40 text-cyan-300 font-bold text-lg rounded-lg hover:bg-cyan-400/10 transition-colors">Unlock The 60+ AI Creative Tools →</button>
      </div>
      <p class="text-center mt-5"><a href="#timeline-editor-demos" data-te-link class="text-sm text-cyan-300 underline decoration-cyan-400/40 underline-offset-2 hover:text-white" title="Watch the Timeline Editor feature demos">Watch the Timeline Editor feature demos ↓</a></p>
    </div>

    <style>
      /* Cards are visible by default. Only when the reveal is armed (JS + no reduced-motion)
         do they start hidden, and every path below removes that class again. */
      .fg-card.fg-pending { opacity: 0; transform: translateY(16px); }
      .fg-card { transition: opacity .6s ease-out, transform .6s ease-out, border-color .3s; }
    </style>
  `;

  // Reveal each card as it scrolls into view. Cards are visible by default: they only start hidden (fg-pending) once this
  // has armed, and every path below removes it again. The section is not in the document yet when this factory returns, so
  // wait a tick; show everything at once for reduced motion or no observer.
  setTimeout(() => {
    if (!section.isConnected) return;
    const cards = Array.from(section.querySelectorAll('.feature-category'));
    const reveal = (el) => { el.classList.remove('fg-pending'); el.classList.add('animate-in', 'visible'); };
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') { cards.forEach(reveal); return; }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.05 });
    cards.forEach((card) => { card.classList.add('fg-pending'); observer.observe(card); });
  }, 100);

  // The Timeline Editor link scrolls to the Timeline Editor feature demos (a lazy section, see scrollToSection.js).
  const goDemos = onAnchorClick('timeline-editor-demos');
  section.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('[data-te-link]'); if (a) goDemos(e); });

  return section;
}

export default FeaturesSection;
