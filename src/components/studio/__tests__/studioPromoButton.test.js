// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { createStudioPromoButton } from '../studioPromoButton.js';
import PROMOS from '../../../data/promoVideos.json';

afterEach(() => { document.body.innerHTML = ''; });

describe('createStudioPromoButton', () => {
  it('returns null for a studio with no promo', () => {
    expect(createStudioPromoButton({ studioId: 'cinema-studio' })).toBeNull();
    expect(createStudioPromoButton()).toBeNull();
  });

  it.each(Object.keys(PROMOS.studios))('%s: a labelled button that mounts no video until clicked', (slug) => {
    const btn = createStudioPromoButton({ studioId: slug });
    document.body.appendChild(btn);
    expect(btn.dataset.studioPromo).toBe(slug);
    expect(btn.getAttribute('aria-label')).toMatch(/overview video/);
    expect(document.querySelector('video')).toBeNull();
    expect(document.querySelector('[data-studio-promo-dialog]')).toBeNull();
  });

  it('opens a dialog that plays the promo, then closes with Escape and stops the video', () => {
    const btn = createStudioPromoButton({ studioId: 'video-outreach' });
    document.body.appendChild(btn);
    btn.click();
    const dialog = document.querySelector('[data-studio-promo-dialog]');
    expect(dialog.getAttribute('role')).toBe('dialog');
    const v = dialog.querySelector('video');
    expect(v.getAttribute('src')).toBe(PROMOS.studios['video-outreach'].src);
    expect(dialog.textContent).not.toMatch(/\$\d/);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('[data-studio-promo-dialog]')).toBeNull();
  });

  it('closes from the Close button and from a click on the backdrop', () => {
    const btn = createStudioPromoButton({ studioId: 'smartwarmupai' });
    document.body.appendChild(btn);
    btn.click();
    document.querySelector('[aria-label="Close video"]').click();
    expect(document.querySelector('[data-studio-promo-dialog]')).toBeNull();
    btn.click();
    document.querySelector('[data-studio-promo-dialog]').click();
    expect(document.querySelector('[data-studio-promo-dialog]')).toBeNull();
  });
});
