// #/smartchat-demo: the public demo for SmartChat (chat to edit, cut the silences, review team and product library, all on made-up sample data).
// The React demo is mounted into this plain-JS page element, like #/smartsocial-demo. No sign-in, no network, nothing uploaded, edited or exported.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import SmartChatDemo from './smartchat-demo/SmartChatDemo.tsx';

export function SmartChatDemoPage() {
  const page = document.createElement('div');
  page.className = 'w-full h-full overflow-y-auto bg-[#0b0d12]';
  page.setAttribute('data-page', 'smartchat-demo');
  const host = document.createElement('div');
  page.appendChild(host);
  let root = createRoot(host);
  flushSync(() => root.render(React.createElement(SmartChatDemo, { openUrl: '/#/smartchat', aboutUrl: '/studios/smartchat/', accent: '#d9ff00', headerSrc: '/thumbnails/studios/smartchat.webp' })));
  page.cleanup = () => { const r = root; root = null; setTimeout(() => { try { r?.unmount(); } catch { /* already gone */ } }, 0); };
  return page;
}
