// The alerts bell in full-screen studio mode. Full screen hides the app's top bar, and the bell lives in that bar, so inside the
// Timeline editor (and every other working studio) there was no way to open the notification center. This puts a small bell
// beside the Menu tab in the top-left corner. It is a mirror of the top bar's bell: same unread count, hidden while signed out,
// and a click presses that bell, so the center opens exactly as it does from the top bar. Nothing here fetches anything.
const BELL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
const SOURCE = 'button[aria-label^="Video alerts"]';

const isRendered = (el) => (typeof el.checkVisibility === 'function' ? el.checkVisibility() : el.getClientRects().length > 0);

/**
 * Where the notification center should hand keyboard focus back when it closes. The center focuses the button that opened it,
 * and the click this mirror forwards makes that the top bar's bell, which is hidden in full screen (focus() does nothing on it).
 * So when the top bar bell is not on screen and this mirror is, return the mirror; otherwise the bell the user pressed.
 * @param {HTMLElement} opener the button the center was opened from
 */
export function focusAnchorFor(opener, doc = document) {
  const mirror = doc.querySelector('[data-studio-focus-bell]');
  if (!mirror || !opener || mirror === opener || mirror.hidden) return opener;
  return !isRendered(opener) && isRendered(mirror) ? mirror : opener;
}

/** @param {ParentNode} header The app's top bar (it holds the real bell). Returns the mirror button, or null if there is nothing to mirror. */
export function mountStudioFocusBell(header) {
  if (document.querySelector('[data-studio-focus-bell]')) return null;
  const source = header?.querySelector?.(SOURCE);
  if (!source) return null;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.studioFocusBell = '';
  btn.className = 'studio-focus-bell';
  btn.hidden = true;
  btn.innerHTML = `${BELL}<span class="studio-focus-bell__badge" hidden></span>`;
  const badge = btn.querySelector('.studio-focus-bell__badge');

  const sync = () => {
    btn.hidden = source.classList.contains('hidden'); // the real bell hides itself while signed out
    const real = source.querySelector('span'); // its unread badge
    const text = real && !real.classList.contains('hidden') ? real.textContent.trim() : '';
    badge.textContent = text;
    badge.hidden = !text;
    // A different name from the top bar's own "Video alerts" so the two never read as one control twice.
    btn.setAttribute('aria-label', text ? `Open video alerts, ${text} unread` : 'Open video alerts');
    btn.title = text ? `Video alerts (${text} unread)` : 'Video alerts';
  };
  new MutationObserver(sync).observe(source, { attributes: true, attributeFilter: ['class', 'aria-label'], childList: true, characterData: true, subtree: true });
  btn.addEventListener('click', () => source.click());
  sync();
  document.body.appendChild(btn);
  return btn;
}
