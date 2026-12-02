// personalizeSidebarMount.js
//
// Vanilla-DOM entry point. Pages with demo videos (landing, studio guides) call
//
//     mountPersonalizeSidebar(pageEl)
//
// which adds a slim "Personalize" tab on the right edge (a few hundred bytes).
// React and the drawer load only when the tab is first clicked. Idempotent:
// a second call just re-targets the page element. The tab removes itself when
// the page it was mounted for leaves the DOM (SPA route change).

import { createOverlayManager } from './personalizeOverlayManager.js';
import { readDraft } from './personalizeDraft.js';
import { onRouteChange } from '../../lib/routeUrl.js';

const TAB_ID = 'sv-personalize-tab';
const HOST_ID = 'sv-personalize-host';

let current = null; // { pageEl, tab, host, root, api, overlays, stopRoute, open }

function applyOverlays(c, { inputs, brand, enabled }) {
  if (!enabled) { c.overlays.stop(); return; }
  if (c.overlays.isActive()) c.overlays.update({ inputs, brand });
  else c.overlays.start({ inputs, brand });
}

async function ensureDrawer(c) {
  if (c.api) return c.api;
  const [{ createRoot }, { createElement }, { PersonalizeSidebar }] = await Promise.all([
    import('react-dom/client'),
    import('react'),
    import('./PersonalizeSidebar.jsx'),
  ]);
  if (current !== c) return null; // torn down while loading
  c.host = document.createElement('div');
  c.host.id = HOST_ID;
  document.body.appendChild(c.host);
  c.root = createRoot(c.host);
  const onChange = (next) => { if (current === c) applyOverlays(c, next); };
  const onClose = () => setOpen(c, false);
  const onCta = async () => {
    const { personalizeDemoAsset } = await import('./personalizeDemo.js');
    const { getDemoBySlug } = await import('../../data/minimaxH3Demos.js');
    const { SHOWCASE_SLUGS } = await import('../../data/personalizationShowcase.js');
    const demo = getDemoBySlug(SHOWCASE_SLUGS[0]);
    setOpen(c, false);
    if (demo) personalizeDemoAsset(demo, { source: 'minimax', access: 'anonymous' });
  };
  c.api = {
    render(open) {
      c.root.render(createElement(PersonalizeSidebar, { open, onClose, onChange, onCta }));
    },
  };
  return c.api;
}

// The drawer is non-modal, so Escape closes it from anywhere on the page, not
// only while focus is inside it (the Auto-fill button drops focus when it
// disables during a lookup).
function onDocumentKeyDown(e) {
  if (e.key === 'Escape' && current?.open) setOpen(current, false);
}

function setOpen(c, open) {
  if (current !== c) return;
  c.open = open;
  document.removeEventListener('keydown', onDocumentKeyDown);
  if (open) document.addEventListener('keydown', onDocumentKeyDown);
  c.tab.hidden = open;
  c.tab.setAttribute('aria-expanded', String(open));
  c.api?.render(open);
  if (!open) c.tab.focus();
}

export function unmountPersonalizeSidebar() {
  const c = current;
  if (!c) return;
  current = null;
  document.removeEventListener('keydown', onDocumentKeyDown);
  c.stopRoute?.();
  c.overlays.stop();
  c.tab.remove();
  const { root, host } = c;
  if (root) Promise.resolve().then(() => { root.unmount(); host?.remove(); });
}

export function mountPersonalizeSidebar(pageEl = document.body) {
  if (typeof document === 'undefined') return;
  if (current) { current.pageEl = pageEl; return; }

  const tab = document.createElement('button');
  tab.id = TAB_ID;
  tab.type = 'button';
  tab.setAttribute('aria-controls', 'sv-personalize-drawer');
  tab.setAttribute('aria-expanded', 'false');
  tab.setAttribute('aria-label', 'Open personalization panel');
  tab.className = 'print:hidden fixed right-0 top-1/2 z-[90] -translate-y-1/2 rounded-l-xl border border-r-0 border-[#d9ff00]/60 bg-black/60 px-2 py-4 text-sm font-bold tracking-wide text-[#d9ff00] hover:border-[#d9ff00]';
  tab.style.writingMode = 'vertical-rl';
  tab.textContent = '✦ Personalize';

  const c = { pageEl, tab, host: null, root: null, api: null, open: false, overlays: createOverlayManager() };
  current = c;
  document.body.appendChild(tab);

  tab.addEventListener('click', async () => {
    if (!(await ensureDrawer(c))) return;
    setOpen(c, true);
  });

  // Overlays the visitor already turned on keep working on the next page.
  const draft = readDraft();
  if (draft.enabled === true) applyOverlays(c, draft);

  // Leave with the page: SPA navigation removes pageEl from the DOM. Checked
  // after a beat so a page that is about to re-mount us wins the race.
  c.stopRoute = onRouteChange(() => {
    setTimeout(() => { if (current === c && !c.pageEl.isConnected) unmountPersonalizeSidebar(); }, 250);
  });
}
