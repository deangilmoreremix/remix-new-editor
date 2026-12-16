import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { UPGRADE_PRODUCTS, upgradeProductFor, openUpgradePricing, openUpgradeExitOffer, watchUpgradeExit, upgradePriceSummary } from '../common/upgradePricing.js';

// The shared test setup stubs sessionStorage with no-ops; the once-per-session rule needs a real store.
beforeEach(() => {
  const m = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() },
  });
});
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
    for (const p of UPGRADE_PRODUCTS) expect(p.features.flatMap((g) => g.items).length).toBeGreaterThan(12);
  });
  it('every plan has a Stripe Payment Link, so no button says "Checkout opening soon"', () => {
    for (const p of UPGRADE_PRODUCTS) {
      for (const o of p.options) expect(o.checkoutUrl, `${p.id} / ${o.id}`).toMatch(/^https:\/\/buy\.stripe\.com\/\w+$/);
    }
    const urls = UPGRADE_PRODUCTS.flatMap((p) => p.options.map((o) => o.checkoutUrl));
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('summarises prices for the CTA card', () => {
    expect(upgradePriceSummary(upgradeProductFor('smart-agent-sdr'))).toBe('$499/year or $199/month');
    expect(upgradePriceSummary(upgradeProductFor('go-viral'))).toBe('$99 one time');
  });
  it('exit offer lists every feature and the price, and "No thanks" closes it', () => {
    const el = openUpgradeExitOffer('video-outreach');
    const p = upgradeProductFor('video-outreach');
    for (const f of p.features.flatMap((g) => g.items)) expect(el.textContent).toContain(f);
    expect(el.textContent).toContain('$399');
    expect(el.textContent).toContain('$99/month');
    el.querySelector('button[data-close].text-center').click();
    expect(document.body.contains(el)).toBe(false);
  });
  it('exit intent opens the offer once per session, not for non-upgrade studios, and not over the pricing pop-up', () => {
    let key = 'video-studio';
    const stop = watchUpgradeExit(() => key, { minMs: 0 });
    const leave = () => document.dispatchEvent(new MouseEvent('mouseout', { clientY: -5, relatedTarget: null, bubbles: true }));
    leave();
    expect(document.querySelector('[data-testid="upgrade-exit-popup"]')).toBeNull();
    key = 'smartagentsdr';
    const pricing = openUpgradePricing(key);
    leave();
    expect(document.querySelector('[data-testid="upgrade-exit-popup"]')).toBeNull();
    pricing.remove();
    leave();
    const popup = document.querySelector('[data-testid="upgrade-exit-popup"]');
    expect(popup).not.toBeNull();
    popup.remove();
    leave();
    expect(document.querySelector('[data-testid="upgrade-exit-popup"]')).toBeNull();
    stop();
  });
});
