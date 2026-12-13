import { describe, it, expect, afterEach } from 'vitest';
import { UPGRADE_PRODUCTS, upgradeProductFor, openUpgradePricing } from '../common/upgradePricing.js';

afterEach(() => { document.body.innerHTML = ''; });
const price = (id, opt) => upgradeProductFor(id).options.find((o) => o.id === opt).price;

describe('upgrade pricing', () => {
  it('has the current prices', () => {
    expect(price('go-viral', 'once')).toBe(99);
    expect([price('smart-warmup', 'yearly'), price('smart-warmup', 'monthly')]).toEqual([499, 129]);
    expect([price('video-outreach', 'yearly'), price('video-outreach', 'monthly')]).toEqual([399, 99]);
    expect([price('smart-agent-sdr', 'yearly'), price('smart-agent-sdr', 'monthly')]).toEqual([499, 199]);
    expect([price('ai-apps', 'diy'), price('ai-apps', 'training')]).toEqual([197, 597]);
  });
  it('maps studio guide slugs to products', () => {
    expect(upgradeProductFor('smart-video-viral').id).toBe('go-viral');
    expect(upgradeProductFor('smartagentsdr').id).toBe('smart-agent-sdr');
    expect(upgradeProductFor('video-studio')).toBeUndefined();
  });
  it('opens a pop-up with features, prices and checkout, and closes on Escape', () => {
    const el = openUpgradePricing('smartwarmupai');
    expect(document.body.contains(el)).toBe(true);
    expect(el.textContent).toContain('$499');
    expect(el.textContent).toContain('$129');
    expect(el.querySelectorAll('[data-checkout]').length).toBe(2);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.body.contains(el)).toBe(false);
  });
  it('every product lists features', () => {
    for (const p of UPGRADE_PRODUCTS) expect(p.features.flatMap((g) => g.items).length).toBeGreaterThan(2);
  });
  it('every plan has a Stripe Payment Link, so no button says "Checkout opening soon"', () => {
    for (const p of UPGRADE_PRODUCTS) {
      for (const o of p.options) expect(o.checkoutUrl, `${p.id} / ${o.id}`).toMatch(/^https:\/\/buy\.stripe\.com\/\w+$/);
    }
    const urls = UPGRADE_PRODUCTS.flatMap((p) => p.options.map((o) => o.checkoutUrl));
    expect(new Set(urls).size).toBe(urls.length);
  });
});
