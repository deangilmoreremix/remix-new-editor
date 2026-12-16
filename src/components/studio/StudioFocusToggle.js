// The way back from full-screen studio mode: a small button in the top-left corner that shows or hides the
// app's top bar, side menu and studio banner. Only visible inside studios (CSS: [data-studio-focus=on]).
import { isFullScreenNow, setFullScreenPreference } from '../../lib/studioFocus.js';

const ICON_EXPAND = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
const ICON_MENU = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';

const isTyping = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function mountStudioFocusToggle() {
  if (document.querySelector('[data-studio-focus-toggle]')) return null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.studioFocusToggle = '';
  btn.className = 'studio-focus-toggle';

  const render = () => {
    const full = isFullScreenNow();
    btn.innerHTML = `${full ? ICON_MENU : ICON_EXPAND}<span class="studio-focus-toggle__label">${full ? 'Menu' : 'Full screen'}</span>`;
    btn.setAttribute('aria-label', full ? 'Show menu and top bar' : 'Hide menu and top bar (full screen)');
    btn.title = `${full ? 'Show menu' : 'Full screen'} (Shift+F)`;
    btn.setAttribute('aria-pressed', String(full));
  };
  const toggle = () => { setFullScreenPreference(!isFullScreenNow()); render(); };
  window.addEventListener('sv:chrome-changed', render);

  btn.addEventListener('click', toggle);
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.repeat || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTyping(e.target) || document.documentElement.dataset.studioFocus !== 'on') return;
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    e.preventDefault();
    toggle();
  });
  render();
  document.body.appendChild(btn);
  return btn;
}
