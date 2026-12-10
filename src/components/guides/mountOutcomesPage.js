// Mounts the Outcomes page (/outcomes). Same HTML the build prerenders
// (scripts/build-studio-guides.mjs), so crawlers and the app see identical content.
import GUIDE_INDEX from '../../data/studioGuideIndex.json'; // small generated index, not the full guide data
import GUIDE_VIDEOS from '../../data/guideVideos.json';
import { STUDIO_GOALS } from '../landing/studioGoals.js';
import { GUIDE_CSS, renderOutcomesHtml, outcomesHead } from './renderGuide.js';
import { applyHead } from './mountGuidePage.js';

/** @param {HTMLElement} app */
export function mountOutcomesPage(app) {
  if (!document.getElementById('outcomes-page-css')) {
    const style = document.createElement('style');
    style.id = 'outcomes-page-css';
    style.textContent = GUIDE_CSS;
    document.head.appendChild(style);
  }
  const total = GUIDE_INDEX.reduce((n, c) => n + c.guides.length, 0);
  app.innerHTML = renderOutcomesHtml(STUDIO_GOALS, GUIDE_INDEX, GUIDE_VIDEOS.studios, total);
  applyHead(outcomesHead(window.location.origin, STUDIO_GOALS, GUIDE_INDEX));
  const hash = window.location.hash.slice(1);
  if (hash && !hash.startsWith('/')) document.getElementById(hash)?.scrollIntoView();
  else window.scrollTo(0, 0);
}
