import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../../lib/modelSelectorUI.js', () => ({
  mountModelSelector: (el) => { el.innerHTML = '<button data-model-id="m">Model</button>'; },
}));

import { ModelSelectorDropdown } from '../ModelSelectorDropdown.jsx';

// The Thumbnail drawer is layered at 10040 (backdrop) / 10041 (panel).
const DRAWER_Z = 10041;

describe('ModelSelectorDropdown layering', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('opens above the Thumbnail drawer, not behind it', () => {
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    const dd = new ModelSelectorDropdown(anchor, { models: ['gpt-image-2'] });
    dd.open();
    const pop = document.body.querySelector('.model-selector-dropdown');
    expect(pop).toBeTruthy();
    expect(Number(pop.style.zIndex)).toBeGreaterThan(DRAWER_Z);
    dd.close();
    expect(document.body.querySelector('.model-selector-dropdown')).toBeNull();
  });
});
