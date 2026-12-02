// Smooth-scroll to a landing section that may still be lazy-loaded: scroll to the real
// section if present, else to its placeholder (#section-<lazyId>), and again as it loads.
import { prefersReducedMotion } from './landingVideo.js';

export function scrollToLazySection(sectionId, lazyId) {
  const go = () => {
    const target = document.getElementById(sectionId) || document.getElementById(`section-${lazyId}`);
    if (target) target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };
  go();
  setTimeout(go, 500);
  setTimeout(go, 1400);
}

/** Make an in-page link (a[href="#id"]) scroll to a lazy section instead of jumping to a missing target. */
export function wireLazyAnchor(link, sectionId, lazyId) {
  if (!link) return;
  link.addEventListener('click', (e) => { e.preventDefault(); scrollToLazySection(sectionId, lazyId); });
}
