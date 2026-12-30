// Demo reel modal — opens the one long video that joins every studio tour.
//
// Contract (same as DemoPromptModal): Tab is trapped, Escape / backdrop / close button dismiss,
// focus returns to the trigger, the page behind is locked. Nothing is fetched until the modal is
// opened (preload="none" on the player), and closing stops the download.
// If the reel cannot be loaded the modal closes and `onUnavailable` runs (the hero uses it to fall
// back to scrolling to the showcase section).

import { DEMO_REEL } from '../../../data/demoReel.js';
import { escapeHtml, injectMinimaxStyles } from './minimax/ui.js';

const FOCUSABLE = ['a[href]', 'button:not([disabled])', 'video[controls]', '[tabindex]:not([tabindex="-1"])'].join(',');

let activeModal = null;

function clock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * @param {HTMLElement} [trigger] element that opened it (focus returns here)
 * @param {object} [options]
 * @param {object} [options.source] {src, poster, captions, chapters}; defaults to the studio-tour reel
 * @param {string} [options.title] heading shown above the video
 * @param {function(): void} [options.onUnavailable] called if the video fails to load
 */
export function openDemoReelModal(trigger, options = {}) {
  injectMinimaxStyles();
  const source = options.source || DEMO_REEL;
  const title = options.title || 'What you can make';
  if (activeModal) activeModal.close(true);

  const backdrop = document.createElement('div');
  backdrop.className =
    'mmx-modal-backdrop fixed inset-0 z-[120] flex items-center justify-center bg-black/90 p-0 backdrop-blur-sm sm:p-6';
  backdrop.dataset.demoReelModal = '';

  backdrop.innerHTML = `
    <div
      class="flex max-h-full w-full max-w-6xl flex-col overflow-y-auto overscroll-contain border border-white/10 bg-[#080a10] shadow-2xl shadow-black/60 sm:rounded-2xl lg:flex-row"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-reel-title"
    >
      <div class="flex min-w-0 flex-1 flex-col">
        <header class="flex shrink-0 items-center gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
          <h2 id="demo-reel-title" class="min-w-0 flex-1 truncate text-base font-bold text-white sm:text-lg">
            ${escapeHtml(title)}
          </h2>
          <button type="button" data-reel-close aria-label="Close video"
            class="shrink-0 rounded-lg border border-white/10 p-2 text-white/60 transition hover:border-white/25 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70">
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </header>
        <div class="relative aspect-[8/5] max-h-[55vh] w-full lg:max-h-[80vh] shrink-0 bg-black ${options.source ? 'rounded-xl border-2 border-lime-400 overflow-hidden' : ''}">
          <video data-reel-video class="absolute inset-0 h-full w-full" controls playsinline preload="none"
            poster="${escapeHtml(source.poster)}" crossorigin="anonymous">
            <source src="${escapeHtml(source.src)}" type="video/mp4">
            ${source.captions ? `<track kind="captions" srclang="en" label="English" src="${escapeHtml(source.captions)}" default>` : ''}
          </video>
        </div>
      </div>
      <nav class="relative hidden max-h-[28vh] min-h-[5rem] shrink-0 overflow-y-auto border-t border-white/10 lg:max-h-none lg:w-72 lg:overflow-visible lg:border-l lg:border-t-0"
           aria-label="Chapters" data-reel-chapters hidden>
        <div class="lg:absolute lg:inset-0 lg:overflow-y-auto">
          <p class="px-4 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Chapters</p>
          <ol data-reel-list class="pb-3"></ol>
        </div>
      </nav>
    </div>`;

  const panel = backdrop.querySelector('[role="dialog"]');
  const closeButton = backdrop.querySelector('[data-reel-close]');
  const video = backdrop.querySelector('[data-reel-video]');
  const nav = backdrop.querySelector('[data-reel-chapters]');
  const list = backdrop.querySelector('[data-reel-list]');

  let closed = false;
  let playedOnce = false;

  /* ------------------------------------------------------------ player + chapters */

  video.addEventListener('playing', () => { playedOnce = true; });
  // Only the video itself or its <source> failing means the reel is unavailable. A failed
  // captions <track> must not close the modal, so other children's errors are ignored.
  const onMediaError = (event) => {
    const { target } = event;
    if (target !== video && target.tagName !== 'SOURCE') return;
    if (playedOnce || closed) return;
    close(true);
    if (options.onUnavailable) options.onUnavailable();
  };
  video.addEventListener('error', onMediaError, true);

  fetch(source.chapters)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
    .then((reel) => {
      // Chapters with a non-numeric start time are dropped rather than rendered broken.
      const chapters = (reel.chapters || [])
        .map((c) => ({ title: c.title, start: Number(c.start) }))
        .filter((c) => Number.isFinite(c.start) && c.start >= 0);
      if (closed || !chapters.length) return;
      list.innerHTML = chapters
        .map(
          (c) => `<li><button type="button" data-start="${c.start}"
            class="flex w-full items-baseline border-0 bg-transparent justify-between gap-3 px-4 py-2 text-left text-sm text-white/75 transition hover:bg-white/5 hover:text-white focus:outline-none focus-visible:bg-white/10">
              <span class="truncate">${escapeHtml(c.title)}</span>
              <span class="shrink-0 font-mono text-xs text-white/35">${clock(c.start)}</span>
            </button></li>`
        )
        .join('');
      nav.hidden = false;
      nav.classList.remove('hidden');
      nav.classList.add('block');
    })
    .catch(() => { /* chapters are optional */ });

  list.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-start]');
    if (!button) return;
    video.currentTime = Number(button.dataset.start);
    video.play().catch(() => {});
  });

  /* ------------------------------------------------------------ focus + keyboard */

  const previouslyFocused = trigger || document.activeElement;

  function onKeyDown(event) {
    // Let the native video controls keep their own keys (space, arrows) — only Escape and Tab are ours.
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;

    const items = Array.from(panel.querySelectorAll(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onBackdropPointerDown(event) {
    if (event.target === backdrop) close();
  }

  // The modal lives on document.body, outside the router's page, so browser Back/Forward would
  // otherwise leave it (and its scroll lock and playing video) over the next page.
  const onNavigate = () => close(true);

  function close(immediate = false) {
    if (closed) return;
    closed = true;

    window.removeEventListener('popstate', onNavigate);
    window.removeEventListener('hashchange', onNavigate);
    document.removeEventListener('keydown', onKeyDown, true);
    backdrop.removeEventListener('pointerdown', onBackdropPointerDown);
    backdrop.classList.remove('mmx-open');
    if (activeModal && activeModal.element === backdrop) activeModal = null;

    // Stop playback and the download.
    video.pause();
    video.removeAttribute('src');
    video.querySelectorAll('source').forEach((s) => s.remove());
    video.load();

    const remove = () => {
      backdrop.remove();
      const { body } = document;
      body.style.overflow = body.dataset.reelPrevOverflow || '';
      body.style.paddingRight = body.dataset.reelPrevPadding || '';
      delete body.dataset.reelPrevOverflow;
      delete body.dataset.reelPrevPadding;
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
    if (immediate) remove();
    else setTimeout(remove, 220);
  }

  closeButton.addEventListener('click', () => close());
  backdrop.addEventListener('pointerdown', onBackdropPointerDown);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('popstate', onNavigate);
  window.addEventListener('hashchange', onNavigate);

  const { body } = document;
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  body.dataset.reelPrevOverflow = body.style.overflow || '';
  body.dataset.reelPrevPadding = body.style.paddingRight || '';
  body.style.overflow = 'hidden';
  if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;

  document.body.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('mmx-open'));

  // Start playing: the click that opened the modal counts as the user gesture.
  video.play().catch(() => { /* autoplay blocked: the poster + controls are shown */ });
  closeButton.focus({ preventScroll: true });

  activeModal = { element: backdrop, close };
  return { close };
}
