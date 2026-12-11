// Mounts the public legal pages (/privacy, /terms). Same HTML the build prerenders
// (scripts/build-studio-guides.mjs), so crawlers and the app see identical content.
import GUIDE_INDEX from '../../data/studioGuideIndex.json'; // small generated index, not the full guide data
import { getLegalPage } from '../../data/legalPages.js';
import { GUIDE_CSS, LEGAL_CSS, renderLegalHtml, legalHead } from './renderGuide.js';
import { applyHead } from './mountGuidePage.js';

/** @param {HTMLElement} app  @param {'privacy'|'terms'} slug */
export function mountLegalPage(app, slug) {
  const page = getLegalPage(slug);
  if (!page) return;
  if (!document.getElementById('legal-page-css')) {
    const style = document.createElement('style');
    style.id = 'legal-page-css';
    style.textContent = GUIDE_CSS + LEGAL_CSS;
    document.head.appendChild(style);
  }
  app.innerHTML = renderLegalHtml(page, GUIDE_INDEX.reduce((n, c) => n + c.guides.length, 0), GUIDE_INDEX);
  applyHead(legalHead(page, window.location.origin));
  const hash = window.location.hash.slice(1);
  if (hash && !hash.startsWith('/')) document.getElementById(hash)?.scrollIntoView();
  else window.scrollTo(0, 0);
}
