// src/lib/brandLinks.js
// Real <a href> links between Brand Studio pages. A plain click navigates inside the app (no reload);
// ctrl/cmd/middle-click and "open in new tab" use the href as usual.

import { navigate } from './brandNavigation.js';
import { buildUrl } from './routeUrl.js';
import { isLinkableImage } from './brandUiHelpers.js';

export function spaLink(route, params = {}, { className = '', text = '' } = {}) {
  const a = document.createElement('a');
  a.href = buildUrl(route, params);
  if (className) a.className = className;
  if (text) a.textContent = text;
  a.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(route, params);
  });
  return a;
}

/**
 * Link to Animate with a frame preloaded (`/animate?image=&sourceType=&sourceId=&brandId=`). A frame that is not an
 * http(s) address (a local copy) cannot travel in a URL, so it is handed over through sessionStorage instead.
 */
export function animateLink({ image, sourceType, sourceId, brandId }, { className = '', text = 'Animate →' } = {}) {
  const params = { image, sourceType };
  if (sourceId) params.sourceId = sourceId;
  if (brandId) params.brandId = brandId;
  const a = spaLink('animate', params, { className, text });
  a.dataset.animateLink = '';
  if (!isLinkableImage(image)) {
    a.href = buildUrl('animate', brandId ? { brandId } : {});
    a.addEventListener('click', () => {
      try { sessionStorage.setItem('storyboard_animate_frame', JSON.stringify({ imageUrl: image, sourceType, sourceId })); } catch { /* storage unavailable */ }
    }, true);
  }
  return a;
}
