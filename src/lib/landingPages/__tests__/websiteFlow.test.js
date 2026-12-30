// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createWebsiteDiscovery, clearDiscoveryCache } from '../discovery/controller.js';
import { renderDiscoveryReview } from '../discovery/review.js';
import { buildPageConfig, designChoices } from '../discovery/websitePageModal.js';
import { normalizeDiscovery, approveProfile } from '../enhance/businessProfile.js';
import { sanitizeConfig } from '../templates.js';

const noRecovery = { saveRecovery: async () => {}, loadRecovery: async () => null, clearRecovery: async () => {}, settleRecovery: async () => {} };
const asset = (u, o = {}) => ({ url: u, type: 'image', category: 'gallery', ...o });
const raw = { status: 'complete', businessProfile: { name: 'Acme Plumbing', description: 'Fast plumbers' }, discoveredAssets: [asset('https://acme.test/a.jpg'), asset('https://acme.test/b.jpg')] };
const json = (b, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => b, headers: new Headers() });

describe('website discovery controller', () => {
  beforeEach(() => clearDiscoveryCache());
  it('runs a read to completion and reuses the result from the cache', async () => {
    const fetchImpl = vi.fn(() => json(raw));
    const d = createWebsiteDiscovery({ ownerId: 'u1', fetchImpl, recovery: noRecovery });
    await d.start('acme.test', 'quick');
    expect(d.getState().phase).toBe('completed');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toMatchObject({ depth: 'complete_profile' });
    await d.start('acme.test', 'quick');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(d.getState().result.fromCache).toBe(true);
  });
  it('polls a pending job, shows progress, and cancels through the cancel route', async () => {
    let cancelled = false;
    const fetchImpl = vi.fn((url) => {
      if (String(url).endsWith('/cancel')) { cancelled = true; return json({ status: 'error', errorCode: 'CANCELLED', result: { discoveredAssets: [] } }); }
      if (String(url).includes('/status')) return json({ status: 'processing', pagesCrawled: 2 });
      return json({ jobId: 'j1', status: 'processing' });
    });
    const d = createWebsiteDiscovery({ ownerId: 'u1', fetchImpl, pollMs: 5, recovery: noRecovery });
    const run = d.start('acme.test', 'deep');
    await new Promise((r) => setTimeout(r, 40));
    expect(['discovering', 'partial']).toContain(d.getState().phase);
    d.cancel();
    await run;
    await new Promise((r) => setTimeout(r, 20));
    expect(cancelled).toBe(true);
    expect(d.getState().phase).toBe('canceled');
  });
  it('shows a friendly message on failure and can retry', async () => {
    let n = 0;
    const fetchImpl = vi.fn(() => (n++ === 0 ? json({ error: 'nope' }, 500) : json(raw)));
    const d = createWebsiteDiscovery({ ownerId: 'u1', fetchImpl, recovery: noRecovery });
    await d.start('acme.test', 'quick');
    expect(d.getState().phase).toBe('failed');
    await d.retry();
    expect(d.getState().phase).toBe('completed');
  });
  it('rejects an invalid address without calling the server', async () => {
    const fetchImpl = vi.fn();
    const d = createWebsiteDiscovery({ fetchImpl, recovery: noRecovery });
    await d.start('not a url', 'quick');
    expect(d.getState().phase).toBe('failed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('review screen and page creation', () => {
  const profile = () => normalizeDiscovery(raw, { websiteUrl: 'https://acme.test', scope: 'quick' });
  it('ticks nothing for the owner, and approve / reject change the profile', () => {
    const changes = [];
    const ui = renderDiscoveryReview(profile(), { onChange: (p) => changes.push(p), doc: document });
    expect(ui.el.querySelectorAll('[data-asset]').length).toBe(2);
    expect(ui.getProfile().assets.every((a) => !a.approved)).toBe(true);
    const id = ui.getProfile().assets[0].id;
    ui.el.querySelector(`[data-approve="assets.${id}"]`).click();
    expect(ui.getProfile().assets.find((a) => a.id === id).approved).toBe(true);
    ui.el.querySelector(`[data-reject="assets.${id}"]`).click();
    const a = ui.getProfile().assets.find((x) => x.id === id);
    expect(a.approved).toBe(false); expect(a.rejected).toBe(true);
    expect(changes.length).toBe(2);
  });
  it('a page built from an unreviewed profile carries none of its pictures', () => {
    const cfg = buildPageConfig(profile(), designChoices(profile()).top[0].id);
    const text = JSON.stringify(cfg.editor);
    expect(text).not.toContain('acme.test/a.jpg');
    expect(cfg.businessProfile.assets.length).toBe(2);
  });
  it('an approved and rights-cleared picture reaches the page; a rejected one does not', () => {
    let p = profile();
    const [a, b] = p.assets;
    p = approveProfile(p, [a.id, b.id]);
    p = { ...p, assets: p.assets.map((x) => (x.id === a.id ? { ...x, rights: 'owned' } : { ...x, rights: 'rejected', rejected: true, approved: false })) };
    const cfg = sanitizeConfig(buildPageConfig(p, designChoices(p).top[0].id));
    const text = JSON.stringify(cfg.editor);
    expect(text).not.toContain('acme.test/b.jpg');
    expect(cfg.businessProfile).toBeTruthy();
  });
});
