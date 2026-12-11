// Product overviews: one short video each for SmartWarmupAI, Video Outreach and Viral Video.
// Click-to-play (nothing downloads until a visitor presses play), same player as Product Demo.
import { createDemoPlayer, formatDuration } from '../common/demoPlayer.js';
import PROMOS from '../../../data/promoVideos.json';

const BLURBS = {
  smartwarmupai: 'Warm up mailboxes, run multi-step campaigns and track every reply, so your personalized videos land in the inbox.',
  'video-outreach': 'Record once and greet every contact by name, with cloned voice, lip-sync and a personal landing page for each.',
  'smart-video-viral': 'Start from the AI videos already going viral: search, preview the prompt, copy it or create the style.',
};

export function PromoVideosSection() {
  const section = document.createElement('section');
  section.id = 'promo-videos';
  section.className = 'relative py-20 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'promo-videos-heading');
  section.setAttribute('data-testid', 'promo-videos-section');

  section.innerHTML = `
    <div class="container mx-auto max-w-6xl">
      <div class="text-center mb-12">
        <span class="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400 border border-cyan-400/30 bg-cyan-400/[0.08] rounded-full px-4 py-1.5 mb-5">Product overviews</span>
        <h2 id="promo-videos-heading" class="text-3xl md:text-4xl lg:text-5xl font-black text-white mb-4">
          Three ways to <span class="text-cyan-400 italic">send video at scale.</span>
        </h2>
        <p class="text-lg text-gray-300 max-w-3xl mx-auto">Short looks at SmartWarmupAI, Video Outreach and Viral Video, captured from the real apps.</p>
      </div>
      <div class="grid gap-8 md:grid-cols-3" data-promo-grid></div>
    </div>`;

  const grid = section.querySelector('[data-promo-grid]');
  const players = [];
  for (const [slug, p] of Object.entries(PROMOS.studios)) {
    const card = document.createElement('article');
    card.setAttribute('data-promo', slug);
    card.className = 'flex flex-col gap-4';
    const player = createDemoPlayer({
      label: `${p.name} promo video`,
      poster: p.poster,
      src: p.src,
      captions: p.captions,
      className: 'rounded-2xl border border-cyan-400/20 shadow-xl shadow-cyan-400/10',
    });
    players.push(player);
    card.appendChild(player);
    const h = document.createElement('h3');
    h.className = 'text-xl font-bold text-white';
    h.textContent = `${p.name} · ${formatDuration(p.seconds)}`;
    const para = document.createElement('p');
    para.className = 'text-gray-300';
    para.textContent = BLURBS[slug] || '';
    const link = document.createElement('a');
    link.href = `/studios/${slug}/`;
    link.className = 'text-cyan-300 font-semibold hover:text-cyan-200 transition-colors';
    link.textContent = 'See the full guide →';
    card.append(h, para, link);
    grid.appendChild(card);
  }

  section.cleanup = () => players.forEach((pl) => pl.stop());
  return section;
}

export default PromoVideosSection;
