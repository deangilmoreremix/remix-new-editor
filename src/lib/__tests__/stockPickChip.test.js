import { describe, it, expect, vi, beforeEach } from 'vitest';

const openStockMediaBrowser = vi.hoisted(() => vi.fn());
vi.mock('../../components/StockMediaBrowser.js', () => ({
  default: { openStockMediaBrowser, PROVIDERS: { PEXELS: 'pexels', PIXABAY: 'pixabay', GIPHY: 'giphy' } },
}));

import { showStockPick, clearStockPick } from '../stockPickChip.js';
import { browsePexels, browsePexelsImages, browsePexelsVideos } from '../studioPexels.js';

const asset = { id: 'pexels-img-1', type: 'image', provider: 'pexels', name: 'n', thumbnail: 'https://i/t.jpg' };

let row, button;
beforeEach(() => {
  document.body.innerHTML = '<div id="wrap"><div id="row"><button id="stock"></button></div></div>';
  row = document.getElementById('row'); button = document.getElementById('stock');
  openStockMediaBrowser.mockReset();
});
const chips = () => document.querySelectorAll('.stock-pick-chip');

describe('showStockPick', () => {
  it('puts one chip after the button\'s row, with a labelled ✕', () => {
    showStockPick(button, asset);
    expect(chips()).toHaveLength(1);
    expect(row.nextElementSibling).toBe(chips()[0]);
    expect(chips()[0].textContent).toContain('Photo from Pexels');
    const x = chips()[0].querySelector('.stock-pick-remove');
    expect(x.getAttribute('aria-label')).toBe('Remove selected stock media');
  });

  it('says Video for videos', () => {
    showStockPick(button, { ...asset, type: 'video' });
    expect(chips()[0].textContent).toContain('Video from Pexels');
  });

  it('✕ removes the chip, clears the studio credit line, and calls onRemove once', () => {
    document.getElementById('wrap').insertAdjacentHTML('beforeend', '<div id="credit">Photo by Ann</div>');
    const onRemove = vi.fn();
    showStockPick(button, asset, { onRemove, attribution: 'credit' });
    chips()[0].querySelector('.stock-pick-remove').click();
    expect(chips()).toHaveLength(0);
    expect(document.getElementById('credit').innerHTML).toBe('');
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledWith(asset);
  });

  it('a new pick replaces the old chip instead of stacking', () => {
    showStockPick(button, asset);
    showStockPick(button, { ...asset, id: 'pexels-img-2' });
    expect(chips()).toHaveLength(1);
    expect(chips()[0].dataset.stockPick).toBe('pexels-img-2');
  });

  it('drops itself (without onRemove) when the studio\'s own uploader picks something else', () => {
    const onRemove = vi.fn();
    showStockPick(button, asset, { onRemove });
    row.dispatchEvent(new CustomEvent('upload-picker-select', { bubbles: true }));
    expect(chips()).toHaveLength(0);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('a failing onRemove does not leave the chip stuck', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    showStockPick(button, asset, { onRemove: () => { throw new Error('boom'); } });
    chips()[0].querySelector('.stock-pick-remove').click();
    expect(chips()).toHaveLength(0);
  });

  it('treats text from the API as text, not HTML', () => {
    showStockPick(button, { ...asset, provider: '<img src=x onerror=alert(1)>' });
    expect(chips()[0].querySelector('img[src="x"]')).toBeNull();
  });

  it('clearStockPick removes a chip silently', () => {
    const onRemove = vi.fn();
    showStockPick(button, asset, { onRemove });
    clearStockPick(button);
    expect(chips()).toHaveLength(0);
    expect(onRemove).not.toHaveBeenCalled();
  });
});

describe('browsePexels* wiring', () => {
  const pick = (a = asset) => openStockMediaBrowser.mock.calls[0][0].onSelect(a);

  it('shows the chip after the studio handled the pick', async () => {
    const onSelect = vi.fn(); const onRemove = vi.fn();
    await browsePexelsImages({ onSelect, button, onRemove });
    pick();
    expect(onSelect).toHaveBeenCalledWith(asset);
    expect(chips()).toHaveLength(1);
    chips()[0].querySelector('.stock-pick-remove').click();
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('works for video pickers too', async () => {
    await browsePexelsVideos({ onSelect: vi.fn(), button, onRemove: vi.fn() });
    pick({ ...asset, type: 'video' });
    expect(chips()).toHaveLength(1);
  });

  it('no chip when no button is given (e.g. Content Library, Director)', async () => {
    await browsePexels({ onSelect: vi.fn() });
    pick();
    expect(chips()).toHaveLength(0);
  });

  it('no chip when the studio rejects the pick by returning false', async () => {
    await browsePexels({ onSelect: () => false, button });
    pick();
    expect(chips()).toHaveLength(0);
  });
});
