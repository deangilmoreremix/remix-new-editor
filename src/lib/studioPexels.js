/**
 * Studio Pexels Helper
 *
 * Provides a simple API for any studio to open the Pexels browser
 * and receive a selected asset.
 *
 * Now backed by the unified StockMediaBrowser for consistency,
 * but locked to Pexels-only for backward compatibility.
 */

import StockMediaBrowser from '../components/StockMediaBrowser.js';
import { showStockPick } from './stockPickChip.js';

/**
 * Open the stock modal for a studio.
 *
 * Pass `button` (the studio's stock button) and `onRemove` to get the shared
 * "picked item ✕" chip: after a pick the chip appears under the button's row,
 * and its ✕ calls `onRemove(asset)` so the studio can clear its own state.
 * `attribution` is the studio's credit element/id, cleared on remove.
 * If `onSelect` returns `false` the pick is rejected and no chip is shown.
 */
export async function browsePexels({ accept = ['image', 'video'], onSelect, onCancel, title, studioName, onDownload, button, onRemove, attribution }) {
  StockMediaBrowser.openStockMediaBrowser({
    accept,
    providers: [StockMediaBrowser.PROVIDERS.PEXELS],
    onSelect: (asset) => {
      const result = onSelect ? onSelect(asset) : undefined;
      if (button && result !== false) showStockPick(button, asset, { onRemove, attribution });
    },
    onCancel: () => {
      if (onCancel) onCancel();
    },
    onDownload: onDownload ? async (item, url) => onDownload(item, url) : undefined,
    title: title || 'Pexels Stock Media',
    studioName: studioName || 'Studio',
  });
}

/**
 * Convenience: browse for images only.
 */
export async function browsePexelsImages({ onSelect, onDownload, title, studioName, button, onRemove, attribution }) {
  return browsePexels({ accept: ['image'], onSelect, onDownload, title, studioName, button, onRemove, attribution });
}

/**
 * Convenience: browse for videos only.
 */
export async function browsePexelsVideos({ onSelect, onDownload, title, studioName, button, onRemove, attribution }) {
  return browsePexels({ accept: ['video'], onSelect, onDownload, title, studioName, button, onRemove, attribution });
}
