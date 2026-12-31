// Smart Video AI Studio Landing Page
// Optimized with lazy loading for sections

import { ALL_APPS } from './appsData.js';

let globalStylesAdded = false;

// MiniMax H3 cinematic showcase.
//
// Set to false to fall back to the original hero-first ordering. Nothing is
// removed either way — the existing HeroSection and all 13 original sections
// always render; the cinematic hero is added above them.
const ENABLE_CINEMATIC_HERO = true;

/**
 * Keeps the document to a single <h1> and a single banner landmark once the
 * cinematic hero is added above the original hero.
 *
 * The original hero keeps 100% of its markup, classes, ids, copy and behaviour
 * (including the typewriter spans) — only the wrapper tag is swapped h1 -> h2
 * and the duplicate role="banner" is dropped, both of which are pure
 * accessibility fixes for having two heroes on one page.
 */
function demoteLegacyHero(heroEl) {
  heroEl.removeAttribute('role');
  heroEl.setAttribute('aria-labelledby', 'hero-headline');

  const legacyHeadline = heroEl.querySelector('h1#hero-headline');
  if (!legacyHeadline) return;

  const replacement = document.createElement('h2');
  for (const attribute of Array.from(legacyHeadline.attributes)) {
    replacement.setAttribute(attribute.name, attribute.value);
  }
  while (legacyHeadline.firstChild) {
    replacement.appendChild(legacyHeadline.firstChild);
  }
  legacyHeadline.replaceWith(replacement);
}


function addGlobalStyles() {
  if (globalStylesAdded) return;
  globalStylesAdded = true;

  const style = document.createElement('style');
  style.textContent = `
    .animate-in {
      opacity: 0;
      transform: translateY(40px);
      transition: opacity 0.8s ease, transform 0.8s ease;
    }
    .animate-in.visible {
      opacity: 1;
      transform: translateY(0);
    }
    .animate-in.stagger-1 { transition-delay: 0.1s; }
    .animate-in.stagger-2 { transition-delay: 0.2s; }
    .animate-in.stagger-3 { transition-delay: 0.3s; }
    .animate-in.stagger-4 { transition-delay: 0.4s; }
    .animate-in.stagger-5 { transition-delay: 0.5s; }
    .animate-in.stagger-6 { transition-delay: 0.6s; }
    .animate-in.stagger-7 { transition-delay: 0.7s; }
    .animate-in.stagger-8 { transition-delay: 0.8s; }
    .animate-in.stagger-9 { transition-delay: 0.9s; }
    .animate-in.stagger-10 { transition-delay: 1.0s; }
    .btn-enhanced {
      position: relative;
      overflow: hidden;
      transition: all 0.3s ease;
    }
    .btn-enhanced::after {
      content: '';
      position: absolute;
      top: -50%;
      left: -50%;
      width: 200%;
      height: 200%;
      background: radial-gradient(circle, rgba(255,255,255,0.2) 0%, transparent 60%);
      transform: scale(0);
      transition: transform 0.5s ease;
    }
    .btn-enhanced:hover::after {
      transform: scale(1);
    }
    html {
      scroll-behavior: smooth;
    }
  `;
  document.head.appendChild(style);
}

function createLazySection(importFn, sectionId, props = {}, index = 0) {
  const placeholder = document.createElement('div');
  placeholder.id = 'section-' + sectionId;
  placeholder.className = 'min-h-[200px] flex items-center justify-center';
  placeholder.innerHTML = '<div class="animate-spin w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full"></div>';

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        observer.unobserve(placeholder);
        importFn().then((module) => {
          console.log('[Landing] section loaded:', sectionId, 'keys:', Object.keys(module));
          let section;
          if (module.default) {
            section = props.apps ? module.default({ apps: props.apps }) : module.default(props);
          } else if (module.AppsGridSection) {
            section = module.AppsGridSection({ apps: ALL_APPS });
          } else {
            const fnName = Object.keys(module).find((k) => k.includes('Section') || k.includes('Page'));
            section = fnName ? module[fnName](props) : module[Object.keys(module)[0]](props);
          }
          console.log('[Landing] section created:', sectionId, 'type:', section?.constructor?.name || section?.tagName || typeof section);
          if (!section || typeof section.appendChild !== 'function') {
            throw new Error('Section ' + sectionId + ' returned invalid value: ' + typeof section);
          }
          section.classList.add('animate-in');
          const staggerIndex = Math.min(index, 10);
          if (staggerIndex > 0) section.classList.add('stagger-' + staggerIndex);
          // The sound toggle positions itself (absolute, bottom-right); .btn-enhanced sets position: relative and would pull it into the frame's top-left corner.
          section.querySelectorAll('button:not([data-sound-toggle])').forEach((btn) => btn.classList.add('btn-enhanced'));
          placeholder.replaceWith(section);
          requestAnimationFrame(() => section.classList.add('visible'));
        }).catch((err) => {
          console.error('[Landing] Failed to load section:', sectionId, err);
          console.error('[Landing] Error stack:', err?.stack || 'no stack');
          placeholder.innerHTML = '<div class="text-red-400">Failed to load section</div>';
        });
      }
    });
  }, { rootMargin: '200px' });
  observer.observe(placeholder);
  return placeholder;
}

export default async function LandingPage() {
  addGlobalStyles();

  const container = document.createElement('div');
  container.className = 'landing-page min-h-screen bg-[#020205]';
  container.setAttribute('lang', document.documentElement.lang || 'en');
  container.setAttribute('dir', document.documentElement.dir || 'ltr');

  try {
    const { LandingHeader } = await import('./common/Header.jsx');
    const headerEl = LandingHeader();
    container.appendChild(headerEl);

    // NEW: cinematic MiniMax H3 video hero, added above the original hero.
    if (ENABLE_CINEMATIC_HERO) {
      const { CinematicVideoHero } = await import('./sections/CinematicVideoHero.jsx');
      const cinematicHeroEl = CinematicVideoHero();
      container.appendChild(cinematicHeroEl);
    }

    // NEW: bordered free-walkthrough (VSL) section, placed right before the legacy hero.
    const { VslSection } = await import('./sections/VslSection.jsx');
    container.appendChild(VslSection());

    const { HeroSection } = await import('./sections/HeroSection.jsx');
    const heroEl = HeroSection();
    if (ENABLE_CINEMATIC_HERO) demoteLegacyHero(heroEl);
    heroEl.classList.add('animate-in');
    heroEl.classList.add('stagger-0');
    container.appendChild(heroEl);

    requestAnimationFrame(() => {
      heroEl.classList.add('visible');
    });

    const scrollingStrip = createLazySection(() => import('./sections/ScrollingAppStrip.jsx'), 'scrolling', {}, 0);
    const hookSection = createLazySection(() => import('./sections/HookSection.jsx'), 'hook', {}, 1);
    const sixEngines = createLazySection(() => import('./sections/SixEnginesSection.jsx'), 'engines', {}, 2);
    const appsGrid = createLazySection(() => import('./sections/AppsGridSection.jsx'), 'apps', { apps: ALL_APPS }, 3);
    // Not lazy: the studio guide links in this section should be in the page from the start, for crawlers.
    const { FeaturesSection } = await import('./sections/FeaturesSection.jsx');
    const features = FeaturesSection();
    const problem = createLazySection(() => import('./sections/ProblemSection.jsx'), 'problem', {}, 6);
    const workflow = createLazySection(() => import('./sections/WorkflowSection.jsx'), 'workflow', {}, 7);
    const comparison = createLazySection(() => import('./sections/ComparisonSection.jsx'), 'comparison', {}, 8);
    const valueStack = createLazySection(() => import('./sections/ValueStackSection.jsx'), 'value', {}, 9);
    const agency = createLazySection(() => import('./sections/AgencySection.jsx'), 'agency', {}, 10);
    const offer = createLazySection(() => import('./sections/OfferSection.jsx'), 'offer', {}, 11);
    const finalCTA = createLazySection(() => import('./sections/FinalCTASection.jsx'), 'cta', {}, 12);

    // NEW: MiniMax H3 showcase sections, lazy-loaded with the same observer
    // pattern as every other section on this page.
    const aiWorkflow = createLazySection(() => import('./sections/MinimaxWorkflowSection.jsx'), 'ai-workflow', {}, 2);
    const madeWith = createLazySection(() => import('./sections/MadeWithSmartVideo.jsx'), 'made-with', {}, 4);
    const ugcShowcase = createLazySection(() => import('./sections/UGCDemoShowcase.jsx'), 'ugc', {}, 5);
    const videoGallery = createLazySection(() => import('./sections/AIVideoGallery.jsx'), 'gallery', {}, 6);
    const academyShowcase = createLazySection(() => import('./sections/AcademyVideoShowcase.jsx'), 'academy', {}, 7);
    const repoVideoShowcase = createLazySection(() => import('./sections/ShowcaseRepoVideo.jsx'), 'repo-video', {}, 8);
    // NEW: 32 before/after reels, personalized for sample businesses (placed right after the hook section).
    // NEW: sourced personalized video stats, one clip per figure.
    const personalizedStats = createLazySection(() => import('./sections/PersonalizedStatsSection.jsx'), 'personalized-stats', {}, 9);
    const personalizedReels = createLazySection(() => import('./sections/PersonalizedReelsSection.jsx'), 'personalized-reels', {}, 9);
    // "Made free in your browser": counts plus caption looks, scenes and transitions (follows the reels).
    const freeStyles = createLazySection(() => import('./sections/FreeStylesSection.jsx'), 'free-styles', {}, 9);
    // NEW: product demo + studio demos (click-to-play, additive).
    const productDemo = createLazySection(() => import('./sections/ProductDemoSection.jsx'), 'product-demo', {}, 1);
    const promoVideos = createLazySection(() => import('./sections/PromoVideosSection.jsx'), 'promo-videos', {}, 3);
    const studioDemos = createLazySection(() => import('./sections/StudioDemosSection.jsx'), 'studio-demos', {}, 3);
    // Timeline Editor feature demos: one clip per feature with the guide's explanation (same look as the studio demos).
    const timelineDemos = createLazySection(() => import('./sections/TimelineEditorShowcase.jsx'), 'timeline-editor-demos', {}, 2);
    // The Personalization modal: hero film, group films and one clip per feature.
    const personalizationShowcase = createLazySection(() => import('./sections/PersonalizationShowcaseSection.jsx'), 'personalization-showcase', {}, 2);
    const personalizationTour = createLazySection(() => import('./sections/PersonalizationTourSection.jsx'), 'personalization-tour', {}, 4);
    // NEW: video analytics & Retarget walkthrough (click-to-play, additive).
    const videoAnalytics = createLazySection(() => import('./sections/VideoAnalyticsRetargetSection.jsx'), 'video-analytics', {}, 4);
    container.appendChild(personalizedStats); // NEW: right under the hero, where personalized video is explained
    container.appendChild(scrollingStrip);
    container.appendChild(hookSection);
    container.appendChild(personalizationShowcase);
    container.appendChild(personalizedReels); // before/after personalization, high on the page
    container.appendChild(freeStyles); // what the Personalization modal can mix, rendered free in the browser
    container.appendChild(productDemo);     // NEW
    container.appendChild(timelineDemos);   // NEW: Timeline Editor feature demos, right after the product demo
    container.appendChild(promoVideos);     // NEW
    container.appendChild(aiWorkflow);      // NEW
    container.appendChild(sixEngines);
    container.appendChild(appsGrid);
    container.appendChild(studioDemos);     // NEW
    // Eager (not lazy) so the guide links are in the page from the start, for crawlers.
    // Optional sections: a failure here must not replace the whole landing page with the error screen.
    try {
      const { StudioGoalsSection } = await import('./sections/StudioGoalsSection.jsx');
      container.appendChild(StudioGoalsSection());
    } catch (err) {
      console.error('[Landing] Studio goals section failed:', err);
    }
    container.appendChild(personalizationTour); // NEW
    container.appendChild(videoAnalytics);  // NEW
    container.appendChild(madeWith);        // NEW
    container.appendChild(ugcShowcase);     // NEW
    container.appendChild(features);
    container.appendChild(videoGallery);    // NEW
    container.appendChild(academyShowcase); // NEW
    container.appendChild(repoVideoShowcase); // NEW
    container.appendChild(problem);
    container.appendChild(workflow);
    container.appendChild(comparison);
    container.appendChild(valueStack);
    container.appendChild(agency);
    container.appendChild(offer);
    container.appendChild(finalCTA);
    // Footer links, not a landing section. Not lazy: the links should be in the page from the start, for crawlers.
    try {
      const { StudioGuidesSection } = await import('./sections/StudioGuidesSection.jsx');
      container.appendChild(StudioGuidesSection());
    } catch (err) {
      console.error('[Landing] Footer directory failed:', err);
    }
    // Expandable personalize sidebar on every demo template card (additive; opt out with data-no-personalize).
    // Lazy and best-effort: the landing page works without it.
    import('../demos/personalizeRails.js')
      .then((m) => m.startPersonalizeRails())
      .catch((err) => console.warn('[Landing] Personalize sidebars failed to load:', err));
  } catch (error) {
    console.error('Error rendering landing page:', error);
    container.innerHTML = `
      <section class="relative py-32 px-4 text-center bg-[#020205] min-h-screen flex items-center justify-center">
        <div class="container mx-auto max-w-3xl">
          <h1 class="text-4xl md:text-6xl text-white mb-6">Smart Video AI Studio</h1>
          <p class="text-xl text-gray-400 mb-4">Something went wrong loading the page.</p>
          <button onclick="window.location.reload()" class="px-6 py-3 bg-cyan-400 text-black font-semibold rounded hover:bg-cyan-300 transition">Try Again</button>
        </div>
      </section>
    `;
  }
  return container;
}
