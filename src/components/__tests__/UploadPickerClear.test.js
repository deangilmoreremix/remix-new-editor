import { describe, it, expect, vi } from 'vitest';
import { createUploadPicker } from '../UploadPicker.js';

describe('UploadPicker clear / selection event', () => {
  it('clear() runs the studio onClear (reset alone is silent)', () => {
    const onClear = vi.fn(); const onSelect = vi.fn();
    const picker = createUploadPicker({ anchorContainer: document.body, onSelect, onClear });
    picker.setImage('https://i/a.jpg', 'https://i/t.jpg');
    expect(onSelect).toHaveBeenCalledTimes(1);
    picker.reset();
    expect(onClear).not.toHaveBeenCalled();
    picker.setImage('https://i/a.jpg');
    picker.clear();
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(picker.getSelectedUrls()).toEqual([]);
  });

  it('announces a new selection so a stock chip next to it can hide', () => {
    const picker = createUploadPicker({ anchorContainer: document.body, onSelect: vi.fn(), onClear: vi.fn() });
    const row = document.createElement('div'); row.appendChild(picker.trigger); document.body.appendChild(row);
    const seen = vi.fn(); row.addEventListener('upload-picker-select', seen);
    picker.setImage('https://i/a.jpg');
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
