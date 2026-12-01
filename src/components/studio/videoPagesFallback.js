// The Video Pages button for a studio whose action row is rendered by React.
//
// Most studios put the inline Video Pages button (studioVideoPagesButton.js) in their action row. A studio that cannot
// (SmartVideo Studio's React header) leaves an empty [data-video-pages-slot] and the router calls mountVideoPagesFallback()
// after the page loads, which puts the same button inline in that slot. There is no banner or page-corner button: a
// studio without a slot shows none. It hides while the studio's own button is visible, so there are never two.

import { createStudioVideoPagesButton } from './studioVideoPagesButton.js';

const OWN = '[data-studio-video-pages]';

const isShown = (el) => !!el && el.isConnected && el.getClientRects().length > 0
  && globalThis.getComputedStyle?.(el)?.visibility !== 'hidden';

/** Pure: does `root` show the studio's own Video Pages button? */
export function hasOwnVideoPagesButton(root) {
  return [...(root?.querySelectorAll?.(OWN) || [])].some((el) => !el.closest('[data-video-pages-fallback]') && isShown(el));
}

/**
 * @param {HTMLElement} area the router's content area (position: relative)
 * @param {string} studioId the route, passed to the button as the studio
 * @returns {{ stop(): void, sync(): void }}
 */
export function mountVideoPagesFallback(area, studioId) {
  if (!area || typeof document === 'undefined') return { stop() {}, sync() {} };
  const wrap = document.createElement('div');
  wrap.dataset.videoPagesFallback = '';
  const INLINE = 'display:inline-flex;flex-shrink:0';
  wrap.appendChild(createStudioVideoPagesButton({ studioId }));

  let stopped = false;
  let queued = false;
  const sync = () => {
    queued = false;
    if (stopped) return;
    if (hasOwnVideoPagesButton(area)) { wrap.remove(); return; }
    const slot = area.querySelector('[data-video-pages-slot]');
    if (!slot || !isShown(slot)) { wrap.remove(); return; }
    if (wrap.parentElement === slot) return;
    wrap.style.cssText = INLINE;
    slot.prepend(wrap);
  };
  // At most one check per 200ms: editors such as Timeline change styles every frame.
  const queue = () => { if (!queued) { queued = true; setTimeout(sync, 200); } };

  // Studios render in steps (React pages, results appearing), so keep the placement up to date.
  const observer = typeof MutationObserver === 'function' ? new MutationObserver((records) => {
    if (records.every((r) => wrap.contains(r.target) || r.target === wrap)) return;
    queue();
  }) : null;
  observer?.observe(area, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  sync();

  return {
    sync,
    stop() { stopped = true; observer?.disconnect(); wrap.remove(); },
  };
}
