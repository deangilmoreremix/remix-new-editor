// #/smartsocial-demo: the public demo for SmartSocial (calendar, composer, Bulk Create and approvals, all on made-up sample data).
// The React demo is mounted into this plain-JS page element, like #/thumbnail-demo. No sign-in, no network, nothing saved or posted.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import SmartSocialDemo from './smartsocial-demo/SmartSocialDemo.tsx';
import { SMARTSOCIAL_OPEN_URL, SMARTSOCIAL_HOST, SMARTSOCIAL_NAME, applySmartSocialIcons } from './guides/renderSmartSocial.js';

export function SmartSocialDemoPage() {
  const page = document.createElement('div');
  page.className = 'w-full h-full overflow-y-auto bg-[#0b0d12]';
  page.setAttribute('data-page', 'smartsocial-demo');
  const host = document.createElement('div');
  page.appendChild(host);
  // Branding: SmartVideo AI's own name, tab title, SmartSocial favicon, return link and Terms/Privacy/support links. Undone on leave.
  const previousTitle = document.title;
  const previousIcons = [...document.head.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]')];
  document.title = `Try ${SMARTSOCIAL_NAME}: demo | ${SMARTSOCIAL_HOST.name}`;
  applySmartSocialIcons();
  let root = createRoot(host);
  flushSync(() => root.render(React.createElement(SmartSocialDemo, {
    openUrl: SMARTSOCIAL_OPEN_URL, aboutUrl: '/smartsocial/', hostName: SMARTSOCIAL_HOST.name, homeUrl: SMARTSOCIAL_HOST.home,
    legal: { termsUrl: SMARTSOCIAL_HOST.termsUrl, privacyUrl: SMARTSOCIAL_HOST.privacyUrl, supportUrl: SMARTSOCIAL_HOST.supportUrl },
  })));
  page.cleanup = () => {
    document.title = previousTitle;
    document.head.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach((l) => l.remove());
    previousIcons.forEach((l) => document.head.appendChild(l));
     const r = root; root = null; setTimeout(() => { try { r?.unmount(); } catch { /* already gone */ } }, 0); };
  return page;
}
