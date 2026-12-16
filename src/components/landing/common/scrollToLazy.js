// Smooth-scroll to a landing section that may still be lazy-loaded: scroll to the real
// section if present, else to its placeholder (#section-<lazyId>), and again as it loads.
import { prefersReducedMotion } from './landingVideo.js';

export function scrollToLazySection(sectionId, lazyId) {
  const go = () => {
    const target = document.getElementById(sectionId) || document.getElementById(`section-${lazyId}`);
    if (target) target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };
  go();
  // Re-scroll as lazy sections load, but stop as soon as the user scrolls or presses a key themselves.
  const timers = [setTimeout(go, 500), setTimeout(go, 1400)];
  const cancel = () => {
    timers.forEach(clearTimeout);
    ['wheel', 'touchstart', 'keydown'].forEach((t) => window.removeEventListener(t, cancel));
  };
  ['wheel', 'touchstart', 'keydown'].forEach((t) => window.addEventListener(t, cancel, { once: true, passive: true }));
  setTimeout(cancel, 1500);
}

/** Make an in-page link (a[href="#id"]) scroll to a lazy section instead of jumping to a missing target. */
export function wireLazyAnchor(link, sectionId, lazyId) {
  if (!link) return;
  link.addEventListener('click', (e) => {
    // Leave Ctrl/Cmd/Shift/Alt-clicks and non-primary buttons to the browser (open in a new tab or window).
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    scrollToLazySection(sectionId, lazyId);
  });
}
