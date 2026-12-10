// Entry for the standalone /partners/ site (built by vite.partners.config.js, deployed to its own
// Netlify site). Same idea as the landing branch in main.js: no router, no sign-in shell.
import './style.css';
import { SITE } from './partners-standalone/routerShim.js';

// Header and section links point at in-app routes (/image, /signin, /apps...). Those live on
// smartvid.app, not on this site, so send them there. "#" and /launch/ + /partners/ links stay.
const STAYS_HERE = /^\/(launch|partners)(\/|$)/;
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented && !a.closest('header, nav')) return;
  const href = a.getAttribute('href');
  if (!href || !href.startsWith('/') || href.startsWith('//') || STAYS_HERE.test(href)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  window.location.href = SITE + href;
}, true);

import('./components/partners/PartnersPage.jsx')
  .then(({ default: PartnersPage }) => PartnersPage())
  .then((page) => document.getElementById('app').appendChild(page))
  .catch((error) => console.error('[Partners] failed to start', error));
