// #/smartsocial-demo: the public demo for SmartSocial (calendar, composer, Bulk Create and approvals, all on made-up sample data).
// The React demo is mounted into this plain-JS page element, like #/thumbnail-demo. No sign-in, no network, nothing saved or posted.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import SmartSocialDemo from './smartsocial-demo/SmartSocialDemo.tsx';
import { SMARTSOCIAL_OPEN_URL } from './guides/renderSmartSocial.js';

export function SmartSocialDemoPage() {
  const page = document.createElement('div');
  page.className = 'w-full h-full overflow-y-auto bg-[#0b0d12]';
  page.setAttribute('data-page', 'smartsocial-demo');
  const host = document.createElement('div');
  page.appendChild(host);
  let root = createRoot(host);
  flushSync(() => root.render(React.createElement(SmartSocialDemo, { openUrl: SMARTSOCIAL_OPEN_URL, aboutUrl: '/smartsocial/' })));
  page.cleanup = () => { const r = root; root = null; setTimeout(() => { try { r?.unmount(); } catch { /* already gone */ } }, 0); };
  return page;
}
