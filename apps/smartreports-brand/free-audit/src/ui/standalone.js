// The pod's own pages (the screens that were shown inside an iframe) are now thin starts for the one studio in studio/: this file builds the configuration for a
// page of the pod itself (same-origin API under /_gate/free-audit/api, the hand-over to the framing window through handoff.js) and mounts it.
// The audit and market pages load the studio modules as they are (/_gate/free-audit/studio/*); the video and Browser AI pages are bundles built from
// the same modules (video/build-video.mjs, browser-ai/build-ai.mjs), because React, Remotion and the model libraries need a bundler.
import { mountSmartReports } from './studio/index.js';

const BASE = '/_gate/free-audit';
const API = `${BASE}/api`;
const PAGES = { audit: BASE, market: `${BASE}/market`, video: `${BASE}/video`, ai: `${BASE}/ai` };

// The studio asks for ${api}/ai-config; the pod serves it beside the API, not under it.
const toPod = (url) => (String(url).split('?')[0] === `${API}/ai-config` ? `${BASE}/ai-config` : url);

/** `bundled` lists the screens this page carries itself; any other screen is opened as the pod's own page for it. */
export function start(view, { bundled = ['audit', 'market'], aiLoadEngine } = {}) {
  const app = document.getElementById('app');
  const q = new URLSearchParams(location.search);
  const hashId = /^#[a-f0-9]{32}$/.test(location.hash) ? location.hash.slice(1) : '';
  const params = { audit: q.get('url') || '', name: q.get('name') || '', place: q.get('place') || '', id: (q.get('id') || hashId || '').toLowerCase() };
  const handoff = () => window.SRHandoff;
  let handle = null;
  app.textContent = '';
  handle = mountSmartReports(app, {
    api: API,
    fetch: (url, init) => fetch(toPod(url), { credentials: 'same-origin', ...init }),
    openaiKey: () => '', // the pod's own pages use the key saved through the sign-in gateway
    // The pod's own pages keep their old ways: a report opens in its own tab (served with its own strict policy) and printing prints the page.
    openReport: (url) => { window.open(url, '_blank', 'noopener'); },
    printPage: () => { window.print(); },
    view,
    params,
    actions: () => (handoff() ? handoff().supported() : []),
    onAction: async ({ action, payload }) => (handoff() && handoff().send(action, payload) ? '' : 'That studio is not available here.'),
    onNavigate: (to, p, kind) => {
      if (kind === 'sync') { if (p && p.id) { try { history.replaceState(null, '', `#${p.id}`); } catch (e) { /* ignore */ } } return undefined; }
      if (bundled.indexOf(to) >= 0) return undefined;
      const id = p && p.id ? `?id=${encodeURIComponent(p.id)}` : '';
      const url = to === 'audit' && p && p.audit ? `${PAGES.audit}?url=${encodeURIComponent(p.audit)}` : `${PAGES[to]}${to === 'video' || to === 'ai' ? id : ''}${to === 'audit' && p && p.id ? `#${p.id}` : ''}`;
      location.assign(url);
      return false;
    },
    signIn: () => { /* the pod's own gateway handles sign-in */ },
    aiLoadEngine,
  });
  window.addEventListener('sr-host-actions', () => handle.refreshActions());
  if (handoff()) handoff().hello();
  return handle;
}

// The audit and market pages start themselves from the view named on their <main id="app" data-view="...">. (The bundles call start() themselves.)
const el = typeof document !== 'undefined' && document.getElementById('app');
if (el && el.dataset && el.dataset.autostart === '1') start(el.dataset.view || 'audit');
