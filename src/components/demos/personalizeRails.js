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
// Frames come from createMediaFrame(), which starts these rails itself, so no
// section needs to be edited to get one.

import { createOverlayManager, eligibleFrames, inLandingScope, CARD_FRAME_SELECTOR } from './personalizeOverlayManager.js';
import { createPersonalizeRail } from './personalizeRail.js';
import { personalizeStore } from './personalizeStore.js';
import { C } from '../../features/personalization/shared/personalization/guided/tokens';
import { onRouteChange } from '../../lib/routeUrl.js';

let running = null;
let autoDemoDone = false;

/** Small status chip: confirms every demo on the page changed, and resets them. */
function createStatusChip(store, countRails) {
  const chip = document.createElement('div');
  chip.setAttribute('data-pz-chip', '');
  chip.setAttribute('role', 'status');
  Object.assign(chip.style, {
    position: 'fixed', left: '50%', bottom: '16px', transform: 'translateX(-50%)', zIndex: '60', display: 'none',
    alignItems: 'center', gap: '10px', padding: '7px 12px', borderRadius: '999px', font: '600 12px/1 system-ui, sans-serif',
    color: C.text, background: C.modal, border: `1px solid ${C.borderStrong}`, boxShadow: '0 6px 24px rgba(0,0,0,.45)',
  });
  const text = document.createElement('span');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset';
  Object.assign(reset.style, { background: 'none', border: '0', color: C.cyan, cursor: 'pointer', font: 'inherit', textDecoration: 'underline', padding: '0' });
  reset.addEventListener('click', () => store.clear());
  chip.append(text, reset);
  document.body.appendChild(chip);
  const sync = () => {
    const s = store.get();
    const n = countRails();
    chip.style.display = s.enabled === true && !s.demoing && n > 0 ? 'flex' : 'none';
    // Only write when it changed: a rewrite is a DOM mutation, which re-triggers the body observer and rescans forever.
    const label = `Showing your details on ${n} demo${n === 1 ? '' : 's'}`;
    if (text.textContent !== label) text.textContent = label;
  };
  return { el: chip, sync, destroy: () => chip.remove() };
}

function applyOverlays(manager, { inputs, brand, enabled, view, splitPos }) {
  const next = { inputs, brand, view, splitPos };
  if (!enabled) manager.stop();
  else if (manager.isActive()) manager.update(next);
  else manager.start(next);
}

const defaultPractice = (frame, store) =>
  import('../../features/personalization/practice/practiceMount.jsx').then((m) => m.openPractice(frame, store));

const defaultPreviewApprove = (frame, state, trigger) =>
  import('./personalizeHandoff.js').then((m) => m.openPreviewAndApprove(frame, state, trigger));

export function startPersonalizeRails({ root = document, store = personalizeStore, onPreviewApprove = defaultPreviewApprove, onPractice = defaultPractice } = {}) {
  if (running || typeof document === 'undefined') return;

  let chip = null;
  const manager = createOverlayManager({ root, onSplit: (pos) => store.setSplit(pos) });
  const rails = new Map(); // frame -> rail
  let timer = 0;

  const observers = new Map(); // one auto-demo observer per frame, so none outlives its frame
  const dropObserver = (frame) => { const o = observers.get(frame); if (o) { o.disconnect(); observers.delete(frame); } };
  const dropAllObservers = () => { for (const o of observers.values()) o.disconnect(); observers.clear(); };
  const scan = () => {
    for (const frame of eligibleFrames(root)) {
      if (!rails.has(frame)) {
        rails.set(frame, createPersonalizeRail(frame, { store, onPreviewApprove, onPractice }));
        watchForAutoDemo(frame);
      }
    }
    for (const [frame, rail] of rails) {
      if (!frame.isConnected || !inLandingScope(frame) || frame.closest('[data-no-personalize]')) { rail.destroy(); rails.delete(frame); dropObserver(frame); }
    }
    chip?.sync();
  };
  // First time a card is mostly on screen, show the effect once without the visitor doing anything.
  function watchForAutoDemo(frame) {
    if (autoDemoDone || typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting) || autoDemoDone) return;
      autoDemoDone = true;
      dropAllObservers(); // the demo plays once, so every other frame's observer is finished
      setTimeout(() => store.startDemo?.(), 1000);
    }, { threshold: 0.6 });
    observers.set(frame, io);
    io.observe(frame);
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(scan, 100); };

  const observer = new MutationObserver(schedule);
  observer.observe(root.body || root, { childList: true, subtree: true });

  chip = createStatusChip(store, () => rails.size);
  const unsubscribe = store.subscribe((state) => { applyOverlays(manager, state); chip.sync(); });
  const initial = store.get();
  if (initial.enabled === true) applyOverlays(manager, initial);
  scan();

  // SPA navigation: stop once the page no longer has template cards.
  const stopRoute = onRouteChange(() => {
    setTimeout(() => { if (running && !root.querySelector(CARD_FRAME_SELECTOR)) stopPersonalizeRails(); }, 300);
  });

  running = { chip, manager, rails, observer, unsubscribe, stopRoute, cancel: () => { clearTimeout(timer); dropAllObservers(); } };
}

export function stopPersonalizeRails() {
  autoDemoDone = false;
  const r = running;
  if (!r) return;
  running = null;
  r.cancel();
  r.observer.disconnect();
  r.unsubscribe();
  r.stopRoute();
  r.manager.stop();
  r.chip?.destroy();
  r.rails.forEach((rail) => rail.destroy());
  r.rails.clear();
}

export function isPersonalizeRailsRunning() {
  return running !== null;
}
