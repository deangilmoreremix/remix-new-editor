// personalizeRails.js
//
// Page-level controller: adds one expandable personalize sidebar to every demo
// TEMPLATE card on the page (the `.mmx-card` cards), and keeps the live
// overlays on their videos in sync with the shared store.
//
//     startPersonalizeRails()      // idempotent; call from any page with template cards
//
// Purely additive: it appends the sidebar inside each card's video frame and
// never edits a card's buttons, title or markup. Cards opt out with
// `data-no-personalize` on the card or its frame (before/after comparisons).
// Cards are found by selector, so no section needs to be edited to get one.

import { createOverlayManager, CARD_FRAME_SELECTOR } from './personalizeOverlayManager.js';
import { createPersonalizeRail } from './personalizeRail.js';
import { personalizeStore } from './personalizeStore.js';
import { onRouteChange } from '../../lib/routeUrl.js';

let running = null;

function applyOverlays(manager, { inputs, brand, enabled, view, splitPos }) {
  const next = { inputs, brand, view, splitPos };
  if (!enabled) manager.stop();
  else if (manager.isActive()) manager.update(next);
  else manager.start(next);
}

export function startPersonalizeRails({ root = document, store = personalizeStore } = {}) {
  if (running || typeof document === 'undefined') return;

  const manager = createOverlayManager({ root, onSplit: (pos) => store.setSplit(pos) });
  const rails = new Map(); // frame -> rail
  let timer = 0;

  const scan = () => {
    for (const frame of root.querySelectorAll(CARD_FRAME_SELECTOR)) {
      if (!rails.has(frame)) rails.set(frame, createPersonalizeRail(frame, { store }));
    }
    for (const [frame, rail] of rails) {
      if (!frame.isConnected || frame.closest('[data-no-personalize]')) { rail.destroy(); rails.delete(frame); }
    }
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(scan, 100); };

  const observer = new MutationObserver(schedule);
  observer.observe(root.body || root, { childList: true, subtree: true });

  const unsubscribe = store.subscribe((state) => applyOverlays(manager, state));
  const initial = store.get();
  if (initial.enabled === true) applyOverlays(manager, initial);
  scan();

  // SPA navigation: stop once the page no longer has template cards.
  const stopRoute = onRouteChange(() => {
    setTimeout(() => { if (running && !root.querySelector('.mmx-card')) stopPersonalizeRails(); }, 300);
  });

  running = { manager, rails, observer, unsubscribe, stopRoute, cancel: () => clearTimeout(timer) };
}

export function stopPersonalizeRails() {
  const r = running;
  if (!r) return;
  running = null;
  r.cancel();
  r.observer.disconnect();
  r.unsubscribe();
  r.stopRoute();
  r.manager.stop();
  r.rails.forEach((rail) => rail.destroy());
  r.rails.clear();
}

export function isPersonalizeRailsRunning() {
  return running !== null;
}
