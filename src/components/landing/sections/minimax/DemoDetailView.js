// Demo detail view: opens when a visitor clicks a demo video on the landing page.
//
// The same page as the OpenHiggsBolt /demo/<slug> view: the clip full size, tags, title, the
// model / duration / aspect facts, the full generation prompt, Copy Prompt, Create This Style and
// Personalize This Demo, and a "Related demos" panel whose thumbnails show the clip.
//
// It is a full-screen overlay that scrolls itself (the page behind is locked, the overlay is not).
// Escape and "Back to all demos" close it, Tab stays inside it, and focus goes back to whatever
// opened it. Related demos switch the view in place.

import { MINIMAX_MODEL, formatDuration, ratioToNumber, loadDemoPrompt as loadMiniMaxDemoPrompt } from '../../../../data/minimaxH3Demos.js';
import { createMediaFrame } from './mediaFrame.js';
import { createStyleLink, createPersonalizeButton, escapeHtml, injectMinimaxStyles, getRegisteredDemos } from './ui.js';
import { aspectLabel, pickRelatedDemos } from './relatedDemos.js';
import { createDemoPlayer, personalizeTourFor, allPromos, formatDuration as formatTourDuration } from '../../common/demoPlayer.js';

const FOCUSABLE = ['a[href]', 'button:not([disabled])', 'textarea', 'input', 'select', 'video[controls]', '[tabindex]:not([tabindex="-1"])'].join(',');
const RASTER_POSTER = /\.(jpe?g|png|webp|avif|gif)(\?|#|$)/i;
const COPY_ICON = '<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2v-2m-6-4h8a2 2 0 002-2V5a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>';

let active = null;

function lockScroll() {
  const { body } = document;
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  body.dataset.mmxDetailPrevOverflow = body.style.overflow || '';
  body.dataset.mmxDetailPrevPadding = body.style.paddingRight || '';
  body.style.overflow = 'hidden';
  if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;
}

function unlockScroll() {
  const { body } = document;
  body.style.overflow = body.dataset.mmxDetailPrevOverflow || '';
  body.style.paddingRight = body.dataset.mmxDetailPrevPadding || '';
  delete body.dataset.mmxDetailPrevOverflow;
  delete body.dataset.mmxDetailPrevPadding;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    area.remove();
    return ok;
  }
}

/** Related-card thumbnail: the real poster when there is one, otherwise a muted frame of the clip. */
function thumbHtml(demo) {
  if (demo.posterSrc && RASTER_POSTER.test(demo.posterSrc)) {
    return `<img src="${escapeHtml(demo.posterSrc)}" alt="" loading="lazy" class="h-full w-full object-cover">`;
  }
  const poster = demo.posterSrc ? ` poster="${escapeHtml(demo.posterSrc)}"` : '';
  return `<video src="${escapeHtml(demo.videoSrc)}#t=0.5"${poster} muted loop playsinline preload="metadata" aria-hidden="true" tabindex="-1" data-related-thumb="video" class="h-full w-full object-cover"></video>`;
}

/**
 * @param {object} demo         the demo that was clicked
 * @param {HTMLElement} trigger element that opened it (focus returns here)
 * @param {object} [options]    { loadPrompt, model, getTarget }, the same options the card's View Prompt button uses
 */
export function openDemoDetail(demo, trigger, options = {}) {
  injectMinimaxStyles();
  if (active) active.close(true);

  const overlay = document.createElement('div');
  overlay.className = 'mmx-modal-backdrop fixed inset-0 z-[125] overflow-y-auto bg-[#050505] text-white';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.dataset.mmxDetail = demo.slug;
  overlay.tabIndex = -1;
  overlay.style.overscrollBehavior = 'contain';

  const previouslyFocused = trigger || document.activeElement;
  let frame = null;
  let howTo = null;
  let promoPlayers = [];
  let closed = false;
  let current = { demo, options };
  let renderToken = 0;

  const cleanupFrame = () => {
    howTo?.stop?.();
    howTo = null;
    promoPlayers.forEach((player) => player?.stop?.());
    promoPlayers = [];
    if (!frame) return;
    frame.cleanup?.();
    frame.remove();
    frame = null;
  };

  function render(entry, { focusTop = false } = {}) {
    current = entry;
    const d = entry.demo;
    const opts = entry.options || {};
    const loadPrompt = opts.loadPrompt || loadMiniMaxDemoPrompt;
    const token = ++renderToken;
    cleanupFrame();

    const related = pickRelatedDemos(d, getRegisteredDemos());
    const tour = personalizeTourFor();
    const promos = allPromos();
    const ratio = ratioToNumber(d.aspectRatio);
    const tags = (d.tags || []).slice(0, 4);
    overlay.setAttribute('aria-labelledby', `mmx-detail-title-${d.slug}`);

    overlay.innerHTML = `
      <main class="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div class="mb-6">
          <button type="button" data-mmx-detail-close class="inline-flex items-center gap-2 text-sm font-medium text-white/70 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70">&larr; Back to all demos</button>
        </div>
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div class="lg:col-span-8">
            <div class="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.02]">
              <div data-mmx-detail-player class="relative mx-auto w-full bg-black" style="aspect-ratio:${ratio};max-height:70vh"></div>
              <div class="p-5 sm:p-6">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">${escapeHtml(d.category || 'Demo')}</span>
                  ${tags.map((t) => `<span class="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-white/70">${escapeHtml(t)}</span>`).join('')}
                </div>
                <h2 id="mmx-detail-title-${escapeHtml(d.slug)}" class="mt-4 text-2xl font-black text-white sm:text-3xl">${escapeHtml(d.title)}</h2>
                ${d.useCase ? `<p class="mt-2 text-sm leading-6 text-white/65">${escapeHtml(d.useCase)}</p>` : ''}
                <dl class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  ${[['Model', opts.model || MINIMAX_MODEL], ['Duration', formatDuration(d)], ['Aspect', aspectLabel(d.aspectRatio) || '—'], ['Category', d.category || '—']]
                    .map(([k, v]) => `<div class="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5"><dt class="text-[11px] uppercase tracking-wider text-white/40">${escapeHtml(k)}</dt><dd class="mt-0.5 truncate text-sm font-semibold text-white/90">${escapeHtml(v)}</dd></div>`).join('')}
                </dl>
                <div class="mt-5">
                  <h3 class="text-xs font-semibold uppercase tracking-[0.25em] text-white/40">Full generation prompt</h3>
                  <div data-mmx-detail-prompt class="mt-2 rounded-2xl border border-white/10 bg-black/40 p-4 text-[13px] leading-6 text-white/80" aria-live="polite" aria-busy="true">
                    <div class="space-y-2"><div class="h-3 w-11/12 animate-pulse rounded bg-white/8"></div><div class="h-3 w-full animate-pulse rounded bg-white/8"></div><div class="h-3 w-9/12 animate-pulse rounded bg-white/8"></div></div>
                  </div>
                </div>
                <div data-mmx-detail-actions class="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <button type="button" data-mmx-detail-copy disabled class="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 disabled:cursor-not-allowed disabled:opacity-50">${COPY_ICON}<span data-mmx-detail-copy-label>Copy Prompt</span></button>
                </div>
              </div>
            </div>
          </div>
          <div class="lg:col-span-4">
          <aside aria-labelledby="mmx-detail-related-title">
            <div class="rounded-3xl border border-white/10 bg-white/[0.02] p-5">
              <h3 id="mmx-detail-related-title" class="text-sm font-semibold uppercase tracking-[0.25em] text-white/50">Related demos</h3>
              ${related.length
                ? `<div class="mt-4 grid grid-cols-2 gap-3">${related
                    .map((r, i) => `
                    <button type="button" data-mmx-related="${i}" aria-label="View related demo: ${escapeHtml(r.demo.title)}" class="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left transition hover:border-white/20 hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70">
                      <div class="aspect-video w-full overflow-hidden rounded-xl bg-black/40">${thumbHtml(r.demo)}</div>
                      <p class="mt-2 line-clamp-2 text-xs font-semibold leading-5 text-white/85">${escapeHtml(r.demo.title)}</p>
                      <p class="mt-1 text-[11px] text-white/50">${escapeHtml(aspectLabel(r.demo.aspectRatio) || 'Demo')}</p>
                    </button>`).join('')}</div>`
                : '<p class="mt-4 text-sm text-white/50">No related demos yet.</p>'}
            </div>
          </aside>
            ${tour ? `<section aria-labelledby="mmx-detail-howto-title" class="mt-6 rounded-3xl border border-white/10 bg-white/[0.02] p-5" data-mmx-howto-card>
              <h3 id="mmx-detail-howto-title" class="text-sm font-semibold uppercase tracking-[0.25em] text-white/50">How personalizing works</h3>
              <p class="mt-2 text-xs leading-5 text-white/55">Find a business, add its logo and name, compare, and download. ${escapeHtml(formatTourDuration(tour.seconds))}, with captions.</p>
              <div data-mmx-howto class="mt-4 overflow-hidden rounded-2xl"></div>
            </section>` : ''}
            ${promos.length ? `<section aria-labelledby="mmx-detail-promos-title" class="mt-6 rounded-3xl border border-white/10 bg-white/[0.02] p-5" data-mmx-promos-card>
              <h3 id="mmx-detail-promos-title" class="text-sm font-semibold uppercase tracking-[0.25em] text-white/50">Product overviews</h3>
              <p class="mt-2 text-xs leading-5 text-white/55">Short, narrated walkthroughs of the products behind these demos.</p>
              ${promos.map((promo) => `<div class="mt-4" data-mmx-promo-item>
                <div data-mmx-promo="${escapeHtml(promo.slug)}" class="overflow-hidden rounded-2xl"></div>
                <p class="mt-2 text-sm font-semibold text-white">${escapeHtml(promo.name)} <span class="font-normal text-white/50">· ${escapeHtml(formatTourDuration(promo.seconds))}</span></p>
                <a href="/studios/${escapeHtml(promo.slug)}/" class="mt-1 inline-block text-xs text-[#d9ff00] hover:underline">See the full guide &rarr;</a>
              </div>`).join('')}
            </section>` : ''}
        </div>
        </div>
      </main>`;

    // Player.
    const host = overlay.querySelector('[data-mmx-detail-player]');
    frame = createMediaFrame(d, { mode: 'inview', priority: true, ariaLabel: `${d.title} preview`, className: 'absolute inset-0 h-full w-full', objectFit: 'contain' });
    host.appendChild(frame);

    // The Personalization chapter of the platform tour; nothing downloads until it is played.
    const howToHost = overlay.querySelector('[data-mmx-howto]');
    if (howToHost && tour) {
      howTo = createDemoPlayer({ label: tour.name, poster: tour.poster, src: tour.mp4, captions: tour.captions, start: tour.start, end: tour.end });
      howToHost.appendChild(howTo);
    }

    // The three promo videos; each is a click-to-play player, so nothing downloads until played.
    promos.forEach((promo) => {
      const promoHost = overlay.querySelector(`[data-mmx-promo="${promo.slug}"]`);
      if (!promoHost) return;
      const player = createDemoPlayer({ label: `${promo.name} promo video`, poster: promo.poster, src: promo.mp4, captions: promo.captions });
      promoPlayers.push(player);
      promoHost.appendChild(player);
    });

    // Create This Style + Personalize This Demo (the same buttons the card and View Prompt use).
    const actions = overlay.querySelector('[data-mmx-detail-actions]');
    actions.appendChild(createStyleLink(d, { label: 'Create This Style', variant: 'primary', getTarget: opts.getTarget, loadPrompt, model: opts.model }));
    actions.appendChild(createPersonalizeButton(d, { loadPrompt }));

    // Prompt + copy.
    const promptBox = overlay.querySelector('[data-mmx-detail-prompt]');
    const copyBtn = overlay.querySelector('[data-mmx-detail-copy]');
    const copyLabel = overlay.querySelector('[data-mmx-detail-copy-label]');
    let promptText = '';
    Promise.resolve(d.prompt ? d.prompt : loadPrompt(d.slug))
      .then((text) => {
        if (token !== renderToken || closed) return;
        promptText = text || '';
        promptBox.removeAttribute('aria-busy');
        if (!promptText) { promptBox.innerHTML = '<p class="text-white/50">Prompt text is not available for this demo.</p>'; return; }
        promptBox.innerHTML = `<p class="whitespace-pre-wrap break-words font-mono">${escapeHtml(promptText)}</p>`;
        copyBtn.disabled = false;
      })
      .catch(() => {
        if (token !== renderToken || closed) return;
        promptBox.removeAttribute('aria-busy');
        promptBox.innerHTML = '<p class="text-red-400/80">Could not load the prompt. Please try again.</p>';
      });
    copyBtn.addEventListener('click', async () => {
      if (!promptText) return;
      const ok = await copyText(promptText);
      copyLabel.textContent = ok ? 'Copied' : 'Copy failed';
      setTimeout(() => { if (copyLabel.isConnected) copyLabel.textContent = 'Copy Prompt'; }, 1800);
    });

    // Related demos: a hover/focus preview, and a click switches this view to that demo.
    overlay.querySelectorAll('[data-mmx-related]').forEach((button) => {
      const entry2 = related[Number(button.dataset.mmxRelated)];
      const video = button.querySelector('video');
      if (video) {
        const play = () => { video.play?.()?.catch?.(() => {}); };
        const stop = () => { video.pause?.(); try { video.currentTime = 0.5; } catch { /* ignore */ } };
        button.addEventListener('mouseenter', play);
        button.addEventListener('mouseleave', stop);
        button.addEventListener('focus', play);
        button.addEventListener('blur', stop);
      }
      button.addEventListener('click', () => { render(entry2, { focusTop: true }); });
    });

    overlay.querySelector('[data-mmx-detail-close]').addEventListener('click', () => close());
    if (focusTop) {
      overlay.scrollTop = 0;
      overlay.querySelector('[data-mmx-detail-close]')?.focus({ preventScroll: true });
    }
  }

  function focusable() {
    return Array.from(overlay.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusable();
    if (!items.length) { event.preventDefault(); overlay.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === overlay)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function close(immediate = false) {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown, true);
    cleanupFrame();
    if (active && active.element === overlay) active = null;
    overlay.remove();
    unlockScroll();
    if (immediate) return;
    if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus({ preventScroll: true });
  }

  document.addEventListener('keydown', onKeyDown, true);
  lockScroll();
  render(current);
  document.body.appendChild(overlay);
  // `.mmx-modal-backdrop` starts at opacity 0 and only `.mmx-open` makes it visible; without this the view
  // is a transparent full-screen layer that blocks the page.
  overlay.classList.add('mmx-open');
  overlay.querySelector('[data-mmx-detail-close]')?.focus({ preventScroll: true });

  active = { element: overlay, close };
  return { close, element: overlay };
}
