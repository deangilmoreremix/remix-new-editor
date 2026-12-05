/**
 * Stock pick chip — the one place that shows "you picked this stock photo/video"
 * with an ✕ to remove it. Every studio that opens the stock modal uses it via
 * browsePexels({ button, onRemove, ... }) in studioPexels.js.
 *
 * The chip sits under the row that holds the stock button. The studio only
 * supplies what "removed" means for its own state (`onRemove`); the control,
 * its look, and the cleanup of the studio's credit line are shared here.
 */

import { safeSetText } from './security.js';

const chips = new WeakMap(); // stock button -> its chip element

function clearAttribution(attribution) {
  const el = typeof attribution === 'string' ? document.getElementById(attribution) : attribution;
  if (el) el.innerHTML = '';
}

/** Remove the chip for a stock button without calling onRemove. */
export function clearStockPick(button) {
  const entry = chips.get(button);
  if (!entry) return;
  entry.chip.remove();
  entry.row?.removeEventListener('upload-picker-select', entry.onOtherPick);
  chips.delete(button);
}

/**
 * Show the chip for `asset`, replacing any earlier one for this button.
 *
 * @param {HTMLElement} button  the studio's stock button (the chip goes after its row)
 * @param {object} asset        asset from the stock modal
 * @param {{ onRemove?: Function, attribution?: string|HTMLElement }} [opts]
 *   attribution: the studio's own credit element (or its id); cleared on remove.
 */
export function showStockPick(button, asset, { onRemove, attribution } = {}) {
  if (!button || !asset) return null;
  clearStockPick(button);

  const row = button.parentElement;
  const chip = document.createElement('div');
  chip.className = 'stock-pick-chip flex items-center gap-2 mt-2 max-w-full self-start rounded-xl border border-white/10 bg-white/5 pl-1.5 pr-1 py-1';
  chip.dataset.stockPick = String(asset.id || '');

  if (asset.thumbnail) {
    const img = document.createElement('img');
    img.src = asset.thumbnail;
    img.alt = '';
    img.className = 'w-8 h-8 rounded-md object-cover shrink-0';
    chip.appendChild(img);
  }

  const label = document.createElement('span');
  label.className = 'stock-pick-label text-[11px] text-white/80 truncate min-w-0';
  const provider = (asset.provider || asset.source || 'stock');
  safeSetText(label, `${asset.type === 'video' ? 'Video' : 'Photo'} from ${provider.charAt(0).toUpperCase() + provider.slice(1)}`);
  chip.appendChild(label);

  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'stock-pick-remove w-6 h-6 shrink-0 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-red-500/80 transition-colors';
  x.title = 'Remove selected stock media';
  x.setAttribute('aria-label', 'Remove selected stock media');
  x.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  x.addEventListener('click', (e) => {
    e.stopPropagation();
    clearStockPick(button);
    clearAttribution(attribution);
    try { onRemove?.(asset); } catch (err) { console.error('[stockPickChip] onRemove failed:', err); }
  });
  chip.appendChild(x);

  // If the user then picks something else through the studio's own uploader,
  // the stock pick is no longer what is selected: drop the chip (no onRemove).
  const onOtherPick = () => { clearStockPick(button); clearAttribution(attribution); };
  row?.addEventListener('upload-picker-select', onOtherPick);

  (row || button).insertAdjacentElement(row ? 'afterend' : 'beforeend', chip);
  chips.set(button, { chip, row, onOtherPick });
  return chip;
}
