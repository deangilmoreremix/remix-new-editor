// Smooth-scroll to a landing section by id. Most landing sections are lazy-loaded: until the visitor scrolls near them
// the page holds a small placeholder (id "section-<name>") that is later replaced by the real section (id "<name>"),
// which changes the page height. So scroll to whichever exists now, and again shortly after, once it has loaded.
import { prefersReducedMotion } from './landingVideo.js';

export function scrollToSection(id) {
  const go = () => {
    const el = document.getElementById(id) || document.getElementById(`section-${id}`);
    if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    return Boolean(el);
  };
  const found = go();
  setTimeout(go, 500);
  setTimeout(go, 1400);
  return found;
}

/** Click handler for an <a href="#id"> that should scroll in place (the href stays, so it still works without scripts). */
export function onAnchorClick(id) {
  return (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    if (scrollToSection(id)) e.preventDefault();
  };
}
