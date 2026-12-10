// SmartVideo AI partners page (/partners/).
//
// The whole homepage, section for section and in the same order, with the partner program
// worked in. The homepage's own customer prices are taken out; the launch prices come back in
// through PricingSection, read from /launch/config.js:
//   - the homepage sections are the very same components, so the look stays identical;
//     scrubPricing() removes their price badges, price stats, price copy and checkout buttons,
//   - partner sections (PartnerSections.js) sit between them in the homepage's style,
//   - the homepage's offer section is left out; the prize pool takes its place, and the final
//     call to action becomes the partner join section.

import { ALL_APPS, APP_COUNT } from '../landing/appsData.js';
import { addGlobalStyles } from '../landing/LandingPage.jsx';
import { scrubPricing, rewireButton, findPriceText } from './scrubPricing.js';
import { COMMISSION_RATE, PRIZE_POOL } from './partnersData.js';
import { goToSignup, PartnerLaunchBar } from './PartnerSections.js';

const ctx = { goToSignup };
const partnerSection = (name) => () => import('./PartnerSections.js').then((m) => ({ default: m[name] }));

function setHeadTags() {
  document.title = 'SmartVideo AI Partners | Earn 50% Sharing the AI Video Studio';
  const meta = (selector, attrs) => {
    let el = document.head.querySelector(selector);
    if (!el) {
      el = document.createElement(selector.startsWith('link') ? 'link' : 'meta');
      document.head.appendChild(el);
    }
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  };
  meta('meta[name="description"]', { name: 'description', content: 'Join the SmartVideo AI partner program: earn 50% on every sale, compete for a launch prize pool and promote with a ready-made kit and a 3-day email warm-up we send for you.' });
  meta('meta[name="robots"]', { name: 'robots', content: 'noindex, nofollow' });
}

function createLazySection(importFn, sectionId, props = {}, index = 0) {
  const placeholder = document.createElement('div');
  placeholder.id = 'section-' + sectionId;
  placeholder.className = 'min-h-[200px] flex items-center justify-center';
  placeholder.innerHTML = '<div class="animate-spin w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full"></div>';

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      observer.unobserve(placeholder);
      importFn().then((module) => {
        let section;
        if (module.default) {
          section = props.apps ? module.default({ apps: props.apps }) : module.default(props);
        } else if (module.AppsGridSection) {
          section = module.AppsGridSection({ apps: ALL_APPS });
        } else {
          const fnName = Object.keys(module).find((k) => k.includes('Section') || k.includes('Page'));
          section = fnName ? module[fnName](props) : module[Object.keys(module)[0]](props);
        }
        if (!section || typeof section.appendChild !== 'function') {
          throw new Error('Section ' + sectionId + ' returned invalid value: ' + typeof section);
        }
        scrubPricing(section, sectionId, ctx);
        section.classList.add('animate-in');
        const staggerIndex = Math.min(index, 10);
        if (staggerIndex > 0) section.classList.add('stagger-' + staggerIndex);
        section.querySelectorAll('button').forEach((btn) => btn.classList.add('btn-enhanced'));
        placeholder.replaceWith(section);
        requestAnimationFrame(() => section.classList.add('visible'));
      }).catch((err) => {
        console.error('[Partners] Failed to load section:', sectionId, err);
        placeholder.innerHTML = '<div class="text-red-400">Failed to load section</div>';
      });
    });
  }, { rootMargin: '200px' });
  observer.observe(placeholder);
  return placeholder;
}

/** Same as the homepage's demoteLegacyHero: one <h1> per page. */
function demoteLegacyHero(heroEl) {
  heroEl.removeAttribute('role');
  heroEl.setAttribute('aria-labelledby', 'hero-headline');
  const legacyHeadline = heroEl.querySelector('h1#hero-headline');
  if (!legacyHeadline) return;
  const replacement = document.createElement('h2');
  for (const attribute of Array.from(legacyHeadline.attributes)) replacement.setAttribute(attribute.name, attribute.value);
  while (legacyHeadline.firstChild) replacement.appendChild(legacyHeadline.firstChild);
  legacyHeadline.replaceWith(replacement);
}

/** The homepage header, with the partner signup in place of "Get Started". */
function partnerizeHeader(header) {
  const cta = Array.from(header.querySelectorAll('a')).find((a) => a.getAttribute('href') === '/signup');
  if (!cta) return;
  cta.textContent = 'Get affiliate link';
  cta.setAttribute('href', '#partner-join');
  cta.addEventListener('click', (e) => { e.preventDefault(); goToSignup(); });
}

/** The cinematic hero, with partner copy and the signup in place of the checkout. */
function partnerizeCinematicHero(hero) {
  const eyebrow = Array.from(hero.querySelectorAll('span')).find((s) => s.textContent.trim() === 'AI Creative Personalization Platform');
  if (eyebrow) eyebrow.textContent = 'SmartVideo AI Partner Program';

  const h1 = hero.querySelector('#mmx-hero-headline');
  if (h1) {
    h1.innerHTML = `Earn ${COMMISSION_RATE} sharing<br/><span class="italic text-cyan-400">the AI video studio.</span>`;
    h1.style.fontSize = 'clamp(2.5rem, 6.5vw, 4.5rem)';
  }

  const intro = h1?.nextElementSibling;
  if (intro && intro.tagName === 'P') {
    intro.textContent = 'SmartVideo AI turns one sentence into finished videos, images, voices and avatars. Send it to your audience, earn on every sale you refer, and compete for a launch prize pool on top.';
  }

  const primary = rewireButton(hero.querySelector('[data-mmx-hero-primary]'), 'Become a Partner', goToSignup);
  const ctaRow = primary?.parentElement;
  if (ctaRow) {
    // The partner labels are longer than the homepage's, so keep each button on one line.
    ctaRow.querySelectorAll('button').forEach((b) => b.classList.add('whitespace-nowrap'));
    const fine = document.createElement('p');
    fine.className = 'mt-4 text-sm text-gray-400';
    fine.textContent = 'Free to join · Paid after the refund window · Swipes and banners included';
    ctaRow.after(fine);
  }

  const stats = hero.querySelector('dl');
  if (stats) {
    const stat = (value, label, sr) => `
      <div>
        <dt class="sr-only">${sr}</dt>
        <dd>
          <span class="block text-2xl font-black text-white sm:text-3xl">${value}</span>
          <span class="mt-0.5 block text-xs uppercase tracking-[0.14em] text-gray-500">${label}</span>
        </dd>
      </div>`;
    const divider = '<div class="h-9 w-px bg-white/10" aria-hidden="true"></div>';
    // Three stats instead of the homepage's two, so tighten the gap to keep them on one line.
    stats.classList.replace('gap-x-10', 'gap-x-8');
    stats.innerHTML = [
      stat(COMMISSION_RATE, 'Commission', 'Partner commission'),
      stat(`$${PRIZE_POOL.toLocaleString('en-US')}`, 'Prize Pool', 'Launch prize pool'),
      stat(APP_COUNT, 'Studios', 'Studios your audience gets'),
    ].join(divider);
  }
}

/** The original hero: its "Start building" button has no target on the homepage; here it signs up. */
function partnerizeLegacyHero(hero) {
  scrubPricing(hero, 'hero', ctx);
  const start = hero.querySelector('#hero-cta-start');
  if (start) start.addEventListener('click', goToSignup);
}

export default async function PartnersPage() {
  addGlobalStyles();
  setHeadTags();

  const container = document.createElement('div');
  container.className = 'landing-page partners-page min-h-screen bg-[#020205]';
  container.setAttribute('lang', document.documentElement.lang || 'en');
  container.setAttribute('dir', document.documentElement.dir || 'ltr');

  try {
    container.appendChild(PartnerLaunchBar());

    const { LandingHeader } = await import('../landing/common/Header.jsx');
    const header = LandingHeader();
    partnerizeHeader(header);
    container.appendChild(header);

    const { CinematicVideoHero } = await import('../landing/sections/CinematicVideoHero.jsx');
    const cinematicHero = CinematicVideoHero();
    partnerizeCinematicHero(cinematicHero);
    container.appendChild(cinematicHero);

    const { HeroSection } = await import('../landing/sections/HeroSection.jsx');
    const hero = HeroSection();
    demoteLegacyHero(hero);
    partnerizeLegacyHero(hero);
    hero.classList.add('animate-in', 'stagger-0');
    container.appendChild(hero);
    requestAnimationFrame(() => hero.classList.add('visible'));

    const { FeaturesSection } = await import('../landing/sections/FeaturesSection.jsx');
    const features = scrubPricing(FeaturesSection(), 'features', ctx);

    const L = (file, id, index, props) => createLazySection(() => import(`../landing/sections/${file}.jsx`), id, props, index);
    const P = (name, id, index) => createLazySection(partnerSection(name), id, {}, index);

    // Homepage order, with the partner sections (★) worked in and the offer section left out.
    [
      L('ScrollingAppStrip', 'scrolling', 0),
      L('HookSection', 'hook', 1),
      P('WhySection', 'partner-why', 2), // ★
      L('PersonalizedReelsSection', 'personalized-reels', 9),
      L('FreeStylesSection', 'free-styles', 9),
      L('ProductDemoSection', 'product-demo', 1),
      P('BriefVideoSection', 'partner-brief', 2), // ★
      L('TimelineEditorShowcase', 'timeline-editor-demos', 2),
      L('MinimaxWorkflowSection', 'ai-workflow', 2),
      L('SixEnginesSection', 'engines', 2),
      L('AppsGridSection', 'apps', 3, { apps: ALL_APPS }),
      L('StudioDemosSection', 'studio-demos', 3),
      L('PersonalizationTourSection', 'personalization-tour', 4),
      L('VideoAnalyticsRetargetSection', 'video-analytics', 4),
      L('MadeWithSmartVideo', 'made-with', 4),
      L('UGCDemoShowcase', 'ugc', 5),
      features,
      L('AIVideoGallery', 'gallery', 6),
      L('AcademyVideoShowcase', 'academy', 7),
      L('ShowcaseRepoVideo', 'repo-video', 8),
      L('ProblemSection', 'problem', 6),
      L('WorkflowSection', 'workflow', 7),
      P('WarmupSection', 'partner-warmup', 7), // ★
      L('ComparisonSection', 'comparison', 8),
      P('CalendarSection', 'partner-dates', 8), // ★
      L('ValueStackSection', 'value', 9),
      L('AgencySection', 'agency', 10),
      P('PricingSection', 'partner-pricing', 10), // ★ launch prices + estimator, from /launch/config.js
      P('PrizesSection', 'partner-prizes', 11), // ★ in place of the homepage's offer section
      P('TermsSection', 'partner-terms', 11), // ★
      P('KitSection', 'partner-kit', 11), // ★
      P('FaqSection', 'partner-faq', 12), // ★
      P('PartnerJoinSection', 'partner-join-section', 12), // ★ the homepage's final CTA, as the join section
    ].forEach((node) => container.appendChild(node));

    // Some sections add markup after they first render (headings, late stats). Scrub those too.
    new MutationObserver((mutations) => {
      mutations.forEach((m) => m.addedNodes.forEach((node) => {
        if (node.nodeType === 1 && node.querySelector?.('span')) scrubPricing(node, null, ctx);
      }));
    }).observe(container, { childList: true, subtree: true });

    // Development check: list any text that still reads like a price.
    if (import.meta.env?.DEV) {
      window.__partnersPriceCheck = () => findPriceText(container);
    }
  } catch (error) {
    console.error('Error rendering partners page:', error);
    container.innerHTML = `
      <section class="relative py-32 px-4 text-center bg-[#020205] min-h-screen flex items-center justify-center">
        <div class="container mx-auto max-w-3xl">
          <h1 class="text-4xl md:text-6xl text-white mb-6">SmartVideo AI Partners</h1>
          <p class="text-xl text-gray-400 mb-4">Something went wrong loading the page.</p>
          <button onclick="window.location.reload()" class="px-6 py-3 bg-cyan-400 text-black font-semibold rounded hover:bg-cyan-300 transition">Try Again</button>
        </div>
      </section>
    `;
  }
  return container;
}
