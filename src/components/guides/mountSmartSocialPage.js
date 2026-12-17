// Mounts the public SmartSocial page (/smartsocial). Same HTML the build prerenders (scripts/build-studio-guides.mjs).
import { renderSmartSocialHtml, SMARTSOCIAL_CSS, smartsocialHead, applySmartSocialIcons } from './renderSmartSocial.js';
import { applyHead } from './mountGuidePage.js';

/** @param {HTMLElement} app */
export function mountSmartSocialPage(app) {
  if (!document.getElementById('smartsocial-page-css')) {
    const style = document.createElement('style');
    style.id = 'smartsocial-page-css';
    style.textContent = SMARTSOCIAL_CSS;
    document.head.appendChild(style);
  }
  app.innerHTML = renderSmartSocialHtml();
  applyHead(smartsocialHead(window.location.origin));
  applySmartSocialIcons();
  const hash = window.location.hash.slice(1);
  if (hash && !hash.startsWith('/')) document.getElementById(hash)?.scrollIntoView();
  else window.scrollTo(0, 0);
}
