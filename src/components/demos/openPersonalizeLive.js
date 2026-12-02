// openPersonalizeLive.js
//
// Vanilla-DOM entry point for the "Try personalization" modal. The landing
// page is plain DOM, so this lazily creates one React root on first use and
// lazy-imports the modal chunk, which keeps it off the landing critical path.
//
//   import { openPersonalizeLive } from '.../demos/openPersonalizeLive.js';
//   openPersonalizeLive({ startSlug: 'luxury-perfume-commercial' });

let host = null;
let root = null;

function close() {
  const r = root;
  const h = host;
  root = null;
  host = null;
  // Deferred: close is called from inside a React event handler, and a root
  // must not be unmounted while it is still rendering.
  Promise.resolve().then(() => {
    r?.unmount();
    h?.remove();
  });
}

export async function openPersonalizeLive({ startSlug = '', prefill = null } = {}) {
  if (typeof document === 'undefined' || root) return;
  const [{ createRoot }, { createElement }, { PersonalizeLiveModal }] = await Promise.all([
    import('react-dom/client'),
    import('react'),
    import('./PersonalizeLiveModal.jsx'),
  ]);
  if (root) return; // a second click while the chunk was loading
  host = document.createElement('div');
  host.setAttribute('data-personalize-live-root', '');
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(createElement(PersonalizeLiveModal, { onClose: close, startSlug, prefill }));
}

export function closePersonalizeLive() {
  close();
}
