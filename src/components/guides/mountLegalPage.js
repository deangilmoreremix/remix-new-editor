// Mounts the public legal pages (/privacy, /terms). Same HTML the build prerenders
// (scripts/build-studio-guides.mjs), so crawlers and the app see identical content.
import { GUIDES, GUIDES_BY_CATEGORY } from '../../data/studioGuides.js';
import { getLegalPage } from '../../data/legalPages.js';
import { GUIDE_CSS, LEGAL_CSS, renderLegalHtml, legalHead } from './renderGuide.js';
import { applyHead } from './mountGuidePage.js';

/** @param {HTMLElement} app  @param {'privacy'|'terms'} slug */
export function mountLegalPage(app, slug) {
  const page = getLegalPage(slug);
  if (!page) return;
  if (!document.getElementById('studio-guide-css')) {
    const style = document.createElement('style');
    style.id = 'studio-guide-css';
    style.textContent = GUIDE_CSS + LEGAL_CSS;
    document.head.appendChild(style);
  }
  app.innerHTML = renderLegalHtml(page, GUIDES.length, GUIDES_BY_CATEGORY);
  applyHead(legalHead(page, window.location.origin));
  const hash = window.location.hash.slice(1);
  if (hash && !hash.startsWith('/')) document.getElementById(hash)?.scrollIntoView();
  else window.scrollTo(0, 0);
}
