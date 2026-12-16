// Shared UI atoms for the MiniMax H3 landing sections.
//
// Keeps CTA routing in exactly one place and matches the existing landing page
// design language (cyan-400 accent on #020205, white/5 glass surfaces,
// font-black headlines with an italic cyan emphasis span).

import { navigate } from '../../../../lib/router.js';
import { getCreateTarget } from '../../../../data/minimaxH3Demos.js';

let stylesInjected = false;

/**
 * Injects the small amount of CSS the MiniMax sections need that Tailwind
 * utilities cannot express (reveal transitions, snap carousel, hidden
 * scrollbars, hover-scrub affordances). Injected once per page.
 */
export function injectMinimaxStyles() {
  if (stylesInjected || typeof document === 'undefined') return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.id = 'mmx-styles';
  style.textContent = `
    /* Instant tooltip for the studio letter buttons (T C F V I P). */
    /* A global button rule sets overflow:hidden, which clipped the tooltip inside the 28px circle. */
    .mmx-tip { overflow: visible !important; }
    .mmx-tip::after {
      content: attr(data-mmx-tip);
      position: absolute;
      bottom: calc(100% + 8px);
      left: 50%;
      transform: translate(-50%, 4px);
      top: auto;
      height: auto;
      width: max-content;
      max-width: 200px;
      padding: 5px 9px;
      border-radius: 8px;
      background: rgba(8, 10, 14, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #fff;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0;
      text-transform: none;
      line-height: 1.3;
      text-align: center;
      white-space: normal;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.15s ease, transform 0.15s ease;
      z-index: 30;
    }
    .mmx-tip:hover::after,
    .mmx-tip:focus-visible::after {
      opacity: 1;
      transform: translate(-50%, 0);
    }

    /* Edge icons anchor their tooltip inward so the card's overflow clip never cuts it. */
    .mmx-tip:first-child::after { left: 0; transform: translate(0, 4px); }
    .mmx-tip:first-child:hover::after,
    .mmx-tip:first-child:focus-visible::after { transform: translate(0, 0); }
    .mmx-tip:last-child::after { left: auto; right: 0; transform: translate(0, 4px); }
    .mmx-tip:last-child:hover::after,
    .mmx-tip:last-child:focus-visible::after { transform: translate(0, 0); }

    /* Caption above the T C F V I P row explaining what the letters are. */
    [data-mmx-studio-icons],
    [data-repo-studio-icons],
    [data-gtm-studio-icons] {
      flex-wrap: wrap;
      row-gap: 6px;
    }
    [data-mmx-studio-icons]::before,
    [data-repo-studio-icons]::before,
    [data-gtm-studio-icons]::before {
      content: 'Create this video in a studio';
      flex-basis: 100%;
      text-align: center;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: rgba(255, 255, 255, 0.38);
    }

    .mmx-reveal {
      opacity: 0;
      transform: translateY(24px);
      transition: opacity 0.7s cubic-bezier(0.22, 1, 0.36, 1),
                  transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
      will-change: opacity, transform;
    }
    .mmx-reveal.mmx-revealed {
      opacity: 1;
      transform: translateY(0);
    }

    /* Cinematic media frame: crisp dark edge, no heavy borders or glow. */
    .mmx-frame {
      isolation: isolate;
      background-color: #05070b;
      transform: translateZ(0);
    }
    .mmx-frame video,
    .mmx-frame img {
      -webkit-user-select: none;
      user-select: none;
    }

    .mmx-card {
      transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1),
                  border-color 0.4s ease,
                  background-color 0.4s ease;
    }
    @media (hover: hover) and (pointer: fine) {
      .mmx-card:hover { transform: translateY(-4px); }
      .mmx-card:hover .mmx-frame img { transform: scale(1.03); }
    }
    .mmx-frame img { transition: transform 0.7s cubic-bezier(0.22, 1, 0.36, 1); }

    .mmx-card:focus-within {
      border-color: rgba(34, 211, 238, 0.45);
    }

    /* Mobile snap carousel */
    .mmx-scroller {
      scroll-snap-type: x mandatory;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: none;
      overscroll-behavior-x: contain;
    }
    .mmx-scroller::-webkit-scrollbar { display: none; }
    .mmx-snap { scroll-snap-align: center; }

    /* Prompt modal */
    .mmx-modal-backdrop {
      opacity: 0;
      transition: opacity 0.25s ease;
    }
    .mmx-modal-backdrop.mmx-open { opacity: 1; }
    .mmx-modal-panel {
      opacity: 0;
      transform: translateY(16px) scale(0.985);
      transition: opacity 0.3s cubic-bezier(0.22, 1, 0.36, 1),
                  transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .mmx-modal-backdrop.mmx-open .mmx-modal-panel {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    .mmx-prompt-scroll {
      scrollbar-width: thin;
      scrollbar-color: rgba(34, 211, 238, 0.3) transparent;
    }
    .mmx-prompt-scroll::-webkit-scrollbar { width: 8px; }
    .mmx-prompt-scroll::-webkit-scrollbar-track { background: transparent; }
    .mmx-prompt-scroll::-webkit-scrollbar-thumb {
      background: rgba(255,255,255,0.14);
      border-radius: 9999px;
    }

    /* Workflow chips pulse in sequence (section 3) */
    @keyframes mmxChipPulse {
      0%, 100% { border-color: rgba(255,255,255,0.10); background-color: rgba(255,255,255,0.04); }
      50%      { border-color: rgba(34,211,238,0.55); background-color: rgba(34,211,238,0.10); }
    }
    .mmx-chip-active {
      animation: mmxChipPulse 2.4s ease-in-out infinite;
    }

    /* RepoShowcase filterable grid */
    @keyframes mmxPop {
      from { opacity: 0; transform: translateY(10px) scale(0.985); }
      to   { opacity: 1; transform: none; }
    }
    .mmx-card.mmx-pop { animation: mmxPop 0.42s cubic-bezier(0.22, 1, 0.36, 1) both; }
    .mmx-filter-tab, .mmx-filter-model { cursor: pointer; }
    .mmx-filter-tab:focus-visible,
    .mmx-filter-model:focus-visible {
      outline: none;
      box-shadow: 0 0 0 2px rgba(34, 211, 238, 0.5);
    }

    @media (prefers-reduced-motion: reduce) {
      .mmx-card.mmx-pop { animation: none; }
      .mmx-reveal { opacity: 1 !important; transform: none !important; transition: none !important; }
      .mmx-card, .mmx-frame img { transition: none !important; }
      .mmx-card:hover { transform: none !important; }
      .mmx-chip-active { animation: none !important; border-color: rgba(34,211,238,0.45) !important; }
      .mmx-modal-backdrop, .mmx-modal-panel { transition: none !important; }
    }
  `;
  document.head.appendChild(style);
}

/* ------------------------------------------------------------------- CTA links */

/**
 * The standalone landing route never calls initRouter() (src/main.js returns
 * early before the app shell is built), so the in-app navigate() is a no-op
 * there. Detect a live router by the app shell's content area.
 */
function routerIsMounted() {
  return typeof document !== 'undefined' && !!document.getElementById('content-area');
}

/**
 * Sends the visitor to a studio.
 *
 * Inside the app shell we use the hash router. From the standalone landing page
 * we do a real page load so main.js can boot the shell and route — the same
 * approach the existing auth pages use (see landing/SignUpPage.jsx).
 */
export function goToRoute(route, params = {}) {
  if (routerIsMounted()) {
    navigate(route, { ...params, public: '1' });
    return;
  }
  const query = new URLSearchParams({ ...params, public: '1' }).toString();
  const target = query ? `/${route}?${query}` : `/${route}`;

  // On the standalone landing page the in-app router is not mounted, so
  // we fall back to a full page load so main.js can boot the app shell
  // and route.
  //
  // Only when the target differs from the current URL by hash alone does the
  // browser treat it as same-document (the landing page would stay mounted), so
  // only then do we force a reload. Reloading unconditionally cancelled the
  // pending navigation and sent the visitor back to the landing page, so the
  // studio never opened and the staged prompt was never used.
  const next = new URL(target, window.location.origin);
  const hashOnly = next.pathname === window.location.pathname && next.search === window.location.search;
  window.location.href = target;
  if (hashOnly) {
    setTimeout(() => window.location.reload(), 0);
  }
}


/**
 * "Create This Style" CTA.
 *
 * Rendered as a real anchor so it is bookmarkable and middle-click friendly,
 * but a primary click stages a studio prefill (prompt + model + aspect ratio)
 * and navigates in-app so the destination studio opens pre-filled. A plain
 * `/commercial` request would 404 on the server (hash router), and even within
 * the SPA the studio only reads the prefill we stage here.
 */
/**
 * These studios are landing pages that never read a staged prompt or the
 * `template`/`prompt` URL params, so a demo sent there opened empty. Video
 * Studio does read them, so send those demos there instead.
 */
const PROMPTLESS_STUDIOS = new Set(['commercial', 'influencer', 'ai-vfx']);

function withPromptStudio(target) {
  if (!target || !PROMPTLESS_STUDIOS.has(target.route)) return target;
  return {
    ...target,
    route: 'video',
    href: typeof target.href === 'string' ? target.href.replace(/#\/[^?#]*$/, '#/video') : target.href,
  };
}

export function createStyleLink(demo, options = {}) {
  const { label = 'Create This Style', variant = 'primary', block = false, getTarget, loadPrompt, model, autoGenerate } = options;
  const target = withPromptStudio(getTarget ? getTarget(demo) : getCreateTarget(demo));

  const link = document.createElement('a');
  link.href = target.href;
  link.dataset.mmxCta = 'create-style';
  link.dataset.mmxRoute = target.route;

  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020205]';

  const variants = {
    primary:
      'px-4 py-2 bg-transparent border-l-2 border-r border-t border-b border-white/12 text-white/85 hover:border-l-cyan-400/60 hover:border-r-cyan-400/50 hover:border-t-cyan-400/50 hover:border-b-cyan-400/50 hover:text-white hover:shadow-[0_0_16px_rgba(217,255,0,0.08)]',
    ghost:
      'px-4 py-2 bg-transparent border border-white/12 text-white/85 hover:border-cyan-400/50 hover:text-white hover:shadow-[0_0_12px_rgba(217,255,0,0.06)]',
    quiet:
      'px-0 py-0 text-cyan-400 hover:text-cyan-300 underline-offset-4 hover:underline',
  };

  link.className = `${base} ${variants[variant] || variants.primary} ${block ? 'w-full' : ''}`.trim();
  link.innerHTML = `
    <span>${escapeHtml(label)}</span>
    <svg class="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"/>
    </svg>`;
  link.setAttribute('aria-label', `${label}: ${demo.title}`);

  link.addEventListener('click', async (event) => {
    // Preserve modifier-click / middle-click behaviour (open in new tab).
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    // Stage the prefill and route in-app with the full prompt text.
    const { stageStudioPrefill } = await import('../../../../lib/studioPrefill.js');
    const route = target.route;
    // Load the prompt text if a loader was provided
    let promptText = '';
    if (loadPrompt && typeof loadPrompt === 'function') {
      try {
        promptText = await loadPrompt(demo.slug) || '';
      } catch { /* ignore prompt load failure */ }
    }
    stageStudioPrefill({
      route,
      prompt: promptText,
      model: model || '',
      params: target.params || {},
      ref: target.params?.ref || 'minimax-h3',
      autoGenerate: Boolean(autoGenerate),
    });
    // Navigate with params so the studio can resolve the template from the URL.
    // Use goToRoute (not navigate): on the standalone landing page the
    // in-app router is never mounted (main.js returns early), so navigate()
    // is a no-op; goToRoute falls back to a full page load there.
    goToRoute(route, target.params || {});
  });

  return link;
}

/**
 * Small studio icon button — used on showcase cards to jump directly into
 * a specific studio with the demo's template pre-loaded.
 *
 * Each icon is a 28×28 round button with a 1-2 char label. The click
 * handler uses goToRoute so it works for both hash-routed studios and
 * the path-routed TemplateStudio (`template/{templateId}`).
 */
const STUDIO_NAMES = {
  'cinema-template': 'Cinema Template Studio',
  cinema: 'Cinema Studio',
  video: 'Video Studio',
  image: 'Image Studio',
  templates: 'Template Studio',
};

/** Tooltip text: every letter creates this video in a different studio. */
function studioTip(route, fallback) {
  if (route === 'personalize') return 'Personalize this demo with your own brand';
  if (route && route.startsWith('template/')) return 'Create this video in Template Studio';
  if (STUDIO_NAMES[route]) return `Create this video in ${STUDIO_NAMES[route]}`;
  return fallback || route;
}

export function createStudioIcon(demo, options = {}) {
  const { route, params = {}, label, title, loadPrompt } = options;
  const isPersonalize = route === 'personalize';

  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.mmxCta = 'studio-icon';
  button.dataset.mmxRoute = route;
  // Instant CSS tooltip (see .mmx-tip in injectMinimaxStyles); a native
  // `title` would show a second, delayed one on top of it.
  const tip = studioTip(route, title);
  button.dataset.mmxTip = tip;
  button.setAttribute('aria-label', tip);
  if (isPersonalize) button.setAttribute('aria-haspopup', 'dialog');

  const base =
    'mmx-tip relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/12 text-[10px] font-bold uppercase tracking-tight text-white/70 transition-all duration-200 hover:border-cyan-400/60 hover:text-cyan-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020205]';

  button.className = base;
  button.textContent = label;

  button.addEventListener('click', async () => {
    if (route === 'image') {
      // Image Studio redirects `?template=` demos whose model isn't an image model
      // to the template page. Hand the prompt over through the staged prefill
      // instead, so it always opens Image Studio with the prompt filled in.
      let promptText = demo.prompt || '';
      if (!promptText && typeof loadPrompt === 'function') {
        try { promptText = (await loadPrompt(demo.slug)) || ''; } catch { promptText = ''; }
      }
      const { template: _template, ...rest } = params;
      if (promptText) {
        const { stageStudioPrefill } = await import('../../../../lib/studioPrefill.js');
        stageStudioPrefill({ route: 'image', prompt: promptText, params: {}, ref: params.ref || 'landing-demo' });
        const { prompt: _prompt, ...withoutPrompt } = rest;
        goToRoute(route, withoutPrompt);
      } else {
        goToRoute(route, rest);
      }
      return;
    }
    if (!isPersonalize) {
      goToRoute(route, params);
      return;
    }
    // P: same flow as the "Personalize This Demo" button — load the prompt,
    // then open the personalization studio with the demo's video.
    let prompt = demo.prompt || '';
    if (!prompt && typeof loadPrompt === 'function') {
      try { prompt = (await loadPrompt(demo.slug)) || ''; } catch { prompt = ''; }
    }
    const { openDemoPersonalization } = await import('../../../../features/personalization/mount.jsx');
    openDemoPersonalization({ ...demo, prompt }, {
      access: routerIsMounted() ? 'authenticated' : 'anonymous',
      trigger: button,
    });
  });

  return button;
}

/**
 * "Personalize This Demo" (OpenHiggsBolt DemoTemplateActions). Same markup and
 * classes as the "View Prompt" button next to it. Opens the personalization
 * modal for this demo: anonymously on the standalone landing page (no Clerk
 * there, like OpenHiggsBolt's `?demo=1`), signed-in inside the app.
 */
export function createPersonalizeButton(demo, options = {}) {
  const { label = 'Personalize This Demo', variant = 'ghost', loadPrompt } = options;

  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.mmxCta = 'personalize';
  button.dataset.mmxSlug = demo.slug;

  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020205]';
  const variants = {
    ghost: 'px-4 py-2 bg-transparent border border-white/10 text-white/75 hover:border-white/25 hover:text-white hover:shadow-[0_0_10px_rgba(255,255,255,0.04)]',
    quiet: 'text-white/60 hover:text-white',
  };

  button.className = `${base} ${variants[variant] || variants.ghost}`;
  button.innerHTML = `
    <svg class="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/>
    </svg>
    <span>${escapeHtml(label)}</span>`;
  button.setAttribute('aria-label', `Personalize the ${demo.title} demo`);
  button.setAttribute('aria-haspopup', 'dialog');

  button.addEventListener('click', async () => {
    let prompt = demo.prompt || '';
    if (!prompt && typeof loadPrompt === 'function') {
      try { prompt = (await loadPrompt(demo.slug)) || ''; } catch { prompt = ''; }
    }
    const { openDemoPersonalization } = await import('../../../../features/personalization/mount.jsx');
    openDemoPersonalization({ ...demo, prompt }, {
      access: routerIsMounted() ? 'authenticated' : 'anonymous',
      trigger: button,
    });
  });

  return button;
}

/** "View Prompt" trigger — a real <button>, never a div with a handler. */
export function createViewPromptButton(demo, onOpen, options = {}) {
  const { label = 'View Prompt', variant = 'ghost' } = options;

  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.mmxCta = 'view-prompt';
  button.dataset.mmxSlug = demo.slug;

  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020205]';
  const variants = {
    ghost: 'px-4 py-2 bg-transparent border border-white/10 text-white/75 hover:border-white/25 hover:text-white hover:shadow-[0_0_10px_rgba(255,255,255,0.04)]',
    quiet: 'text-white/60 hover:text-white',
  };

  button.className = `${base} ${variants[variant] || variants.ghost}`;
  button.innerHTML = `
    <svg class="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 6h9M8 12h9M8 18h5M4 6h.01M4 12h.01M4 18h.01"/>
    </svg>
    <span>${escapeHtml(label)}</span>`;
  button.setAttribute('aria-label', `View the full generation prompt for ${demo.title}`);
  button.setAttribute('aria-haspopup', 'dialog');

  button.addEventListener('click', () => onOpen(demo, button, options));

  registerDemo(button, demo, options);

  return button;
}

/* ------------------------------------------------- demo detail (click the video) */

// Every card's View Prompt button registers its demo here. That gives the detail view the list of
// demos on the page for "Related demos", and lets a click on a card's video open that card's detail
// view with the same options (prompt loader, model, create target) its buttons already use.
const demoEntries = new Map(); // `${source}|${slug}` -> { demo, options }
const buttonEntries = new WeakMap(); // View Prompt button -> { demo, options }
let clickThroughInstalled = false;

export const getRegisteredDemos = () => [...demoEntries.values()];

function registerDemo(button, demo, options) {
  const entry = { demo, options };
  demoEntries.set(`${demo._source || demo.sourceRepo || ''}|${demo.slug}`, entry);
  buttonEntries.set(button, entry);
  installDemoClickThrough();
}

// Taps on these keep doing what they do: the sound button, links, the personalize rail and its stage.
const CLICK_THROUGH_SKIP = 'button, a, input, textarea, select, label, [data-pz-rail], [data-pz-stage-root], [role="dialog"]';

function entryForClick(target) {
  if (!(target instanceof Element) || target.closest(CLICK_THROUGH_SKIP)) return null;
  const card = target.closest('.mmx-frame')?.closest('.mmx-card');
  const trigger = card?.querySelector('[data-mmx-cta="view-prompt"]');
  const entry = trigger && buttonEntries.get(trigger);
  return entry ? { entry, trigger } : null;
}

function installDemoClickThrough() {
  if (clickThroughInstalled || typeof document === 'undefined') return;
  clickThroughInstalled = true;

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const hit = entryForClick(event.target);
    if (!hit) return;
    import('./DemoDetailView.js')
      .then((m) => m.openDemoDetail(hit.entry.demo, hit.trigger, hit.entry.options))
      .catch(() => {});
  });

  // A pointer cursor on the videos that open the detail view, set the first time one is hovered.
  document.addEventListener('pointerover', (event) => {
    const hit = entryForClick(event.target);
    const frame = hit && event.target.closest('.mmx-frame');
    if (frame && frame.style.cursor !== 'pointer') frame.style.cursor = 'pointer';
  });
}

/* --------------------------------------------------------------------- atoms */

export function categoryBadge(text, options = {}) {
  const { tone = 'cyan' } = options;
  const tones = {
    cyan: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300',
    neutral: 'border-white/12 bg-white/5 text-white/70',
    // Academy source badge. `--color-accent` (#a855f7) lives in variables.css
    // :root but is not registered in global.css @theme, so there is no
    // `border-accent`/`bg-accent` utility — arbitrary properties keep the badge
    // token-driven without relying on an opacity modifier over a CSS var.
    purple:
      '[border-color:color-mix(in_srgb,var(--color-accent)_30%,transparent)] [background-color:color-mix(in_srgb,var(--color-accent)_12%,transparent)] [color:var(--color-accent)]',
  };
  return `<span class="inline-flex items-center rounded-full border ${tones[tone] || tones.cyan} px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]">${escapeHtml(text)}</span>`;
}

export function metaPill(text) {
  return `<span class="inline-flex items-center rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white/80 backdrop-blur-sm">${escapeHtml(text)}</span>`;
}

/**
 * Section heading in the established landing style: small cyan eyebrow, a
 * font-black headline where the accent clause is italic cyan, then a subtitle.
 */
export function sectionHeading({ eyebrow, title, accent, subtitle, id, align = 'center' }) {
  const alignment = align === 'left' ? 'text-left' : 'text-center mx-auto';
  return `
    <div class="mmx-reveal ${alignment} max-w-3xl ${align === 'center' ? 'mb-14' : 'mb-10'}">
      ${
        eyebrow
          ? `<div class="-mx-0.5 mb-5 flex flex-wrap items-center justify-center gap-2.5">
                <div class="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/[0.07] px-4 py-1.5">
                 <span class="h-1.5 w-1.5 rounded-full bg-cyan-400"></span>
                 <span class="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300">${escapeHtml(eyebrow)}</span>
               </div>
               <div class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/[0.08] px-3 py-1">
                 <span class="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
                 <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-300">Lifetime Offer</span>
                 <span class="text-[9px] font-bold text-emerald-400">$199</span>
               </div>
             </div>`
          : ''
      }
      <h2 ${id ? `id="${id}"` : ''} class="text-3xl font-black leading-[1.08] tracking-tight text-white md:text-4xl lg:text-5xl">
        ${escapeHtml(title)}${accent ? `<br/><span class="italic text-cyan-400">${escapeHtml(accent)}</span>` : ''}
      </h2>
      ${subtitle ? `<p class="mt-5 text-base leading-relaxed text-gray-400 md:text-lg">${escapeHtml(subtitle)}</p>` : ''}
    </div>`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
