// "Personalized for every business" — before/after reels.
//
// Each reel shows a template-library demo clip, then the same clip rebuilt around one
// sample business (logo, colours, offer, captions that follow a voiceover, end screen).
// Two toggles: sample businesses or by industry, and the video shape (16:9, 9:16, 1:1,
// 4:5). The first cards show at once, the rest on request. Playback is hover (desktop) /
// tap (mobile), each card has a speaker button for sound, and the shared governor in
// minimax/mediaFrame.js caps how many videos play together.
//
// Ported from the OpenHiggsBolt landing page (components/landing/PersonalizedReelsGallery.tsx).

import reels from '../../../data/personalizedReels.json';
import { createMediaFrame, cleanupFrames, revealOnScroll } from './minimax/mediaFrame.js';
import { injectMinimaxStyles, escapeHtml } from './minimax/ui.js';

const INITIAL = 9;

const ALL_SHAPES = ['16x9', '9x16', '1x1', '4x5'];
const SHAPE_LABEL = {
  '16x9': '16:9 · YouTube',
  '9x16': '9:16 · Reels & TikTok',
  '1x1': '1:1 · Feed post',
  '4x5': '4:5 · Feed portrait',
};
const SHAPE_RATIO = { '16x9': 16 / 9, '9x16': 9 / 16, '1x1': 1, '4x5': 4 / 5 };

const GROUP_LABEL = { business: 'Sample businesses', industry: 'By industry' };
const NICHE_LABEL = {
  beauty: 'Beauty',
  'restaurants-food': 'Restaurants & food',
  'real-estate': 'Real estate',
  education: 'Education',
  technology: 'Technology',
  finance: 'Finance',
  'entertainment-media': 'Entertainment & media',
  automotive: 'Automotive',
  'travel-hospitality': 'Travel & hospitality',
  'sports-outdoors': 'Sports & outdoors',
  'general-business': 'General business',
  'viral-trending': 'Viral & trending',
  'wellness-fitness': 'Wellness & fitness',
  ecommerce: 'Ecommerce',
};

// A reel without `shapes` is 16:9 only; one without `niche` is a sample business.
const shapesOf = (reel) => reel.shapes || ['16x9'];
const nicheOf = (reel) => reel.niche || null;
// Only the shapes every reel in the group has, so switching never leaves a card on another shape.
const shapesFor = (list) => ALL_SHAPES.filter((shape) => list.every((reel) => shapesOf(reel).includes(shape)));

const mediaPath = (reel, shape, ext) =>
  shape === '16x9' ? (ext === 'mp4' ? reel.video : reel.poster) : `/landing/personalized/${shape}/${reel.id}.${ext}`;

const pillClass = (active, size = 'md') => {
  const pad = size === 'lg' ? 'px-5 py-2 text-sm font-bold' : 'px-4 py-1.5 text-sm font-semibold';
  let look;
  if (size === 'lg') {
    look = active ? 'border-white bg-white text-black' : 'border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/[0.08]';
  } else {
    look = active ? 'border-cyan-300 bg-cyan-300/15 text-white' : 'border-white/15 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]';
  }
  return `rounded-full border ${pad} ${look} transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`;
};

const SHOW_ALL_CLASS =
  'rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';

function createReelCard(reel, shape) {
  const card = document.createElement('article');
  card.className =
    'mmx-card mmx-reveal group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]';
  card.setAttribute('data-reel', reel.id);

  const media = document.createElement('div');
  media.className = 'relative';
  media.appendChild(
    createMediaFrame(
      {
        slug: `${reel.id}-${shape}`,
        title: reel.business,
        videoSrc: mediaPath(reel, shape, 'mp4'),
        posterSrc: mediaPath(reel, shape, 'jpg'),
      },
      {
        mode: 'hover',
        ratio: SHAPE_RATIO[shape],
        className: 'w-full',
        ariaLabel: `Demo clip "${reel.demoClip}", then the same clip personalized for ${reel.business}`,
        sound: true,
      },
    ),
  );
  card.appendChild(media);

  const niche = nicheOf(reel);
  const tag = niche ? NICHE_LABEL[niche] || niche : 'AI demo';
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
      <span class="shrink-0 text-xs text-white/65">${escapeHtml(tag)}</span>
    </div>
    <p class="mt-1 text-sm text-white/70">${escapeHtml(reel.headline)}</p>
    <ul class="mt-4 flex flex-wrap gap-1.5" aria-label="Personalization features in this video">${features}</ul>
  `;
  card.appendChild(body);
  return card;
}

function pillButton(label, active, size, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = pillClass(active, size);
  button.setAttribute('aria-pressed', String(active));
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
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
      <div class="mx-auto max-w-3xl text-center">
        <p class="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">Personalized for every business</p>
        <h2 id="personalized-reels-heading" class="mt-4 text-3xl font-black leading-[1.08] tracking-tight text-white md:text-4xl lg:text-5xl">One demo. Every business made the star.</h2>
        <p class="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-gray-400 md:text-lg">
          Each clip starts as a demo from our template library. SmartVideo GO then rebuilds it around one business — their logo,
          photos, colours, offer and contact details — with animated designs, opening and closing scenes, colour looks and
          captions that follow a voiceover over a music bed. Watch the comparison, then the full personalized video, and tap the
          speaker for sound.
        </p>
        <p class="mx-auto mt-3 max-w-2xl text-sm text-white/40">
          Behind the scenes: website discovery finds a business's logo, photos and colours, the AI image editor cleans them up,
          and Full Body Recast can even swap the person on screen. Businesses shown are samples.
        </p>
      </div>
      <div class="mt-10 flex flex-wrap justify-center gap-2" role="group" aria-label="Which videos" data-reels-groups></div>
      <div class="mt-6 flex flex-wrap justify-center gap-2" role="group" aria-label="Video shape" data-reels-shapes></div>
      <div class="mt-8 grid gap-6" data-reels-grid></div>
      <div class="mt-10 text-center" data-reels-more></div>
    </div>
  `;

  const groupsHost = section.querySelector('[data-reels-groups]');
  const shapesHost = section.querySelector('[data-reels-shapes]');
  const grid = section.querySelector('[data-reels-grid]');
  const moreHost = section.querySelector('[data-reels-more]');

  const hasIndustry = reels.some((reel) => nicheOf(reel));
  let group = 'business';
  let pickedShape = '16x9';
  let showAll = false;
  let disposeReveal = () => {};

  const groupReels = () => reels.filter((reel) => (group === 'industry' ? nicheOf(reel) : !nicheOf(reel)));

  function render() {
    const list = groupReels();
    const shapes = shapesFor(list);
    const shape = shapes.includes(pickedShape) ? pickedShape : '16x9';
    const tall = shape === '9x16' || shape === '4x5';

    groupsHost.replaceChildren(
      ...(hasIndustry
        ? ['business', 'industry'].map((g) =>
            pillButton(GROUP_LABEL[g], group === g, 'lg', () => {
              if (group === g) return;
              group = g;
              showAll = false;
              render();
            }),
          )
        : []),
    );
    groupsHost.hidden = !hasIndustry;

    shapesHost.replaceChildren(
      ...(shapes.length > 1
        ? shapes.map((sh) =>
            pillButton(SHAPE_LABEL[sh], shape === sh, 'md', () => {
              if (shape === sh) return;
              pickedShape = sh;
              render();
            }),
          )
        : []),
    );
    shapesHost.hidden = shapes.length <= 1;

    moreHost.replaceChildren();
    if (!showAll && list.length > INITIAL) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = SHOW_ALL_CLASS;
      button.textContent = `Show all ${list.length} personalized videos`;
      button.addEventListener('click', () => {
        showAll = true;
        render();
      });
      moreHost.appendChild(button);
    }

    disposeReveal();
    cleanupFrames(grid);
    grid.replaceChildren();
    grid.className = `mt-8 grid gap-6 ${tall ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' : 'sm:grid-cols-2 lg:grid-cols-3'}`;
    const fragment = document.createDocumentFragment();
    (showAll ? list : list.slice(0, INITIAL)).forEach((reel) => fragment.appendChild(createReelCard(reel, shape)));
    grid.appendChild(fragment);
    disposeReveal = revealOnScroll(grid.querySelectorAll('.mmx-reveal'), { stagger: 45 });
  }

  render();

  section.cleanup = () => {
    disposeReveal();
    cleanupFrames(section);
  };

  return section;
}

export default PersonalizedReelsSection;
