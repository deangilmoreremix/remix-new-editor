// The Video Pages button for studios that do not show their own.
//
// Most studios put the inline Video Pages button (studioVideoPagesButton.js) in their action row. Some studios have
// none, and some only show theirs once there is a result. So that every studio has one, the router calls
// mountVideoPagesFallback() after each page loads. It adds the same button in the top-right corner of the studio's
// banner (createStudioHeader in lib/thumbnails.js), inline in a page's own [data-video-pages-slot] (for a studio whose
// top bar would cover the corner), or in the page's corner otherwise. It hides while the studio's own button is
// visible, so there are never two.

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
  // The button is outline-only (btn-personalize); a dark backing keeps it readable over the banner picture.
  const CORNER = 'position:absolute;top:12px;right:12px;z-index:20;border-radius:10px;background:rgba(10,10,10,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)';
  const INLINE = 'display:inline-flex;flex-shrink:0';
  wrap.appendChild(createStudioVideoPagesButton({ studioId }));

  let stopped = false;
  let queued = false;
  const sync = () => {
    queued = false;
    if (stopped) return;
    if (hasOwnVideoPagesButton(area)) { wrap.remove(); return; }
    const slot = area.querySelector('[data-video-pages-slot]');
    const banner = area.querySelector('[data-studio-header]');
    // A studio's own slot first, then its banner (it is `relative`), else the page's top-right corner.
    const host = slot && isShown(slot) ? slot : (banner && isShown(banner) ? banner : area);
    if (wrap.parentElement === host) return;
    wrap.style.cssText = host === slot ? INLINE : CORNER;
    if (host === slot) host.prepend(wrap); else host.appendChild(wrap);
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
