// The "Watch overview" button on the studios that have a narrated promo video (src/data/promoVideos.json).
// Click: opens a small dialog with the promo. Nothing downloads until the button is clicked, and the dialog
// only mounts the video then. A studio with no promo gets null, so callers can `?.` it.
import PROMOS from '../../data/promoVideos.json';
import { createDemoPlayer, formatDuration } from '../landing/common/demoPlayer.js';

const ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="text-primary"><path d="M8 5v14l11-7z"/></svg>';

function openPromoDialog(promo, opener) {
  const overlay = document.createElement('div');
  overlay.dataset.studioPromoDialog = '';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `${promo.name} overview video`);
  overlay.className = 'fixed inset-0 z-[260] flex items-center justify-center bg-black/80 p-4';

  const box = document.createElement('div');
  box.className = 'w-full max-w-3xl';
  const head = document.createElement('div');
  head.className = 'mb-2 flex items-center justify-between gap-3 text-sm font-semibold text-white';
  const title = document.createElement('span');
  title.textContent = `${promo.name} · ${formatDuration(promo.seconds)}`;
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('data-keep-fill', '');
  close.setAttribute('aria-label', 'Close video');
  close.className = 'rounded-lg px-3 py-1 text-white/80 hover:text-white';
  close.textContent = 'Close';
  head.append(title, close);

  const player = createDemoPlayer({
    label: `${promo.name} overview`,
    poster: promo.poster,
    src: promo.src,
    captions: promo.captions,
    className: 'rounded-xl border border-white/10',
  });
  box.append(head, player);
  overlay.appendChild(box);

  const onKey = (e) => { if (e.key === 'Escape') shut(); };
  function shut() {
    player.stop();
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (opener && opener.isConnected) opener.focus();
  }
  close.addEventListener('click', shut);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) shut(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  // The visitor already chose to watch, so start it; the controls take over from there.
  player.querySelector('button')?.click();
  close.focus();
  return shut;
}

/**
 * @param {object} opts
 * @param {string} opts.studioId  the slug in promoVideos.json (smartwarmupai, video-outreach, smart-video-viral)
 * @returns {HTMLButtonElement|null}
 */
export function createStudioPromoButton({ studioId } = {}) {
  const promo = PROMOS.studios?.[studioId];
  if (!promo) return null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.studioPromo = studioId;
  btn.className = 'btn-personalize group';
  btn.setAttribute('data-tooltip', `Watch the ${formatDuration(promo.seconds)} overview`);
  btn.setAttribute('aria-label', `Watch the ${formatDuration(promo.seconds)} overview video of ${promo.name}`);
  btn.innerHTML = `${ICON}<span class="text-xs font-bold text-primary">Watch overview</span>`;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openPromoDialog(promo, btn);
  });
  return btn;
}
