// Mounts the public demo pages (/demos and /demos/<slug>): no app shell, no sign-in.
// Same HTML the build prerenders (scripts/build-studio-guides.mjs).
import { GUIDES, GUIDES_BY_CATEGORY, getGuide } from '../../data/studioGuides.js';
import DEMO_STEPS from '../../data/demoSteps.json';
import { GUIDE_CSS, wireTourVideo } from './renderGuide.js';
import { demoVideo, demoHead, demosHubHead, renderDemoHtml, renderDemosHubHtml } from './renderDemo.js';
import { applyHead } from './mountGuidePage.js';

/** @param {HTMLElement} app  @param {string} slug  '' for the hub */
export function mountDemoPage(app, slug) {
  if (!document.getElementById('studio-guide-css')) {
    const style = document.createElement('style');
    style.id = 'studio-guide-css';
    style.textContent = GUIDE_CSS;
    document.head.appendChild(style);
  }
  const found = slug ? getGuide(slug) : null;
  const guide = found && demoVideo(found) ? found : null;
  if (slug && !guide) window.history.replaceState(null, '', '/demos/');
  app.innerHTML = guide
    ? renderDemoHtml(guide, DEMO_STEPS[guide.slug], GUIDES.length, GUIDES_BY_CATEGORY)
    : renderDemosHubHtml(GUIDES_BY_CATEGORY, GUIDES.length, slug);
  wireTourVideo(app);
  applyHead(guide ? demoHead(guide, window.location.origin) : demosHubHead(window.location.origin, GUIDES_BY_CATEGORY));
  const hash = window.location.hash.slice(1);
  if (hash && !hash.startsWith('/')) document.getElementById(hash)?.scrollIntoView();
  else window.scrollTo(0, 0);
}
