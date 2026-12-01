// UGC ad showcase — creator-style social proof.
//
// Twelve visible demos plus a Show more row. The first four are the MiniMax H3 originals (full
// prompt + studio shortcuts); the rest are extra UGC-style demos drawn from the
// PromptFeed and Template Video libraries (prompt + Create CTA).
// The upstream clips are not natively 9:16, so each frame uses the clip's own
// aspect ratio inside a social-styled shell rather than stretching it. When
// true 9:16 SmartVideo renders replace the files, set FORCE_VERTICAL to true.

import { getDemoBySlug, formatDuration, loadDemoPrompt, getCreateTarget } from '../../../data/minimaxH3Demos.js';
import { createMediaFrame, cleanupFrames, revealOnScroll } from './minimax/mediaFrame.js';
import {
  injectMinimaxStyles,
  sectionHeading,
  createStyleLink,
  createStudioIcon,
  categoryBadge,
  metaPill,
  escapeHtml,
} from './minimax/ui.js';
import { UGC_EXTRA_CLIPS, UGC_CLIP_BASE } from '../../../data/ugcShowcaseClips.js';
import { createViewPromptButton, createPersonalizeButton } from './minimax/ui.js';
import { handleViewPrompt } from './minimax/DemoPromptModal.js';

/**
 * Flip to true once /media/minimax-h3/videos/*.webm hold true 9:16 renders.
 * Until then we honour the source ratio so nothing is distorted.
 */
const FORCE_VERTICAL = false;

const UGC_CARDS = [
  {
    slug: 'ramen-bowl-ugc-taste-test',
    label: 'Restaurant',
    description: 'Menu items filmed like a creator taste test — no camera crew, no food stylist.',
  },
  {
    slug: 'gourmet-burger-ugc-taste-test',
    label: 'Local Business',
    description: 'Storefront promos that look native to the feed instead of like a paid ad.',
  },
  {
    slug: 'blackberry-vanilla-soda-ugc-vlog',
    label: 'Beverage',
    description: 'Product vlogs and first-sip reactions for CPG launches and seasonal drops.',
  },
  {
    slug: 'morning-lip-oil-ugc-testimonial',
    label: 'Beauty',
    description: 'Routine and testimonial ads with a believable on-camera presenter.',
  },
];

const SUPABASE_CLIPS = 'https://bzxohkrxcwodllketcpz.supabase.co/storage/v1/object/public/demo-template-videos';
const PF_MEDIA = '/media/promptfeed';

/** Looks up a PromptFeed demo's full prompt on demand (keeps the big chunk off first paint). */
async function loadPromptFeedPrompt(slug) {
  const { PROMPTFEED_DEMOS } = await import('../../../features/personalization/data/promptFeedDemos.ts');
  return PROMPTFEED_DEMOS.find((d) => d.slug === slug)?.prompt || '';
}

/** Extra UGC demos. `demo` is a self-contained record; `prompt` is inline or lazy via `loadPrompt`. */
const EXTRA_UGC_CARDS = [
  {
    label: 'Home & Kitchen',
    description: 'A creator walks through a premium coffee machine, first sip and all, shot vertical for the feed.',
    demo: {
      slug: '2477-30-second-vertical-ai-ugc-product-commercial-for-premium-cof',
      title: 'Premium Coffee Machine UGC Ad',
      duration: 30,
      aspectRatio: '9:16',
      videoSrc: `${PF_MEDIA}/videos/2477_30-second-vertical-ai-ugc-product-commercial-for-premium-cof.mp4`,
      posterSrc: `${PF_MEDIA}/previews/2477_30-second-vertical-ai-ugc-product-commercial-for-premium-cof.jpg`,
    },
    loadPrompt: loadPromptFeedPrompt,
  },
  {
    label: 'Fashion',
    description: 'Honest-feeling creator review of a cap and shoes in golden-hour light.',
    demo: {
      slug: '3304-ultra-realistic-ugc-luxury-fashion-review-of-cap-and-shoes-i',
      title: 'Luxury Fashion Review',
      duration: 29,
      aspectRatio: '3:4',
      videoSrc: `${PF_MEDIA}/videos/3304_ultra-realistic-ugc-luxury-fashion-review-of-cap-and-shoes-i.mp4`,
      posterSrc: `${PF_MEDIA}/previews/3304_ultra-realistic-ugc-luxury-fashion-review-of-cap-and-shoes-i.jpg`,
    },
    loadPrompt: loadPromptFeedPrompt,
  },
  {
    label: 'Skincare',
    description: 'Vertical beauty vlog that shows the product in a real routine, not a studio set.',
    demo: {
      slug: '1530-cinematic-vertical-beauty-vlog-for-skincare-product',
      title: 'Skincare Beauty Vlog',
      duration: 15,
      aspectRatio: '9:16',
      videoSrc: `${PF_MEDIA}/videos/1530_cinematic-vertical-beauty-vlog-for-skincare-product.mp4`,
      posterSrc: `${PF_MEDIA}/previews/1530_cinematic-vertical-beauty-vlog-for-skincare-product.jpg`,
    },
    loadPrompt: loadPromptFeedPrompt,
  },
  {
    label: 'Unboxing',
    description: 'Sample unboxing and first-impressions clips for subscription boxes and DTC launches.',
    demo: {
      slug: 'i-just-figured-out-the-best-way-to-use-487592',
      title: 'Skincare Sample Unboxing',
      duration: 30,
      aspectRatio: '9:16',
      videoSrc: `${SUPABASE_CLIPS}/clips/sd25/i-just-figured-out-the-best-way-to-use-487592.webm`,
      posterSrc: `${SUPABASE_CLIPS}/posters/sd25/i-just-figured-out-the-best-way-to-use-487592.jpg`,
      prompt:
        'Vertical 9:16 handheld smartphone UGC unboxing of a skincare sample set. A creator opens the package, reads the labels, swatches each product on the back of the hand and gives an honest first reaction to camera. Natural window light, casual voice, no logos or watermarks.',
    },
  },
  {
    label: 'Luxury Goods',
    description: 'A creator-style review of luxury sunglasses filmed in a real bedroom, not a set.',
    demo: {
      slug: 'ugc-on-is-just-crazy-066501',
      title: 'Luxury Sunglasses Review',
      duration: 15,
      aspectRatio: '16:9',
      videoSrc: `${SUPABASE_CLIPS}/clips/sd25/ugc-on-is-just-crazy-066501.webm`,
      posterSrc: `${SUPABASE_CLIPS}/posters/sd25/ugc-on-is-just-crazy-066501.jpg`,
      prompt:
        'Ultra-realistic UGC luxury creator review filmed inside a modern luxury bedroom. The creator holds up a pair of designer sunglasses, tries them on in the mirror and talks to camera about fit, finish and why they love them. Handheld phone framing, soft daylight, believable skin and hands.',
    },
  },
  {
    label: 'Retail',
    description: 'Boutique try-on hauls that sell the outfit the way shoppers actually share it.',
    demo: {
      slug: 'n-exactly-15-second-photorealistic-shopping-vlog-990763',
      title: 'Boutique Try-On Haul',
      duration: 15,
      aspectRatio: '16:9',
      videoSrc: `${SUPABASE_CLIPS}/clips/sd25/n-exactly-15-second-photorealistic-shopping-vlog-990763.webm`,
      posterSrc: `${SUPABASE_CLIPS}/posters/sd25/n-exactly-15-second-photorealistic-shopping-vlog-990763.jpg`,
      prompt:
        'Exactly 15-second photorealistic shopping vlog. A shopper browses a boutique, grabs a few pieces, tries them on and reacts to camera in a quick try-on haul. Handheld phone footage, natural store lighting, candid energy.',
    },
  },
  {
    label: 'Bars & Cafés',
    description: 'Golden-hour drink vlogs for bars, cafés and seasonal menu launches.',
    demo: {
      slug: 'every-destination-becomes-magical-when-you-slow-615320',
      title: 'Tropical Sunset Cocktail Vlog',
      duration: 30,
      aspectRatio: '16:9',
      videoSrc: `${SUPABASE_CLIPS}/clips/sd25/every-destination-becomes-magical-when-you-slow-615320.webm`,
      posterSrc: `${SUPABASE_CLIPS}/posters/sd25/every-destination-becomes-magical-when-you-slow-615320.jpg`,
      prompt:
        'Handheld tropical sunset vlog of a creator sipping a fresh cocktail at a beachside bar. Slow, relaxed pacing, golden-hour light, glass close-ups and a candid reaction to the first sip. Phone-shot look, no logos or watermarks.',
    },
  },
  {
    label: 'Wellness',
    description: 'Lifestyle grocery-run vlogs that lead into a green juice or supplement pick.',
    demo: {
      slug: 'product-commercial-study-045019',
      title: 'Green Juice Wellness Spot',
      duration: 20,
      aspectRatio: '16:9',
      videoSrc: `${SUPABASE_CLIPS}/clips/sd25/product-commercial-study-045019.webm`,
      posterSrc: `${SUPABASE_CLIPS}/posters/sd25/product-commercial-study-045019.jpg`,
      prompt:
        'Realistic UGC-style lifestyle grocery shopping vlog. A creator picks up fresh produce, then shows a green juice and drinks it to camera with a genuine reaction. Handheld phone framing, bright natural light, no logos or watermarks.',
    },
  },
];

/** Creator-style clips without a stored prompt: Create CTA only. */
const CLIP_BLURBS = [
  'Handheld, phone-shot footage that feels native to the feed.',
  'Creator-style framing with natural light and a candid voice.',
  'Believable on-camera presence with no crew, no studio.',
];
const BULK_UGC_CARDS = UGC_EXTRA_CLIPS.map((clip, i) => ({
  label: 'UGC Style',
  description: CLIP_BLURBS[i % CLIP_BLURBS.length],
  noPrompt: true,
  demo: {
    slug: clip.slug,
    title: clip.title,
    duration: clip.duration,
    aspectRatio: clip.aspectRatio,
    videoSrc: `${UGC_CLIP_BASE}${clip.videoSrc}`,
    posterSrc: `${UGC_CLIP_BASE}${clip.posterSrc}`,
    prompt: `UGC-style handheld smartphone video: ${clip.title}. Natural light, candid creator energy, realistic hands and skin, no logos or watermarks.`,
  },
}));

const INITIAL_VISIBLE = 12;

const FIXED_EXTRA_FIELDS = { category: 'UGC', useCase: 'UGC-style social ads' };

function getExtraTarget() {
  const params = { ref: 'landing-ugc' };
  return { route: 'video', params, href: `/?${new URLSearchParams(params)}#/video` };
}

function createUGCCard(config) {
  const demo = config.demo ? { ...FIXED_EXTRA_FIELDS, ...config.demo } : getDemoBySlug(config.slug);
  if (!demo) return null;
  const promptLoader = config.loadPrompt || (config.demo ? async () => config.demo.prompt || '' : loadDemoPrompt);

  const card = document.createElement('article');
  card.className =
    'mmx-card mmx-reveal group flex flex-col overflow-hidden rounded-2xl border border-white/8 bg-white/[0.025]';

  card.innerHTML = `
    <div class="relative bg-[#05070b]" data-mmx-card-media>
      <div class="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-3">
        ${categoryBadge(config.label)}
        ${metaPill(formatDuration(demo))}
      </div>

      <!-- social chrome: reads as a vertical feed post without faking the ratio -->
      <div class="pointer-events-none absolute bottom-0 left-0 right-0 z-10 flex items-end gap-2 bg-gradient-to-t from-[#05070b] via-[#05070b]/70 to-transparent p-3 pt-10">
        <span class="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-white/10 text-[9px] font-bold text-white">SV</span>
        <span class="text-[11px] font-medium text-white/80">@smartvideo</span>
        <span class="ml-auto flex items-center gap-1 text-[11px] text-white/60">
          <svg class="h-3 w-3" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
          </svg>
          UGC
        </span>
      </div>
    </div>

    <div class="flex flex-1 flex-col p-5">
      <h3 class="line-clamp-2 break-words text-base font-bold leading-snug text-white">${escapeHtml(demo.title)}</h3>
      <p class="mt-1.5 flex-1 text-sm leading-relaxed text-gray-400">${escapeHtml(config.description)}</p>
      <div class="mt-5 flex flex-col items-center gap-2.5" data-mmx-card-actions>
        <div class="flex flex-wrap items-center justify-center gap-2.5" data-mmx-primary-actions></div>
        <div class="flex items-center justify-center gap-1.5" data-mmx-studio-icons></div>
      </div>
    </div>
  `;

  const mediaHost = card.querySelector('[data-mmx-card-media]');

  // Never distort: use the clip's real ratio unless we own true vertical assets.
  const frame = createMediaFrame(demo, {
    mode: 'hover',
    ratio: FORCE_VERTICAL ? 9 / 16 : 1, // uniform square box so the 4 cards align
    className: 'w-full',
    objectFit: FORCE_VERTICAL ? 'cover' : 'cover',
    ariaLabel: `${config.label} UGC example — ${demo.title}`,
  });
  mediaHost.insertBefore(frame, mediaHost.firstChild);

  const cue = document.createElement('span');
  cue.className =
    'pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm transition-opacity duration-500 group-hover:opacity-0';
  cue.setAttribute('aria-hidden', 'true');
  cue.innerHTML = `<svg class="ml-0.5 h-4 w-4 text-white" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>`;
  mediaHost.appendChild(cue);

  const actions = card.querySelector('[data-mmx-card-actions]');
  const primaryActions = card.querySelector('[data-mmx-primary-actions]');
  const studioIconsHost = card.querySelector('[data-mmx-studio-icons]');

  if (!config.noPrompt) primaryActions.appendChild(createViewPromptButton(demo, handleViewPrompt, { label: 'View Prompt', loadPrompt: promptLoader }));
  if (!config.noPrompt) primaryActions.appendChild(createPersonalizeButton(demo, { loadPrompt: promptLoader }));
  primaryActions.appendChild(createStyleLink(demo, {
    label: 'Create This Type of Video',
    loadPrompt: promptLoader,
    autoGenerate: true,
    ...(config.demo ? { getTarget: getExtraTarget } : {}),
  }));

  // Studio shortcuts need a MiniMax template id; extra demos only get the Create CTA.
  const templateId = config.demo ? '' : getCreateTarget(demo).params.template;
  if (templateId) {
    const studioIcons = [
      { route: 'template/' + templateId,    label: 'T', title: 'Open in Template Studio' },
      { route: 'cinema-template',           label: 'C', title: 'Open in Cinema Template Studio', params: { template: templateId } },
      { route: 'cinema',                    label: 'F', title: 'Open in Cinema Studio',          params: { template: templateId } },
      { route: 'video',                     label: 'V', title: 'Open in Video Studio',           params: { template: templateId } },
      { route: 'image',                     label: 'I', title: 'Open in Image Studio',           params: { template: templateId } },
      { route: 'personalize', label: 'P', title: 'Personalize this demo — preview it with your own brand', loadPrompt: loadDemoPrompt },
    ];
    studioIcons.forEach((icon) => {
      studioIconsHost.appendChild(
        createStudioIcon(demo, {
          route: icon.route,
          params: icon.params || {},
          label: icon.label,
          title: icon.title,
          loadPrompt: icon.loadPrompt || studioIcons.find((i) => i.route === 'personalize')?.loadPrompt,
        })
      );
    });
  }

  return card;
}

export function UGCDemoShowcase() {
  injectMinimaxStyles();

  const section = document.createElement('section');
  section.id = 'ugc-showcase';
  section.className = 'relative overflow-hidden bg-[#020205] px-5 py-20 sm:px-6 md:py-28';
  section.setAttribute('aria-labelledby', 'mmx-ugc-heading');
  section.setAttribute('data-testid', 'ugc-demo-showcase');

  section.innerHTML = `
    <div class="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_80%_20%,rgba(34,211,238,0.045),transparent_70%)]" aria-hidden="true"></div>

    <div class="container relative z-10 mx-auto max-w-7xl">
      ${sectionHeading({
        eyebrow: 'Social ads',
        title: 'Create UGC Ads',
        accent: 'Without Hiring Creators',
        subtitle: 'Turn products, ideas and scripts into social-ready ads in minutes.',
        id: 'mmx-ugc-heading',
      })}

      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6" data-mmx-ugc-grid></div>

      <div class="mt-10 flex justify-center" data-mmx-ugc-more hidden>
        <button type="button" class="rounded-lg border border-white/12 bg-transparent px-6 py-2.5 text-sm font-semibold text-white/85 transition-all hover:border-cyan-400/50 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70" data-mmx-ugc-more-btn aria-expanded="false"></button>
      </div>
    </div>
  `;

  const grid = section.querySelector('[data-mmx-ugc-grid]');
  const hiddenCards = [];
  [...UGC_CARDS, ...EXTRA_UGC_CARDS, ...BULK_UGC_CARDS].forEach((config) => {
    const card = createUGCCard(config);
    if (!card) return;
    if (grid.children.length >= INITIAL_VISIBLE) {
      card.style.display = 'none';
      hiddenCards.push(card);
    }
    grid.appendChild(card);
  });

  const moreWrap = section.querySelector('[data-mmx-ugc-more]');
  const moreBtn = section.querySelector('[data-mmx-ugc-more-btn]');
  if (hiddenCards.length) {
    let expanded = false;
    const sync = () => {
      moreBtn.textContent = expanded ? 'Show fewer demos' : `Show ${hiddenCards.length} more demos`;
      moreBtn.setAttribute('aria-expanded', String(expanded));
    };
    moreWrap.hidden = false;
    sync();
    moreBtn.addEventListener('click', () => {
      expanded = !expanded;
      hiddenCards.forEach((card) => { card.style.display = expanded ? '' : 'none'; });
      sync();
      if (!expanded) section.scrollIntoView({ block: 'start' });
    });
  }

  const disposeReveal = revealOnScroll(section.querySelectorAll('.mmx-reveal'));

  section.cleanup = () => {
    disposeReveal();
    cleanupFrames(section);
  };

  return section;
}

export default UGCDemoShowcase;
