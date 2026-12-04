// "Personalized for every business" — 32 before/after reels.
//
// Each reel shows a template-library demo clip, then the same clip rebuilt around one
// sample business (logo, colours, offer, captions, end screen). The first cards show at
// once, the rest on request. Playback is hover (desktop) / tap (mobile) and the shared
// governor in minimax/mediaFrame.js caps how many videos play together.

import reels from '../../../data/personalizedReels.json';
import { createMediaFrame, cleanupFrames, revealOnScroll } from './minimax/mediaFrame.js';
import { injectMinimaxStyles, sectionHeading, escapeHtml } from './minimax/ui.js';

const INITIAL = 9;

function createReelCard(reel) {
  const card = document.createElement('article');
  card.className =
    'mmx-card mmx-reveal group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]';
  card.setAttribute('data-reel', reel.id);

  const media = document.createElement('div');
  media.className = 'relative';
  const frame = createMediaFrame(
    { slug: reel.id, title: reel.business, videoSrc: reel.video, posterSrc: reel.poster },
    {
      mode: 'hover',
      ratio: 16 / 9,
      className: 'w-full',
      noPersonalize: true, // these reels are already the before/after
      ariaLabel: `Demo clip "${reel.demoClip}", then the same clip personalized for ${reel.business}`,
    },
  );
  media.appendChild(frame);
  card.appendChild(media);

  const features = (reel.features || [])
    .map(
      (f) =>
        `<li class="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/70">${escapeHtml(f)}</li>`,
    )
    .join('');

  const body = document.createElement('div');
  body.className = 'flex flex-1 flex-col p-5';
  body.innerHTML = `
    <div class="flex items-baseline justify-between gap-3">
      <h3 class="text-base font-bold text-white">${escapeHtml(reel.business)}</h3>
      <span class="shrink-0 text-xs text-white/40">AI demo</span>
    </div>
    <p class="mt-1 text-sm text-white/55">${escapeHtml(reel.headline)}</p>
    <ul class="mt-4 flex flex-wrap gap-1.5" aria-label="Personalization features in this video">${features}</ul>
  `;
  card.appendChild(body);
  return card;
}

export function PersonalizedReelsSection() {
  injectMinimaxStyles();

  const section = document.createElement('section');
  section.id = 'personalized-for-every-business';
  section.className = 'relative overflow-hidden border-y border-white/10 bg-[#030303] py-20 md:py-28';
  section.setAttribute('aria-labelledby', 'personalized-reels-heading');
  section.setAttribute('data-testid', 'personalized-reels');

  section.innerHTML = `
    <div class="container mx-auto max-w-7xl px-5 sm:px-6">
      ${sectionHeading({
        title: 'One demo. Every business made the star.',
        subtitle:
          'Each clip starts as a demo from our template library. SmartVideo then rebuilds it around one business: their logo, photos, colours, offer and contact details, with animated designs, opening and closing scenes, colour looks and captions. Watch the comparison, then the full personalized video.',
        id: 'personalized-reels-heading',
      })}
      <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-reels-grid></div>
      <div class="mt-10 text-center" data-reels-more></div>
      <p class="mt-8 text-center text-sm text-white/40">Businesses shown are samples.</p>
    </div>
  `;

  const grid = section.querySelector('[data-reels-grid]');
  const moreHost = section.querySelector('[data-reels-more]');
  let showAll = false;
  let disposeReveal = () => {};

  function render() {
    disposeReveal();
    cleanupFrames(grid);
    grid.replaceChildren();
    const list = showAll ? reels : reels.slice(0, INITIAL);
    const fragment = document.createDocumentFragment();
    list.forEach((reel) => fragment.appendChild(createReelCard(reel)));
    grid.appendChild(fragment);
    disposeReveal = revealOnScroll(grid.querySelectorAll('.mmx-reveal'), { stagger: 45 });
  }

  if (reels.length > INITIAL) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className =
      'btn-enhanced rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';
    button.textContent = `Show all ${reels.length} personalized videos`;
    button.addEventListener('click', () => {
      showAll = true;
      button.remove();
      render();
    });
    moreHost.appendChild(button);
  }

  render();

  section.cleanup = () => {
    disposeReveal();
    cleanupFrames(section);
  };

  return section;
}

export default PersonalizedReelsSection;
