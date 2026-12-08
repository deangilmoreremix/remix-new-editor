// "Personalized for every business" — before/after reels.
//
// Each reel shows a template-library demo clip, then the same clip rebuilt around one
// sample business (logo, colours, offer, captions over a voiceover and music bed, end screen).
// "Sample businesses" are the 32 general reels; "By industry" are the industry reels (they carry
// a `niche`). The first cards show at once, the rest on request. Playback is hover (desktop) /
// tap (mobile), muted until the visitor taps the speaker, and the shared governor in
// minimax/mediaFrame.js caps how many videos play together.

import reels from '../../../data/personalizedReels.json';
import { createMediaFrame, cleanupFrames, revealOnScroll } from './minimax/mediaFrame.js';
import { injectMinimaxStyles, sectionHeading, escapeHtml } from './minimax/ui.js';

const INITIAL = 9;

const GROUPS = [
  { id: 'business', label: 'Sample businesses' },
  { id: 'industry', label: 'By industry' },
];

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

const SPEAKER_ON =
  '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const SPEAKER_OFF =
  '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/></svg>';

// The frame creates its <video> lazily and keeps it muted; this button is the one place a visitor opts in to sound.
function createSoundButton(frame, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-sound-toggle', '');
  button.className =
    'absolute bottom-2 right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';
  const sync = (on) => {
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', `${on ? 'Mute' : 'Play with sound'}: ${label}`);
    button.innerHTML = on ? SPEAKER_ON : SPEAKER_OFF;
  };
  sync(false);
  button.addEventListener('click', (event) => {
    // The frame toggles playback on tap (touch screens); this click is only about sound.
    event.stopPropagation();
    const video = frame.querySelector('video');
    if (!video) return;
    const on = video.muted;
    video.muted = !on;
    if (on) video.play?.().catch(() => {});
    sync(on);
  });
  return button;
}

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
      ariaLabel: `Demo clip "${reel.demoClip}", then the same clip personalized for ${reel.business}`,
    },
  );
  // Inside the frame, so moving onto the button keeps the clip playing (pointerleave fires on the frame only when
  // the pointer leaves the frame's whole box).
  frame.appendChild(createSoundButton(frame, reel.business));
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
      <span class="shrink-0 text-xs text-white/40">${escapeHtml(reel.niche ? NICHE_LABEL[reel.niche] || reel.niche : 'AI demo')}</span>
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
          'Each clip starts as a demo from our template library. SmartVideo then rebuilds it around one business: their logo, photos, colours, offer and contact details, with animated designs, opening and closing scenes, colour looks and captions that follow a voiceover over a music bed. Watch the comparison, then the full personalized video, and tap the speaker for sound.',
        id: 'personalized-reels-heading',
      })}
      <p class="-mt-8 mb-10 text-center text-sm text-white/40">Behind the scenes: website discovery finds a business's logo, photos and colours, the AI image editor cleans them up, and Full Body Recast can even swap the person on screen.</p>
      <div class="mb-8 flex flex-wrap justify-center gap-2" role="group" aria-label="Which videos" data-reels-groups></div>
      <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-reels-grid></div>
      <div class="mt-10 text-center" data-reels-more></div>
      <p class="mt-8 text-center text-sm text-white/40">Businesses shown are samples.</p>
    </div>
  `;

  const grid = section.querySelector('[data-reels-grid]');
  const moreHost = section.querySelector('[data-reels-more]');
  const groupsHost = section.querySelector('[data-reels-groups]');
  let showAll = false;
  let group = 'business';
  let disposeReveal = () => {};

  const inGroup = (id) => reels.filter((r) => (id === 'industry' ? r.niche : !r.niche));
  const groupReels = () => inGroup(group);

  function renderGroups() {
    const hasIndustry = inGroup('industry').length > 0;
    groupsHost.replaceChildren();
    groupsHost.hidden = !hasIndustry;
    if (!hasIndustry) return;
    GROUPS.forEach((g) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(group === g.id));
      b.setAttribute('data-reel-group', g.id);
      b.className =
        group === g.id
          ? 'rounded-full border border-white bg-white px-5 py-2 text-sm font-bold text-black transition'
          : 'rounded-full border border-white/15 bg-white/[0.04] px-5 py-2 text-sm font-bold text-white/80 transition hover:bg-white/[0.08]';
      b.textContent = g.label;
      b.addEventListener('click', () => {
        if (group === g.id) return;
        group = g.id;
        showAll = false;
        renderGroups();
        render();
      });
      groupsHost.appendChild(b);
    });
  }

  function renderMore() {
    moreHost.replaceChildren();
    const total = groupReels().length;
    if (showAll || total <= INITIAL) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className =
      'btn-enhanced rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70';
    button.textContent = `Show all ${total} personalized videos`;
    button.addEventListener('click', () => {
      showAll = true;
      render();
    });
    moreHost.appendChild(button);
  }

  function render() {
    disposeReveal();
    cleanupFrames(grid);
    grid.replaceChildren();
    const all = groupReels();
    const list = showAll ? all : all.slice(0, INITIAL);
    const fragment = document.createDocumentFragment();
    list.forEach((reel) => fragment.appendChild(createReelCard(reel)));
    grid.appendChild(fragment);
    disposeReveal = revealOnScroll(grid.querySelectorAll('.mmx-reveal'), { stagger: 45 });
    renderMore();
  }

  renderGroups();
  render();

  section.cleanup = () => {
    disposeReveal();
    cleanupFrames(section);
  };

  return section;
}

export default PersonalizedReelsSection;
